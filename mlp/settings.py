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
from collections import namedtuple
from datetime import datetime
from typing import List, Dict

import os
import pytz
import json

from os import getenv as env, path as path, listdir as listdir
from dotenv import load_dotenv

load_dotenv()


def env_bool(name, default=False):
    value = env(name)
    if value is None or value.strip() == '':
        return default
    return value.strip().lower() in ('1', 'true', 'yes', 'on')


def env_int(name, default=0):
    value = env(name)
    if value is None or value.strip() == '':
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def env_csv(name, default=None):
    value = env(name)
    if value is None or value.strip() == '':
        return default if default is not None else []
    return [item.strip() for item in value.split(',') if item.strip()]

DEBUG = env_bool('DEBUG', False)

vue_debug = env_bool('VUE_DEBUG', False)
"""
If True, the development version of Vue (with devtools support and logging) will be used instead of the 
production minified version.
"""

rethink_host = env('RETHINK_HOST', 'localhost')
rethink_port = int(env('RETHINK_PORT', 28015))
rethink_db = env('RETHINK_DB', 'maildata')
rethink_arr_limit = int(env('RETHINK_ARR_LIMIT', 100000))

rethink_tables = [
    ('sent_mail', 'auth', ['status_code', 'mail_from', 'mail_to', 'mail_to_alias', 'timestamp', 'first_attempt', 'last_attempt']),
]

# add ldap vars from env
ldap_connect = env('LDAP_CONNECT','')
ldap_version = int(env('LDAP_VERSION',3))
ldap_bind_dn = env('LDAP_BIND_DN', '')
ldap_bind_dn_pwd = env('LDAP_BIND_DN_PWD', '')
ldap_searchbase = env('LDAP_SEARCHBASE' ,'')
ldap_searchfilter = env('LDAP_SEARCHFILTER', '(%s=%s)')
ldap_username_attr = env('LDAP_USERNAME_ATTR', '')
ldap_username_domain_part = env('LDAP_USERNAME_DOMAIN_PART', '')

mail_domain = env('MAIL_DOMAIN', '')

# undocumented: license token checked before suppressing the automatic donate dialog
donate_token = env('DONATE_TOKEN', '')
license_server_url = env('LICENSE_SERVER_URL', 'https://license.drlight.fun/')

mail_log_path = env('MAIL_LOG_PATH', '/var/log')
mail_log_filename = env('MAIL_LOG_FILENAME', 'mail.log')

mail_log = mail_log_path+'/'+mail_log_filename

secret_key = env('SECRET_KEY', 'SetThis!InYourEnv')

# add prefix var from env
path_prefix = env('PATH_PREFIX', '')

# add housekeeping_days var from env
housekeeping_days = env_int('HOUSEKEEPING_DAYS', 0)

# parser loop interval in minutes (0 disables the automatic loop)
parse_interval = env_int('PARSE_INTERVAL', 1)

# remember log byte position between parser runs to only parse new lines
parse_remember_position = env_bool('PARSE_REMEMBER_POSITION', False)
parse_position_file = env('PARSE_POSITION_FILE', '/tmp/mlp_parse_position')
# glob (relative to the log directory) used to discover rotated logs; empty => <log filename>*
parse_rotated_glob = env('PARSE_ROTATED_GLOB', '')

# marker written after each parse so the GUI can refresh without auto-refresh timers
parse_done_file = env('PARSE_DONE_FILE', '/tmp/mlp_parse_done')
parse_next_file = env('PARSE_NEXT_FILE', '/tmp/mlp_next_parse')

# add datetime_format var from env
datetime_format = env('DATETIME_FORMAT', 'HH:mm:ss, DD.MM.YYYY')

# add datetime_input_length var from env
datetime_input_length = env_int('DATETIME_INPUT_LENGTH', 20)

# add mail_log_timestamp_convert var from env
mail_log_timestamp_convert = env_bool('MAIL_LOG_TIMESTAMP_CONVERT', False)

# add gui_max_log_period var from env
gui_max_log_period = env_int('GUI_MAX_LOG_PERIOD', 4320)

# add mta var from env
mta = env('MTA', '')

# add exclude from top senders
exclude_from_top_senders = env('EXCLUDE_FROM_TOP_SENDERS', '')

# add exclude from top recipients
exclude_from_top_recipients = env('EXCLUDE_FROM_TOP_RECIPIENTS', '')

def _timezone_from_localtime(roots):
    """Find the zoneinfo name whose data matches /etc/localtime."""
    try:
        with open('/etc/localtime', 'rb') as fh:
            localtime_data = fh.read()
    except OSError:
        return None

    skip = {
        'localtime', 'posixrules', 'Factory', 'zone.tab', 'zone1970.tab',
        'iso3166.tab', 'leapseconds', 'tzdata.zi',
    }
    fallback = None
    for root in roots:
        if not path.isdir(root):
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            # posix/ and right/ hold alternative rule sets, not zone names
            dirnames[:] = [d for d in dirnames if d not in ('posix', 'right')]
            for name in filenames:
                if name in skip or name.endswith(('.tab', '.zi', '.list')):
                    continue
                candidate = path.join(dirpath, name)
                try:
                    if path.getsize(candidate) != len(localtime_data):
                        continue
                    with open(candidate, 'rb') as fh:
                        if fh.read() != localtime_data:
                            continue
                except OSError:
                    continue
                tz_name = path.relpath(candidate, root).replace(os.sep, '/')
                if '/' in tz_name:
                    return tz_name
                fallback = fallback or tz_name
    return fallback


def _detect_timezone():
    """
    Resolve the timezone used to interpret naive log timestamps.

    LOG_TIMEZONE always wins. When it is unset, fall back to the
    container/host timezone (TZ env, /etc/timezone, or /etc/localtime) and
    finally to the current local UTC offset.
    """
    tz_name = (env('LOG_TIMEZONE') or '').strip()
    if tz_name:
        return pytz.timezone(tz_name)

    tz_name = (env('TZ') or '').strip()
    if tz_name:
        try:
            return pytz.timezone(tz_name)
        except pytz.UnknownTimeZoneError:
            pass

    try:
        with open('/etc/timezone') as fh:
            tz_name = fh.read().strip()
        if tz_name:
            return pytz.timezone(tz_name)
    except (OSError, pytz.UnknownTimeZoneError):
        pass

    roots = ('/usr/share/zoneinfo', '/usr/lib/zoneinfo', '/etc/zoneinfo')
    localtime = os.path.realpath('/etc/localtime')
    for root in roots:
        marker = root.rstrip('/') + '/'
        if localtime.startswith(marker):
            try:
                return pytz.timezone(localtime[len(marker):])
            except pytz.UnknownTimeZoneError:
                break

    tz_name = _timezone_from_localtime(roots)
    if tz_name:
        try:
            return pytz.timezone(tz_name)
        except pytz.UnknownTimeZoneError:
            pass

    offset = datetime.now().astimezone().utcoffset()
    if offset is not None:
        return pytz.FixedOffset(int(offset.total_seconds() // 60))
    return pytz.UTC


"""
Timezone used to interpret log timestamps that have no explicit GMT/UTC zone.
Set LOG_TIMEZONE to a pytz compatible timezone to override it; otherwise the
container/host timezone is used.
"""
log_timezone = _detect_timezone()
# exposed to the GUI so displayed and filtering timestamps use the same zone
log_timezone_name = getattr(log_timezone, 'zone', '') or ''
log_timezone_offset_minutes = int(log_timezone.utcoffset(datetime.now()).total_seconds() // 60)

ignore_domains = env_csv('IGNORE_DOMAINS', ['localhost', '127.0.0.1'])

default_limit = env_int('DEFAULT_LIMIT', 50)
max_limit = env_int('MAX_LIMIT', 1000)

# GUI email columns that must stay hidden; status and timestamp are always required
_excluded_gui_columns = []
for _column in env_csv('EXCLUDE_GUI_COLUMNS', []):
    _column = _column.strip().lower()
    _column = 'id' if _column == 'queue_id' else _column
    if _column and _column not in ('status', 'timestamp'):
        _excluded_gui_columns.append(_column)
exclude_gui_columns = list(dict.fromkeys(_excluded_gui_columns))
exclude_gui_columns_json = json.dumps(exclude_gui_columns)

AppError = namedtuple('AppError', 'code message status', defaults=['', 500])
_ERRORS: List[AppError] = [
    AppError('UNKNOWN_ERROR', "An unknown error has occurred. Please contact the administrator of this site.", 500),
    AppError('NOT_FOUND', "The requested resource or URL was not found. You may wish to check the URL for typos.", 404),
    AppError('METHOD_NOT_ALLOWED', "This API endpoint does not allow the requested HTTP method (GET/POST/PUT etc.)", 405),
]
ERRORS: Dict[str, AppError] = {err.code: err for err in _ERRORS}
DEFAULT_ERR: AppError = ERRORS['UNKNOWN_ERROR']

# get all locale lang files
basedir = path.abspath(path.dirname(__file__))
locales_dir = path.join(basedir, 'static/locales')
lang_files = listdir(locales_dir)
new_lang_files_json = {}

for filename in lang_files:
    if not filename.endswith('.json'):
        continue
    with open(path.join(locales_dir, filename), encoding='utf-8') as f:
        data = json.load(f)
    lang, _, _ = filename.partition('.')
    new_lang_files_json[lang] = data['locale_lang']

lang_files = json.dumps(new_lang_files_json)

# SECRET_KEY is used to sign session cookies, so a default value is unsafe
insecure_secret_key = secret_key in ('', 'ChangeMe', 'SetThis!InYourEnv')

# custom brand logo (file path) and uploaded logo storage directory
brand_logo_path = env('BRAND_LOGO_PATH', '')
brand_dir = env('BRAND_DIR', path.join(basedir, 'static/images/brand'))
