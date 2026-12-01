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

VERSION = "2.0.0"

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


def _load_saved_parse_position():
    try:
        with open(settings.parse_position_file, 'r') as handle:
            data = json.load(handle)
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return None


def _save_parse_position(position: dict) -> None:
    try:
        temp_path = settings.parse_position_file + '.tmp'
        with open(temp_path, 'w') as handle:
            json.dump(position, handle)
        os.replace(temp_path, settings.parse_position_file)
        log.info(
            'Saved parse position for %s at byte %s',
            position.get('path'),
            position.get('offset'),
        )
    except OSError:
        log.warning('Could not save parse position to %s', settings.parse_position_file)


async def import_log(logfile: str) -> Dict[str, object]:
    log.info('Opening log file %s', logfile)
    messages = {}
    multiple_recipient_statuses = defaultdict(dict)

    remember_position = settings.parse_remember_position
    start_offset = 0
    end_offset = 0
    if remember_position:
        saved_position = _load_saved_parse_position()
        try:
            current_signature = _log_file_signature(logfile)
        except OSError:
            current_signature = None
        if (saved_position and current_signature
                and saved_position.get('path') == current_signature['path']
                and saved_position.get('device') == current_signature['device']
                and saved_position.get('inode') == current_signature['inode']):
            try:
                saved_offset = int(saved_position.get('offset', 0))
            except (TypeError, ValueError):
                saved_offset = 0
            if 0 <= saved_offset <= current_signature['size']:
                if (saved_offset == current_signature['size']
                        and saved_position.get('mtime_ns') != current_signature['mtime_ns']):
                    log.info(
                        'Log file %s changed without growing; parsing from the beginning',
                        logfile,
                    )
                else:
                    start_offset = saved_offset
                    log.info(
                        'Resuming parse of %s from remembered byte %d (file size %d)',
                        logfile, start_offset, current_signature['size'],
                    )
            else:
                log.info(
                    'Saved parse position for %s is outside the current file; parsing from the beginning',
                    logfile,
                )
        else:
            log.info('No usable saved parse position for %s; parsing from the beginning', logfile)

    with open(logfile, 'rb') as f:
        if start_offset:
            f.seek(start_offset)
        while True:
            line_start = f.tell()
            raw_line = f.readline()
            if not raw_line:
                break
            if not raw_line.endswith(b'\n') and remember_position:
                f.seek(line_start)
                log.info('Log file %s ends with a partial line; leaving it for the next parse', logfile)
                break
            end_offset = f.tell()
            line = raw_line.decode(errors='replace')

            m = match.search(line) if settings.mta == 'exim' else match.match(line)
            if not m:
                continue

            dtime = None
            for found in datefinder.find_dates(line[:settings.datetime_input_length]):
                dtime = found
                break
            if dtime is None:
                log.debug('Could not extract datetime from log line: %s', line.strip())
                continue

            try:
                dtime = moment.date(dtime, settings.datetime_format).date.replace(tzinfo=timezone.utc)
            except Exception:
                log.debug('Could not parse datetime from log line: %s', line.strip())
                continue

            if settings.mta == 'exchange':
                msg, qid = m.groups()
                qid = qid[:-1]
            else:
                qid, msg = m.groups()

            if settings.mta == 'postfix' and qid == 'NOQUEUE':
                # NOQUEUE lines have no queue id; only rejects carry a complete record
                if not msg.lstrip().lower().startswith('reject:'):
                    continue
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

    parse_position = None
    if remember_position:
        try:
            final_signature = _log_file_signature(logfile)
        except OSError:
            final_signature = None
        if final_signature is not None:
            new_end = end_offset if end_offset >= start_offset else start_offset
            parse_position = dict(final_signature)
            parse_position['offset'] = new_end
            new_bytes = max(0, new_end - start_offset)
            if new_bytes:
                log.info(
                    'Parsed %d new byte(s) from %s (byte %d -> %d)',
                    new_bytes, logfile, start_offset, new_end,
                )
            else:
                log.info('No new complete log lines in %s since byte %d', logfile, start_offset)

    log.info('Finished parsing log file %s', logfile)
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
            log.exception('Error while preparing email %s', m)

    if skipped_incomplete:
        log.info('Deferred %d incomplete message(s) without a final status', skipped_incomplete)

    log.info('Saving %d message entries', len(save_list))
    results = await asyncio.gather(*save_list, return_exceptions=True)
    errors = [result for result in results if isinstance(result, Exception)]
    if errors:
        log.error('%d message(s) failed to save. First error: %s', len(errors), errors[0])
        raise RuntimeError(f'{len(errors)} message(s) failed to save') from errors[0]

    if import_output.get('parse_position') is not None:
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
