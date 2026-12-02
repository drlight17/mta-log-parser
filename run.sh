#!/usr/bin/env bash
################################################################
#                                                              #
#              Production runner script for:                   #
#                                                              #
#                  Postfix Log Parser                          #
#            (C) 2019 Privex Inc.   GNU AGPL v3                #
#                                                              #
#      Privex Site: https://www.privex.io/                     #
#                                                              #
#      Github Repo: https://github.com/Privex/postfix-parser   #
#                                                              #
################################################################

if [ -t 1 ]; then
    BOLD="$(tput bold)" RED="$(tput setaf 1)" GREEN="$(tput setaf 2)" YELLOW="$(tput setaf 3)" BLUE="$(tput setaf 4)"
    MAGENTA="$(tput setaf 5)" CYAN="$(tput setaf 6)" WHITE="$(tput setaf 7)" RESET="$(tput sgr0)"
else
    BOLD="" RED="" GREEN="" YELLOW="" BLUE=""
    MAGENTA="" CYAN="" WHITE="" RESET=""
fi

export PATH="${HOME}/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:${PATH}"

# easy coloured messages function
# written by @someguy123
function msg () {
    # usage: msg [color] message
    if [[ "$#" -eq 0 ]]; then echo ""; return; fi;
    if [[ "$#" -eq 1 ]]; then
        echo -e "$1"
        return
    fi

    ts="no"
    if [[ "$#" -gt 2 ]] && [[ "$1" == "ts" ]]; then
        ts="yes"
        shift
    fi
    if [[ "$#" -gt 2 ]] && [[ "$1" == "bold" ]]; then
        echo -n "${BOLD}"
        shift
    fi
    [[ "$ts" == "yes" ]] && _msg="[$(date +'%Y-%m-%d %H:%M:%S %Z')] ${@:2}" || _msg="${@:2}"

    case "$1" in
        bold) echo -e "${BOLD}${_msg}${RESET}";;
        [Bb]*) echo -e "${BLUE}${_msg}${RESET}";;
        [Yy]*) echo -e "${YELLOW}${_msg}${RESET}";;
        [Rr]*) echo -e "${RED}${_msg}${RESET}";;
        [Gg]*) echo -e "${GREEN}${_msg}${RESET}";;
        * ) echo -e "${_msg}";;
    esac
}



######
# Directory where the script is located, so we can source files regardless of where PWD is
######

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

cd "$DIR"

[[ -f .env ]] && source .env || msg yellow " >> Warning: No .env file found."

# Keep Python/tzlocal aligned with the log timezone. When LOG_TIMEZONE is
# unset, leave TZ alone so the container/host timezone (e.g. /etc/localtime) is used.
if [[ -n "${LOG_TIMEZONE:-}" ]]; then
    export TZ="${LOG_TIMEZONE}"
fi

# Parser loop interval in minutes (0 disables the automatic parser loop)
: ${PARSE_INTERVAL='1'}
if ! [[ "$PARSE_INTERVAL" =~ ^[0-9]+$ ]]; then
    msg yellow " >> Warning: invalid PARSE_INTERVAL '$PARSE_INTERVAL', using 1"
    PARSE_INTERVAL=1
fi

# Override these defaults inside of `.env`
: ${HOST='127.0.0.1'}
: ${PORT='8487'}
: ${GU_WORKERS='10'}    # Number of Gunicorn worker processes
: ${PARSE_NEXT_FILE='/tmp/mlp_next_parse'}

parse_log () {
    printf '%s,000 %-12s %-8s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" 'mlp.main' 'INFO' "$1"
}

parse_loop () {
    exec 9>/tmp/lck_mlp_loop
    if ! flock -n 9; then
        msg yellow "Parser loop is already running"
        return 1
    fi
    rm -f "$PARSE_NEXT_FILE"
    while true; do
        parse_log "Parsing mail log (interval ${PARSE_INTERVAL} min)"
        flock -n /tmp/lck_mlp ./manage.py parse || true
        echo $(( $(date +%s) + PARSE_INTERVAL * 60 )) > "$PARSE_NEXT_FILE"
        sleep $((PARSE_INTERVAL * 60))
    done
}

case "$1" in
    dev*)
        QUART_APP=wsgi QUART_ENV=development ./manage.py runserver --host "${HOST}" --port "${PORT}"
        ;;
    ''|prod*)
        if [ "$PARSE_INTERVAL" -gt 0 ]; then
            parse_loop &
            PARSE_LOOP_PID=$!
            trap 'kill "$PARSE_LOOP_PID" 2>/dev/null' EXIT
        fi
        hypercorn -b "${HOST}:${PORT}" -w "$GU_WORKERS" wsgi
        ;;
    cron)
        if [ "$PARSE_INTERVAL" -gt 0 ]; then
            parse_loop
        else
            msg yellow "PARSE_INTERVAL=0, parser loop is disabled"
        fi
        ;;
    import|parse*)
        flock -n /tmp/lck_mlp ./manage.py parse || true
        ;;
    *)
        echo "Runner script for MTA Log Parser"
        echo ""
        msg bold red "Unknown command.\n"
        msg bold green "MTA Log Parser - (C) 2022"
        msg bold green "    Source: https://github.com/drlight17/mta-log-parser\n"
        msg green "Available run.sh commands:\n"
        msg yellow "\t dev - Start the Flask development server - UNSAFE FOR PRODUCTION"
        msg yellow "\t prod - Start the production Hypercorn server with the parser loop"
        msg yellow "\t cron - Run the parser loop only"
        msg yellow "\t parse - Parse and import Postfix logs once"
        msg yellow "\n\t Parser loop interval is set by PARSE_INTERVAL (minutes, default 1, 0 disables)"
        msg
        ;;
esac
