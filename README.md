<h1><img align="center" height="60" src="mlp/static/images/logo.png"> MTA Log Parser with Web UI</h1>



This is a small application designed to parse the log output of SMTP servers (postfix, exim (**since ver. 1.8 read info about on [this page](https://github.com/drlight17/mta-log-parser/wiki/Exim-and-correct-log-parsing)**), sendmail and Microsoft Exchange are supported for now), and convert it into easily queryable data inside of [RethinkDB](https://rethinkdb.com/).

It includes a Web UI built with [Quart](https://github.com/pgjones/quart) and [VueJS](https://vuejs.org/) - allowing
for easily navigating and filtering the log data straight from your browser.

There are also some summaries and stats charts in GUI.

This is a fork of abandoned [Privex postfix log parser](https://github.com/Privex/postfix-parser).

**DISCLAIMER:** The Web UI includes internal DB password authentication and external LDAP mechanisms. Only one is operational in the same time. Read "LDAP authentication" section below.

This application is NOT intended to be public facing - we strongly recommend for production use-cases that it's
kept restricted within a corporate VPN / LAN.

There's also no requirement to run both the Web UI and the actual log parser/importer on the same server, as the
parsed data is kept in RethinkDB - thus you can run the WebUI on a separate server as long as it has access to the
RethinkDB server. Dockerized however is designed to run on the same server, but you can simply edit Dockerfile and docker-compose.yaml to your needs.

<h2>GUI Screenshots</h2>

<img align="center" src="Screenshot1.png">
<div align="center" ><em>1. Log View Dark Web UI</em></div>
<br>
<img align="center" src="Screenshot2.png">
<div align="center" ><em>2. Email Show Modal Dark</em>em></div>
<br>
<img align="center" src="Screenshot3.png">
<div align="center" ><em>3. Summaries and stats</em>em></div>
<br>
<img align="center" src="Screenshot4.png">
<div align="center" ><em>4. XLS table export dialogue</em>em></div>
<br>

Dockerized usage (recommended for production and development)
========
All maintained docker images could be found [here](https://hub.docker.com/r/drlight17/mta-log-parser/tags).

**Pre-requirements**
- Docker.io (tested on 23.0.2)
- Docker-compose (tested on 2.9.0)

```
If you want to use complete image downloaded from docker hub (fro production) then you don't have to git clone full repo. You will only need docker-compose.yaml from the root path and create .env file (see decription below).
git clone https://github.com/drlight17/mta-log-parser
cd mta-log-parser
cp example.env .env

# If you want to build your image of mta-log-parser then copy Dockerfile and docker-compose.yaml files from build
# dir to the root path (recommended for development). If you want to use complete image downloaded from docker hub then pass this step (recommended for production).
yes | cp -rf ./build/Dockerfile ./Dockerfile
yes | cp -rf ./build/docker-compose.yaml ./docker-compose.yaml

# Adjust the example .env as needed. Make sure you set SECRET_KEY to a long random string
# to the password you want to use to log into the web application. Other variables are described. 
nano .env

# To build and run app with web GUI run
docker-compose up -d

# Containers use the host timezone via /etc/localtime. Set LOG_TIMEZONE (e.g. Europe/Moscow) to interpret log timestamps that have no explicit GMT/UTC zone; the parser stores normalized UTC timestamps.

# To stop app with web GUI app run
docker-compose down

# Log parsing runs automatically inside the container every PARSE_INTERVAL minutes (default 1).
# Set PARSE_INTERVAL in .env (0 disables the loop). Use the "Parse now" GUI button to run it immediately.
# Set PARSE_REMEMBER_POSITION=true to resume from the last remembered log byte position and parse only new lines (default false).
# Rotated files matching PARSE_ROTATED_GLOB (default: <MAIL_LOG_FILENAME>*) are drained too; gzip is supported, other compression formats are kept queued with a warning. Use logrotate delaycompress or keep rotated files long enough for the parser to catch up.




```
GUI access
========
Rethinkdb web gui is available on the port 8080 (you may change expose port in .env).

Web GUI will be available on the port and path you specified in .env. During the first GUI open you will be promted to create the first user account.

Then to control user account use the corresponding account control button in the GUI after successful login.

If the last user account will be deleted you will be logged out to the login screen.

LDAP authentication
========
Web GUI will use LDAP instead of internal authentication mechanism if LDAP connection is configured in .env file. Check [example.env](https://github.com/drlight17/mta-log-parser/blob/master/example.env) for the reference.

Table export
=========
Currently displayed table could be exported to xls file for further usage by using the appropriate button.

Dockerized upgrade version
========

Simply run upgrade.sh. It downloads `example.env` from the latest GitHub tag, backs up the current `.env`, merges configured values into the new template, and recreates the containers.

You can also start the upgrade from the GUI: click the available version notice and choose **Run upgrade.sh**. The bundled build/deploy compose files include a restricted Docker socket proxy, and the application image contains the Docker CLI and Compose. The upgrade runs in a detached helper container so it survives `docker compose down`; its output is shown in the GUI and the log is also written to `upgrade.log` next to the compose file.

The production `deploy/` directory ships `upgrade.sh` and mounts it at `/app/deploy` (`MLP_UPGRADE_DIR`), so the GUI can run the same host script that sits next to `docker-compose.yaml`.

**Application will detect the finished upgrade procedure and will be forced to clear all cached data, cookies and will logout current user session!**

Install in your system (not recommended as I provide **no support** for this type of usage (issues will be closed, questions will not be answered))
========

**Pre-requirements**

 - [RethinkDB](https://rethinkdb.com/) (for storing the queryable log data)
 - Python 3.8 MINIMUM (will not work on earlier versions)
 - Pipenv (`python3 -m pip install pipenv`) - for creating a virtualenv + installing dependencies


```

apt update -y
apt install -y python3 python3-dev python3-pip libsasl2-dev python-dev-is-python3 libldap2-dev libssl-dev

python3 -m pip install -U pipenv

adduser --gecos "" --disabled-password mailparser
# To ensure that the parser is able to read the mail.log, add the user to the appropriate groups
gpasswd -a mailparser syslog adm postfix

su - mailparser

git clone https://github.com/drlight17/mta-log-parser
cd mta-log-parser
pipenv install

cp example.env .env
# Adjust the example .env as needed. Make sure you set SECRET_KEY to a long random string
# to the password you want to use to log into the web application.
nano .env

# The production service runs the parser loop automatically every PARSE_INTERVAL minutes
# (default 1, set it in .env; 0 disables the loop). The GUI "Parse now" button starts it immediately.
# `./run.sh parse` still runs a single import manually.

####
# DEVELOPMENT
####

./run.sh dev         # Run the development server with automatic restart on edits
./run.sh parse       # Import MAIL_LOG immediately

####
# PRODUCTION
####

exit

# (AS ROOT)

# Production systemd service for the WebUI
install -m 644 /home/mailparser/mta-log-parser/mta-log-parser.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable mta-log-parser.service
```
Nginx reverse proxy
===================
If you want to use nginx reverse proxy for WebUI  with the URL path, i.e."/logs" ( like https://domain.org/logs ), make sure you have added PATH_PREFIX=/logs
var into .env file):
```
location /logs/ {
   proxy_pass http://domain.org:8487;
}
```
Custom parser regular expressions
=================================
Built-in parser expressions for the selected `MTA` can be overridden from `.env` without editing source. See the `PARSER_*_REGEX` block in `example.env`. The main matcher (`PARSER_MATCH_REGEX`) must keep group 1 = queue/message id and group 2 = log message, and field matchers must keep their existing group order. Empty values use the built-in pattern; an invalid expression stops the parser with a clear error.

Note: Postfix logs `warning: header Subject:` lines with the header value truncated to 200 characters (`%.200s` in Postfix `cleanup`). Subjects longer than that cannot be fully recovered from the MTA log; the parser decodes and shows as much as was logged. Systems that read the full message (such as rspamd) can show the complete subject.

Etc
========
More info will be published in the [project wiki](https://github.com/drlight17/mta-log-parser/wiki).

# License

This project is licensed under the **GNU AGPL v3**

For full details, please see `LICENSE.txt` and `AGPL-3.0.txt`.

# 💰 Support
This application is absolutely free. But any attention motivates me to support the application. You can send any donation to a Sber card (Yuri Olegovich S.):
```
2202 2021 5875 7462
```
and/or [![GitHub stars](https://img.shields.io/github/stars/drlight17/mta-log-parser.svg?style=social&label=Star&logo=github)](https://github.com/drlight17/mta-log-parser) this repository. 




