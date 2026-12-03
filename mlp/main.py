"""

Copyright::
    +===================================================+
    |                 © 2019 Privex Inc.                |
    |               https://www.privex.io               |
    +===================================================+
    |                                                   |
    |        Postfix Log Parser / Web UI                |
    |                                                   |
    |        Core Developer(s):                         |
    |                                                   |
    |          (+)  Chris (@someguy123) [Privex]        |
    |          (+)  Yuri Samoilov (@drlight17)          |
    |                                                   |
    +===================================================+

"""
import asyncio
import base64
import glob
import gzip
import hashlib
import json
import logging
import os
import quopri
import re
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Dict

import datefinder
import moment
import rethinkdb.query

from mlp import settings
from mlp.core import get_rethink, __STORE, compile_env_regex, wait_for_rethink
from mlp.objects import PostfixLog, PostfixMessage
from mlp.parser import parse_line

log = logging.getLogger(__name__)

VERSION = "2.1.0"

# Matches (1) Queue ID and (2) log message
postf_match = r'.*postfix.*\[.+\]\:[ \t](?!statistics|warning)([A-Za-z0-9]{8,15}|NOQUEUE)\:[ \t]+?(.*)'
# Matches (1) Message ID and (2) log message
exim_match = r'([0-9A-Za-z]{6}-[0-9A-Za-z]{6,11}-[0-9A-Za-z]{2,4})\s(.+)'
# Matches (1) Queue ID and (2) log message
sendm_match = r'.*\:\s([0-9A-Za-z]+)\:[ \t]+?(.*)'
# Matches (2) message ID and (1) log message
exch_match = r'([^#]([^,]*,){12}.+)'

settings.mta = settings.mta or 'postfix'
_MATCHERS = {
    'postfix': postf_match,
    'exim': exim_match,
    'sendmail': sendm_match,
    'exchange': exch_match,
}
if settings.mta not in _MATCHERS:
    log.error('Incorrect value of MTA env variable: %s. Check example and set the correct one!', settings.mta)
    raise SystemExit(1)
match = compile_env_regex('PARSER_MATCH_REGEX', _MATCHERS[settings.mta])

VALID_STATUS_CODES = ('sent', 'reject', 'deferred', 'bounced', 'multiple')
COMPLETE_STATUS_CODES = ('sent', 'reject', 'deferred', 'bounced')


class ObjectExists(Exception):
    pass


class OnConflict(Enum):
    QUIET = "quiet"
    EXCEPT = "except"
    UPDATE = "update"


async def save_obj(table, data, primary=None, onconflict: OnConflict = OnConflict.EXCEPT):
    r, conn, _ = await get_rethink()
    _data = dict(data)
    if primary is None:
        return await r.table(table).insert(_data).run(conn, array_limit=settings.rethink_arr_limit)

    if 'id' not in _data:
        _data['id'] = _data[primary]

    if onconflict == OnConflict.UPDATE:
        return await r.table(table).insert(_data, conflict='update').run(conn, array_limit=settings.rethink_arr_limit)

    existing = await r.table(table).get(_data[primary]).run(conn, array_limit=settings.rethink_arr_limit)

    if existing is None:
        return await r.table(table).insert(_data).run(conn, array_limit=settings.rethink_arr_limit)

    if onconflict == OnConflict.QUIET:
        return None
    if onconflict == OnConflict.EXCEPT:
        raise ObjectExists(f"Table '{table}' entry with '{primary} = {_data[primary]}' already exists!")
    raise AttributeError("'save_obj' onconflict must be either 'quiet', 'except', or 'update'")


async def housekeeping(housekeeping_days):
    cutoff = datetime.now(timezone.utc) - timedelta(days=housekeeping_days)
    log.info('Housekeeping will delete all logs before %s', cutoff)

    r, conn, r_q = await get_rethink()
    query = r.table('sent_mail').between(r_q.minval, cutoff, right_bound='closed', index='timestamp').delete()
    result = await query.run(conn, array_limit=settings.rethink_arr_limit)

    deleted = result.get('deleted', 0)
    return {'deleted': deleted, 'status': 'true' if deleted else 'false'}


def _log_file_signature(logfile: str) -> dict:
    st = os.stat(logfile)
    return {
        'path': os.path.abspath(logfile),
        'device': st.st_dev,
        'inode': st.st_ino,
        'size': st.st_size,
        'mtime_ns': st.st_mtime_ns,
    }


def _is_compressed_log(path: str) -> bool:
    return path.lower().endswith(('.gz', '.gzip', '.bz2', '.xz', '.zst', '.zstd'))


def _is_gzip_log(path: str) -> bool:
    return path.lower().endswith(('.gz', '.gzip'))


def _normalize_parse_state(state):
    if not isinstance(state, dict):
        return None
    if 'current' in state:
        state.setdefault('pending', [])
        state.setdefault('processed', [])
        state['version'] = 2
        return state
    if 'offset' in state:
        current = {
            key: state.get(key)
            for key in ('path', 'device', 'inode', 'offset', 'size', 'mtime_ns')
            if key in state
        }
        current.setdefault('fingerprint', '')
        return {'version': 2, 'current': current, 'pending': [], 'processed': []}
    return None


def _load_saved_parse_position():
    try:
        with open(settings.parse_position_file, 'r') as handle:
            return _normalize_parse_state(json.load(handle))
    except (OSError, ValueError):
        return None


def _save_parse_position(position: dict) -> None:
    try:
        temp_path = settings.parse_position_file + '.tmp'
        with open(temp_path, 'w') as handle:
            json.dump(position, handle)
        os.replace(temp_path, settings.parse_position_file)
        current = position.get('current') or {}
        log.info(
            'Saved parse position for %s at byte %s; %d rotated file(s) pending',
            current.get('path'), current.get('offset'), len(position.get('pending') or []),
        )
    except OSError:
        log.warning('Could not save parse position to %s', settings.parse_position_file)


def _plain_fingerprint(path: str, offset: int, length: int = 64):
    if offset <= 0:
        return ''
    try:
        with open(path, 'rb') as handle:
            start = max(0, offset - length)
            handle.seek(start)
            data = handle.read(offset - start)
        return base64.b64encode(data).decode()
    except (OSError, ValueError):
        return None


def _gzip_fingerprint(path: str, offset: int, length: int = 64):
    if not _is_gzip_log(path):
        return None
    if offset <= 0:
        return ''
    data = b''
    read = 0
    try:
        with gzip.open(path, 'rb') as handle:
            while read < offset:
                chunk = handle.read(min(65536, offset - read))
                if not chunk:
                    return None
                read += len(chunk)
                data = (data + chunk)[-length:]
        return base64.b64encode(data).decode() if data else ''
    except (OSError, ValueError, EOFError):
        return None


def _plain_head_fingerprint(path: str, length: int = 64):
    try:
        with open(path, 'rb') as handle:
            data = handle.read(length)
        return base64.b64encode(data).decode() if data else ''
    except (OSError, ValueError):
        return None


def _gzip_head_fingerprint(path: str, length: int = 64):
    if not _is_gzip_log(path):
        return None
    try:
        with gzip.open(path, 'rb') as handle:
            data = handle.read(length)
        return base64.b64encode(data).decode() if data else ''
    except (OSError, ValueError, EOFError):
        return None


def _log_candidates(logfile: str):
    log_dir = os.path.dirname(os.path.abspath(logfile))
    pattern = (settings.parse_rotated_glob or '').strip()
    if not pattern:
        pattern = os.path.basename(logfile) + '*'
    current = os.path.abspath(logfile)
    candidates = []
    for path in sorted(set(glob.glob(os.path.join(log_dir, pattern)))):
        absolute = os.path.abspath(path)
        if absolute == current or not os.path.isfile(absolute):
            continue
        try:
            st = os.stat(absolute)
        except OSError:
            continue
        compressed = _is_compressed_log(absolute)
        candidates.append({
            'path': absolute,
            'compressed': compressed,
            'device': st.st_dev,
            'inode': st.st_ino,
            'size': st.st_size,
            'mtime_ns': st.st_mtime_ns,
            'head_fingerprint': _gzip_head_fingerprint(absolute) if compressed else _plain_head_fingerprint(absolute),
        })
    return candidates


def _is_processed_candidate(candidate: dict, processed: list) -> bool:
    head = candidate.get('head_fingerprint') or ''
    for entry in processed:
        if (entry.get('device') == candidate.get('device')
                and entry.get('inode') == candidate.get('inode')
                and entry.get('size') == candidate.get('size')
                and entry.get('mtime_ns') == candidate.get('mtime_ns')):
            return True
        if candidate.get('compressed') and head and entry.get('head_fingerprint') == head:
            return True
    return False


async def import_log(logfile: str) -> Dict[str, object]:
    log.info('Opening log file %s', logfile)
    messages = {}
    multiple_recipient_statuses = defaultdict(dict)

    async def consume_line(line: str):
        m = match.search(line) if settings.mta == 'exim' else match.match(line)
        if not m:
            return

        dtime = None
        for found in datefinder.find_dates(line[:settings.datetime_input_length]):
            dtime = found
            break
        if dtime is None:
            log.debug('Could not extract datetime from log line: %s', line.strip())
            return

        try:
            parsed_date = moment.date(dtime, settings.datetime_format).date
            if parsed_date.tzinfo is None:
                if re.search(r'\b(?:GMT|UTC)\b', line[:max(settings.datetime_input_length, 80)], re.IGNORECASE):
                    parsed_date = parsed_date.replace(tzinfo=timezone.utc)
                else:
                    parsed_date = settings.log_timezone.localize(parsed_date)
            dtime = parsed_date.astimezone(settings.log_timezone)
        except Exception:
            log.debug('Could not parse datetime from log line: %s', line.strip())
            return

        if settings.mta == 'exchange':
            msg, qid = m.groups()
            qid = qid[:-1]
        else:
            qid, msg = m.groups()

        if settings.mta == 'postfix' and qid == 'NOQUEUE':
            if not msg.lstrip().lower().startswith('reject:'):
                return
            qid = hashlib.md5((str(dtime) + msg).encode('utf-8')).hexdigest().upper()[:11]

        if qid not in messages:
            messages[qid] = PostfixMessage(timestamp=dtime, queue_id=qid)
        parsed = await parse_line(msg)
        messages[qid].merge(parsed)

        if parsed.get('mail_to') and (parsed.get('status') or {}).get('code'):
            recipient = parsed['mail_to']
            entry = {
                'mail_to': recipient,
                'code': parsed['status'].get('code'),
                'message': parsed['status'].get('message') or '',
            }
            alias_map = messages[qid].get('mail_to_alias') or {}
            if recipient in alias_map:
                entry['mail_to_alias'] = alias_map[recipient]
            multiple_recipient_statuses[qid][recipient] = entry

        if settings.mta == 'exchange':
            messages[qid]['mail_to'] = messages[qid]['mail_to'].replace(',', '')

        messages[qid].lines.append(PostfixLog(timestamp=dtime, queue_id=qid, message=msg))

    async def read_plain_file(path: str, offset: int, defer_partial: bool):
        try:
            with open(path, 'rb') as handle:
                handle.seek(offset)
                while True:
                    line_start = handle.tell()
                    raw_line = handle.readline()
                    if not raw_line:
                        break
                    if not raw_line.endswith(b'\n') and defer_partial:
                        handle.seek(line_start)
                        log.info('Log file %s ends with a partial line; leaving it for the next parse', path)
                        break
                    if not raw_line.endswith(b'\n'):
                        log.warning('Rotated log %s ends with an incomplete line; parsing it as-is', path)
                    await consume_line(raw_line.decode(errors='replace'))
                return handle.tell()
        except (OSError, ValueError) as exc:
            log.warning('Could not read log file %s: %s', path, exc)
            return None

    async def read_gzip_file(path: str, offset: int):
        if not _is_gzip_log(path):
            log.warning(
                'Compressed rotated log %s uses unsupported compression; keeping it queued',
                path,
            )
            return None
        try:
            with gzip.open(path, 'rb') as handle:
                remaining = offset
                while remaining > 0:
                    chunk = handle.read(min(65536, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                while True:
                    raw_line = handle.readline()
                    if not raw_line:
                        break
                    await consume_line(raw_line.decode(errors='replace'))
            return offset
        except (OSError, ValueError, EOFError) as exc:
            log.warning('Could not read compressed log file %s: %s', path, exc)
            return None

    remember_position = settings.parse_remember_position
    explicit_rotated_glob = bool((settings.parse_rotated_glob or '').strip())
    saved_state = _load_saved_parse_position() if remember_position else None
    pending = []
    processed = []
    current_start = 0
    cutoff = None
    rotation_detected = False
    current_path = os.path.abspath(logfile)

    if remember_position:
        if saved_state is None:
            log.info('No usable saved parse position for %s; parsing current log from the beginning', logfile)
        else:
            pending = list(saved_state.get('pending') or [])
            processed = list(saved_state.get('processed') or [])
            saved_current = saved_state.get('current') or {}
            saved_offset = int(saved_current.get('offset') or 0)
            cutoff = saved_current.get('mtime_ns')
            try:
                current_signature = _log_file_signature(logfile)
            except OSError:
                current_signature = None
            same_identity = bool(
                current_signature and saved_current
                and saved_current.get('path') == current_signature['path']
                and saved_current.get('device') == current_signature['device']
                and saved_current.get('inode') == current_signature['inode']
            )
            if saved_current:
                saved_fingerprint = saved_current.get('fingerprint') or ''
                saved_head = saved_current.get('head_fingerprint') or ''
                resume_ok = bool(same_identity and current_signature['size'] >= saved_offset)
                if resume_ok and saved_head:
                    if _plain_head_fingerprint(logfile) != saved_head:
                        resume_ok = False
                        log.info('Saved parse position head fingerprint does not match %s; treating it as rotated', logfile)
                if resume_ok and saved_fingerprint:
                    if _plain_fingerprint(logfile, saved_offset) != saved_fingerprint:
                        resume_ok = False
                        log.info('Saved parse position fingerprint does not match %s; treating it as rotated', logfile)
                if resume_ok:
                    current_start = saved_offset
                    log.info(
                        'Resuming current log %s from remembered byte %d (file size %d)',
                        logfile, current_start, current_signature['size'],
                    )
                else:
                    copytruncate = bool(same_identity)
                    pending.append({
                        'path': saved_current.get('path'),
                        'device': saved_current.get('device'),
                        'inode': saved_current.get('inode'),
                        'offset': saved_offset,
                        'size': saved_current.get('size'),
                        'mtime_ns': saved_current.get('mtime_ns'),
                        'fingerprint': saved_current.get('fingerprint', ''),
                        'head_fingerprint': saved_current.get('head_fingerprint', ''),
                        'copytruncate': copytruncate,
                    })
                    rotation_detected = True
                    log.info(
                        'Log rotation detected for %s; queued previous log from byte %d%s',
                        logfile, saved_offset, ' (in-place rewrite/copytruncate)' if copytruncate else '',
                    )
            else:
                log.info('Saved parse position has no current file; parsing current log from the beginning')

        if rotation_detected or pending or explicit_rotated_glob:
            candidates = [
                candidate for candidate in _log_candidates(logfile)
                if not _is_processed_candidate(candidate, processed)
            ]
            claimed = set()

            def match_pending(entry):
                offset = int(entry.get('offset') or 0)
                fingerprint = entry.get('fingerprint') or ''
                # Reuse the exact path when it is still valid and unchanged.
                if entry.get('path') and os.path.abspath(entry['path']) != current_path:
                    for candidate in candidates:
                        if candidate['path'] in claimed:
                            continue
                        if candidate['path'] != os.path.abspath(entry['path']):
                            continue
                        head = entry.get('head_fingerprint') or ''
                        if candidate['compressed']:
                            if head and _gzip_head_fingerprint(candidate['path']) != head:
                                continue
                            if _gzip_fingerprint(candidate['path'], offset) == fingerprint:
                                return candidate
                        elif candidate['size'] >= offset and (not head or _plain_head_fingerprint(candidate['path']) == head):
                            if _plain_fingerprint(candidate['path'], offset) == fingerprint:
                                return candidate
                # Rename rotation keeps the inode.
                if not entry.get('copytruncate'):
                    for candidate in candidates:
                        if candidate['path'] in claimed or candidate['compressed']:
                            continue
                        if (candidate['device'] == entry.get('device')
                                and candidate['inode'] == entry.get('inode')
                                and candidate['size'] >= offset):
                            return candidate
                # Plain copytruncate / renamed copies can be matched by content fingerprint.
                for candidate in candidates:
                    if candidate['path'] in claimed or candidate['compressed']:
                        continue
                    if candidate['size'] < offset:
                        continue
                    head = entry.get('head_fingerprint') or ''
                    if offset == 0 and not head:
                        continue
                    if head and _plain_head_fingerprint(candidate['path']) != head:
                        continue
                    if offset == 0 or _plain_fingerprint(candidate['path'], offset) == fingerprint:
                        return candidate
                # Compressed copies have no inode match.
                gzip_candidates = [c for c in candidates if c['compressed'] and c['path'] not in claimed]
                head = entry.get('head_fingerprint') or ''
                if offset > 0:
                    for candidate in gzip_candidates:
                        if head and _gzip_head_fingerprint(candidate['path']) != head:
                            continue
                        if _gzip_fingerprint(candidate['path'], offset) == fingerprint:
                            return candidate
                elif gzip_candidates:
                    if head:
                        for candidate in gzip_candidates:
                            if _gzip_head_fingerprint(candidate['path']) == head:
                                return candidate
                    else:
                        return sorted(gzip_candidates, key=lambda c: c['mtime_ns'])[0]
                return None

            for entry in pending:
                candidate = match_pending(entry)
                if candidate is None:
                    log.warning(
                        'Rotated log pending from byte %s could not be located in %s; keeping it queued',
                        entry.get('offset'), os.path.dirname(current_path),
                    )
                    entry['path'] = None
                    continue
                entry.update({
                    'path': candidate['path'],
                    'compressed': candidate['compressed'],
                    'device': candidate['device'],
                    'inode': candidate['inode'],
                    'size': candidate['size'],
                    'mtime_ns': candidate['mtime_ns'],
                })
                claimed.add(candidate['path'])
                log.info('Matched rotated log %s for pending byte %s', candidate['path'], entry.get('offset'))

            def queue_candidate(candidate, reason):
                if candidate['path'] in claimed:
                    return
                if any(candidate['device'] == entry.get('device') and candidate['inode'] == entry.get('inode')
                       for entry in pending):
                    return
                pending.append({
                    'path': candidate['path'],
                    'compressed': candidate['compressed'],
                    'device': candidate['device'],
                    'inode': candidate['inode'],
                    'offset': 0,
                    'size': candidate['size'],
                    'mtime_ns': candidate['mtime_ns'],
                    'fingerprint': '',
                    'copytruncate': False,
                })
                claimed.add(candidate['path'])
                log.info('Discovered %s rotated log %s; queued from byte 0', reason, candidate['path'])

            if cutoff is not None:
                for candidate in candidates:
                    if candidate['mtime_ns'] < cutoff:
                        continue
                    queue_candidate(candidate, 'newer')
            if explicit_rotated_glob:
                for candidate in candidates:
                    queue_candidate(candidate, 'existing (backfill)')

        pending.sort(key=lambda entry: entry.get('mtime_ns') or 0)
        remaining_pending = []
        for entry in pending:
            path = entry.get('path')
            if not path or not os.path.isfile(path):
                remaining_pending.append(entry)
                log.warning('Rotated log %s is not available; keeping it queued for a later parse', path)
                continue
            if entry.get('device') is not None and entry.get('inode') is not None:
                try:
                    current_stat = os.stat(path)
                except OSError:
                    current_stat = None
                if (current_stat is None or current_stat.st_dev != entry.get('device')
                        or current_stat.st_ino != entry.get('inode')):
                    entry['path'] = None
                    remaining_pending.append(entry)
                    log.warning(
                        'Rotated log path %s no longer refers to the queued file; keeping it queued',
                        path,
                    )
                    continue
            offset = int(entry.get('offset') or 0)
            compressed = bool(entry.get('compressed') or _is_compressed_log(path))
            log.info(
                'Draining rotated log %s from %sbyte %d',
                path, 'compressed ' if compressed else '', offset,
            )
            result = await (read_gzip_file(path, offset) if compressed else read_plain_file(path, offset, False))
            if result is None:
                remaining_pending.append(entry)
                continue
            processed.append({
                'path': path,
                'device': entry.get('device'),
                'inode': entry.get('inode'),
                'size': entry.get('size'),
                'mtime_ns': entry.get('mtime_ns'),
                'head_fingerprint': _gzip_head_fingerprint(path) if compressed else _plain_head_fingerprint(path),
            })
            log.info('Drained rotated log %s', path)
        pending = remaining_pending
        processed = processed[-200:]

    opened_signature = None
    try:
        opened_signature = _log_file_signature(logfile)
    except OSError:
        opened_signature = None
    log.info('Parsing current log %s from byte %d', logfile, current_start)
    current_end = await read_plain_file(logfile, current_start, remember_position)
    if current_end is None:
        current_end = current_start

    parse_position = None
    if remember_position:
        try:
            final_signature = _log_file_signature(logfile)
        except OSError:
            final_signature = None
        if final_signature is not None:
            if (opened_signature and (opened_signature['device'] != final_signature['device']
                                      or opened_signature['inode'] != final_signature['inode'])):
                log.info(
                    'Current log %s rotated while it was being parsed; new file will be read from byte 0 next time',
                    logfile,
                )
                processed.append({
                    'path': opened_signature['path'],
                    'device': opened_signature['device'],
                    'inode': opened_signature['inode'],
                    'size': opened_signature['size'],
                    'mtime_ns': opened_signature['mtime_ns'],
                })
                current_offset = 0
                current_fingerprint = ''
            else:
                current_offset = current_end
                current_fingerprint = _plain_fingerprint(logfile, current_offset) or ''
            current_state = dict(final_signature)
            current_state['offset'] = current_offset
            current_state['fingerprint'] = current_fingerprint
            current_state['head_fingerprint'] = _plain_head_fingerprint(logfile) or ''
            parse_position = {
                'version': 2,
                'current': current_state,
                'pending': pending,
                'processed': processed[-200:],
            }
            log.info(
                'Parsed current log %s from byte %d to %d (%d new byte(s))',
                logfile, current_start, current_offset, max(0, current_offset - current_start),
            )
            if pending:
                log.info('%d rotated log file(s) remain queued for a later parse', len(pending))

    log.info('Finished parsing log file %s', logfile)
    multiple_recipients = defaultdict(list)
    multiple_recipients_qids = []
    for qid, statuses in multiple_recipient_statuses.items():
        if len(statuses) <= 1:
            continue
        multiple_recipients_qids.append(qid)
        for entry in statuses.values():
            if entry.get('mail_to_alias'):
                multiple_recipients[qid].append({
                    'mail_to': entry['mail_to'],
                    'mail_to_alias': entry['mail_to_alias'],
                })
            else:
                multiple_recipients[qid].append(entry['mail_to'])

    return {
        'messages': messages,
        'multiple_recipients_qids': multiple_recipients_qids,
        'multiple_recipients': multiple_recipients,
        'multiple_recipient_statuses': {
            qid: list(statuses.values())
            for qid, statuses in multiple_recipient_statuses.items()
            if qid in multiple_recipients
        },
        'parse_position': parse_position,
    }

# Matches RFC 2047 encoded words; group 4 is "?=", or the end of a truncated log line
_ENCODED_WORD_RE = re.compile(r'=\?([^?]+)\?([BbQq])\?([^?]*)(\?=|$)', re.IGNORECASE)
_INCOMPLETE_QP_RE = re.compile(r'=[0-9A-Fa-f]?$')
_SEPARATOR_RE = re.compile(r'[\s?]*')


def _decode_bytes(payload: bytes, charset: str, incomplete: bool = False) -> str:
    text = None
    for encoding in (charset, 'utf-8', 'latin-1'):
        try:
            text = payload.decode(encoding, errors='replace')
            break
        except LookupError:
            continue
    if text is None:
        text = payload.decode('utf-8', errors='replace')
    if incomplete:
        text = text.rstrip('\ufffd')
    return text


def _decode_encoded_word(match):
    charset = match.group(1).split('*', 1)[0]
    method = match.group(2).lower()
    text = match.group(3).strip()
    complete = match.group(4) == '?='
    try:
        if method == 'b':
            if len(text) % 4 == 1:
                text = text[:-1]
            text += '=' * (-len(text) % 4)
            return charset, base64.b64decode(text, validate=False), complete
        text = text.replace('_', ' ')
        if not complete:
            text = _INCOMPLETE_QP_RE.sub('', text)
        return charset, quopri.decodestring(text), complete
    except Exception:
        return charset, None, complete


def decode_subject(value):
    """
    Decode RFC 2047 subjects like rspamd: glue adjacent same-charset words before
    decoding, tolerate Postfix's "?=??=?" separators, and salvage truncated words.
    """
    if not isinstance(value, str):
        return value

    value = value.strip()
    if not value:
        return value
    if '=?' not in value:
        return re.sub(r'\s+', ' ', value).strip()

    parts = []
    buffer = bytearray()
    buffer_charset = None
    incomplete = False

    def flush():
        nonlocal buffer_charset, incomplete
        if buffer and buffer_charset is not None:
            parts.append(_decode_bytes(bytes(buffer), buffer_charset, incomplete))
        buffer.clear()
        buffer_charset = None
        incomplete = False

    position = 0
    for match in _ENCODED_WORD_RE.finditer(value):
        plain = value[position:match.start()]
        if plain and not _SEPARATOR_RE.fullmatch(plain):
            flush()
            parts.append(plain)

        charset, payload, complete = _decode_encoded_word(match)
        if payload is None:
            flush()
            parts.append(match.group(0))
        else:
            if buffer_charset is not None and buffer_charset.lower() != charset.lower():
                flush()
            buffer_charset = charset
            buffer.extend(payload)
            incomplete = not complete
        position = match.end()

    tail = value[position:]
    if tail and not _SEPARATOR_RE.fullmatch(tail):
        flush()
        parts.append(tail)
    else:
        flush()

    return re.sub(r'\s+', ' ', ''.join(parts)).strip()


def _status_domain(value) -> str:
    if value and '<>' not in value and '@' in value:
        return value.split('@')[1]
    return ''


def _prepare_message(m):
    status = m.get('status') or {}
    if status:
        if status.get('code') not in VALID_STATUS_CODES:
            if status.get('message'):
                status['message'] = (status.get('code') or '') + status['message']
            else:
                status['message'] = 'no status message found'
            status['code'] = 'unknown'
    else:
        status = {'code': 'unknown', 'message': 'no status message found'}
    m['status'] = status

    try:
        m['subject'] = decode_subject(m.get('subject'))
    except Exception:
        pass

    mfrom = m.get('mail_from') or ''
    mto = m.get('mail_to') or ''
    if _status_domain(mfrom) in settings.ignore_domains or _status_domain(mto) in settings.ignore_domains:
        return None
    return m


async def _import_phase():
    r, conn, r_q = await get_rethink()
    r_q: rethinkdb.query

    housekeeping_days = settings.housekeeping_days
    if housekeeping_days and housekeeping_days > 0:
        log.info('Start housekeeping')
        hk_result = await housekeeping(housekeeping_days)
        log.info('Finished housekeeping')
        if hk_result['status'] == 'true':
            log.info('Housekeeping deleted %d messages older than %d day(s)', hk_result['deleted'], housekeeping_days)
        else:
            log.info('Housekeeping deleted nothing. No messages older than %d day(s) or nothing matched.', housekeeping_days)
    else:
        log.info('Housekeeping is not configured, old data will not be deleted!')

    log.info('Importing %s log file', settings.mta)
    import_output = await import_log(settings.mail_log)

    multiple_recipients = import_output['multiple_recipients']
    multiple_recipient_statuses = import_output['multiple_recipient_statuses']
    msgs = import_output['messages']
    msg_list = [{"id": qid, **msg.clean_dict(convert_time=r_q.expr)} for qid, msg in msgs.items()]
    log.info('Total of %d message entries', len(msg_list))

    save_list = []
    skipped_incomplete = 0
    prepare_errors = 0
    for m in msg_list:
        try:
            # Queue data is only complete once a final delivery status is logged
            if (m.get('status') or {}).get('code') not in COMPLETE_STATUS_CODES:
                log.info('Deferred incomplete queue %s (no final status)', m.get('id'))
                skipped_incomplete += 1
                continue
            m = _prepare_message(m)
            if m is None:
                continue
            if m.get('id') in multiple_recipients:
                recipients = multiple_recipients[m.get('id')]
                allowed_recipients = {
                    recipient['mail_to'] if isinstance(recipient, dict) else recipient
                    for recipient in recipients
                }
                m['mail_to'] = json.dumps(recipients)
                m['recipient_statuses'] = [
                    status for status in multiple_recipient_statuses.get(m.get('id'), [])
                    if status.get('mail_to') in allowed_recipients
                ]
                m['status']['code'] = 'multiple'
                m['status']['message'] = 'multiple, see log lines below'
            save_list.append(save_obj('sent_mail', m, primary='id', onconflict=OnConflict.UPDATE))
        except Exception:
            prepare_errors += 1
            log.exception('Error while preparing email %s', m)

    if skipped_incomplete:
        log.info('Deferred %d incomplete message(s) without a final status', skipped_incomplete)

    log.info('Saving %d message entries', len(save_list))
    results = await asyncio.gather(*save_list, return_exceptions=True)
    errors = [result for result in results if isinstance(result, Exception)]
    if errors:
        log.error('%d message(s) failed to save. First error: %s', len(errors), errors[0])
        raise RuntimeError(f'{len(errors)} message(s) failed to save') from errors[0]

    if prepare_errors:
        log.warning(
            'Not saving parse position because %d message(s) failed preparation; they will be retried on the next parse',
            prepare_errors,
        )
    elif import_output.get('parse_position') is not None:
        _save_parse_position(import_output['parse_position'])


async def main():
    if not await wait_for_rethink():
        log.error('RethinkDB did not become ready in time, parser aborted')
        raise RuntimeError('RethinkDB is not ready')

    try:
        for attempt in range(3):
            try:
                await _import_phase()
                break
            except Exception:
                log.exception('Error while processing log file (attempt %d of 3)', attempt + 1)
                if attempt == 2:
                    raise
                __STORE.clear()
                await asyncio.sleep(5)
    finally:
        try:
            with open(settings.parse_done_file, 'w') as marker:
                marker.write(f'{time.time():.6f}')
        except OSError:
            log.warning('Could not write parser completion marker %s', settings.parse_done_file)
    log.info('Finished!')
