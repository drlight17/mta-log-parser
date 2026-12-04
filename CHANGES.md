Ver. 2.1.0
- ~~BUG: clear version/notice cookies across `/`, `/log` and other visited paths so duplicate `mlp_current_version` cookies cannot cause an endless upgrade-cleanup loop~~
- ~~BUG: recreate email table rows on every refresh and ignore stale overlapping email responses so live updates cannot mix recipients/statuses between queue ids~~
- ~~NEW: add Docker socket proxy, Docker CLI/Compose and the upgrade script to the build/deploy compose files for GUI-driven upgrades~~
- ~~BUG: key email table rows by queue id, status code and recipients so live refreshes cannot reuse a row and show stale/wrong multiple-recipient or status cells~~
- ~~NEW: GUI upgrades run through a detached helper container using a restricted Docker socket proxy and stream the upgrade log back to the GUI~~
- ~~NEW: clicking the available version offers running the local upgrade.sh (with its output shown in the GUI) or opening the release page~~
- ~~NEW: upgrade.sh downloads the latest version of itself from GitHub, replaces the local script and re-runs it~~
- ~~BUG: refresh stats/charts after parsing only when more than 8 new rows were added; overall_pie additionally refreshes only after its hour-long cache expires; otherwise keep charts cookie-cached across page switches and full reloads, including saved/URL filter restoration~~
- ~~BUG: reset column widths without reloading the email table data~~
- ~~BUG: scroll the sticky email table header exactly to the viewport top after page loads/switches, including with resizable columns~~
- ~~BUG: keep the loader visible until resizable column layout is ready, then realign the sticky header before revealing the table~~
- ~~BUG: collapse the mobile sticky table header row and align the hide-sticky-header-button exactly to the viewport top~~
- ~~BUG: align the first mobile row below the visible sticky header in both expanded and collapsed states~~
- ~~BUG: open the columns context menu with a long touch anywhere on the mobile table header, including the collapsed header button~~
- ~~BUG: show a not-allowed cursor when dragging the non-hideable timestamp/status columns outside the table~~
- ~~BUG: show the dragged column header under the pointer during reordering~~
- ~~BUG: don't start column dragging/reordering on a mobile long touch~~
- ~~BUG: re-align the mobile sticky header after the opened charts change the page height~~
- ~~BUG: include the mobile sticky header-to-first-row gap when aligning the table top~~
- ~~BUG: hide/show table columns without reloading the email table data~~
- ~~BUG: don't reload the email table when removing or disabling an empty additional text filter~~
- ~~BUG: on MLP upgrade force-clear cookies, localStorage, sessionStorage and Cache Storage, then reload with the upgrade notification~~
- ~~BUG: show chart "cached" timestamps in the current GUI timezone~~
- ~~BUG: use the same page-loader appearance and animation for email-modal page switches~~
- ~~BUG: Home/End in the email modal now jump to the first/last email across all pages like the double-arrow buttons~~
- ~~BUG: show the column-header hint title even when resizable columns are disabled~~
- ~~BUG: don't restore the saved email page or trigger an email reload on the auth/login pages, which caused an endless loader~~
- ~~BUG: keep the session (including "remember me") during temporary RethinkDB connection errors instead of logging the user out~~
- ~~NEW: show the standard localized loading modal while switching pages from the email modal~~
- ~~BUG: fade the email modal out opposite to the page-switch direction while the loading modal appears (left click exits right and vice versa)~~
- ~~BUG: wait for the page content and loading modal before auto-opening the donate modal so auth pages no longer show it empty~~
- ~~BUG: apply the DONATE_TOKEN license check to every endpoint, including API and auth pages, and hide the donate link server-side when licensed~~
- ~~BUG: when LOG_TIMEZONE is set, parse, store, serialize and display email timestamps in that timezone consistently in RethinkDB and the GUI~~
- ~~BUG: read the raw status code from the status cell when filtering so clicking status values still works after parse/refresh updates~~
- ~~BUG: when BRAND_LOGO_PATH is set, use that logo, lock GUI upload/removal and show an environment-variable notice in the logo tooltip~~
- ~~NEW: move the pause/resume automatic refresh button next to "Parse now" in the top menu~~
- ~~BUG: keep "Remove filter" buttons clickable when a text filter is disabled with its toggle~~
- ~~BUG: skip resizable column widths in the narrow stacked table layout so the page is no longer distorted and squeezed to the left~~
- ~~NEW: reorder emails table columns by dragging their headers, hide a column by dropping its header outside the table, persist the custom layout and respect it in Excel exports~~
- ~~NEW: add a "Reset column positions" action to the table header context menu when the column order differs from the default~~
- ~~BUG: hide a column when its header is released outside the table even if the browser does not emit a drop event~~
- ~~BUG: restore the localized loading label alongside the single boot spinner~~
- ~~BUG: use one persistent boot spinner with an opaque theme-aware overlay, a short hide debounce and ease-in-out fade transitions, preventing mismatched loading circles and unstyled footer flashes~~
- ~~BUG: apply the configured background blur to Notie dialogs such as export, matching the other GUI modals~~
- ~~BUG: keep every notie alert and dialog (including export) crisp above blurred modals and theme notie overlays/inputs for dark mode~~
- ~~BUG: stop treating expected static-file and unknown-URL 404 responses as warning-level errors with tracebacks~~
- ~~BUG: return 401 from /api/auth, force logout with stale storage cleanup on auth failures, and recover from corrupt locale cache without reload loops~~
- ~~NEW: allow selecting multiple statuses in the status filter dropdown and mark clicked status metadata values; backend accepts comma-separated status_codes~~
- ~~NEW: upgrade.sh downloads example.env from the latest GitHub tag, merges the existing .env with it while preserving configured values, backs up the old file, and adds new settings~~
- ~~BUG: apply LOG_TIMEZONE to naive log timestamps, keep explicit GMT/UTC lines in UTC, and export TZ so tzlocal no longer warns about missing timezone configuration~~
- ~~BUG: keep the remembered parse position unchanged when message preparation fails so those lines are retried~~
- ~~BUG: drain rotated logs from their last remembered offset before the current file, with a pending-file queue, inode/content matching, gzip and copytruncate support, so no lines are lost during rotation~~
- ~~NEW: optionally remember the log byte position between parser runs with PARSE_REMEMBER_POSITION (default false), parsing only new lines and logging resume/save actions~~
- ~~BUG: derive multi-recipient lists from unique per-recipient statuses so aliased retries and first-recipient lines no longer create duplicate or missing entries; capture Exim routing-defer recipients for current per-recipient statuses~~
- ~~BUG: render each per-recipient detailed status with the same numbered recipient, status-code and status-message layout as single-status messages~~
- ~~BUG: in narrow view make clickable metadata values content-sized so table rows and the mail modal stay accessible, and replace broken native touch select pickers with an in-page dropdown menu~~
- ~~NEW: move the "Show logs for" period control into the date filter column and the "Save filters" switch into the filter apply column, preserving their immediate persistence and date-filter behavior and dark-mode inversion~~
- ~~NEW: apply text filter changes immediately when switching AND/OR mode or removing a filter~~
- ~~BUG: key text filter rows by identity so removing one filter no longer hides or removes the filters below it~~
- ~~NEW: clicking email metadata values updates the main search when the main search is empty, its search_by is empty or matches, otherwise reuses or creates the matching additional text filter~~
- ~~BUG: fix resizable columns by rebuilding the table colgroup before initializing the resize plugin, resetting stale grips/timers, and reinitializing after table or modal page changes~~
- ~~NEW: add an enabled toggle to every extra text filter; disabled filters remain visible but are skipped in queries and cannot be edited except through the toggle, toggling applies the query immediately, the enabled state is kept in shared links, and the toggle has no visible label to save row space~~
- ~~NEW: show per-recipient detailed status as a numbered scrollable list in the mail modal for multiple-recipient messages, with a clickable status code for each recipient~~
- ~~NEW: show a dedicated hidden-columns tooltip when columns are hidden only by EXCLUDE_GUI_COLUMNS, pointing to the tips/.env variable~~
- ~~BUG: stop recipient aliases from leaking to later recipients in multi-recipient queues; each alias popup stays with its own recipient~~
- ~~NEW: make mail metadata modal values clickable filter links matching the emails table actions, with a pointer cursor, clickable alias popups and left-aligned modal popups; underline only the link text~~
- ~~NEW: keep mail modal next/previous and first/last navigation moving across table pages, opening the corresponding first/last message~~
- ~~NEW: default new text filters and unspecified filter modes to AND matching~~
- ~~NEW: animate adding/removing text filter rows with the same fade-down transition as the stats charts~~
- ~~BUG: use play for paused autorefresh and pause for active autorefresh; hide the next-parse countdown and stop parse-status polling while autorefresh is paused~~
- ~~BUG: keep filter dropdowns usable and the remove-filter button within the viewport in narrow GUI layouts~~
- ~~BUG: include the first text filter in AND/OR combinations; localize AND/OR labels~~
- ~~NEW: cap text filters at 5 total, give each row its own `=`/`!=` toggle, and match the first filter layout~~
- ~~NEW: multiple simultaneous text filters with AND/OR matching, Roundcube Sieve-style~~
- ~~BUG: close sender/recipient chart context menus on page scroll, outside click and Escape~~
- ~~NEW: show `EXCLUDE_GUI_COLUMNS` in tips; skip the pulsing header indicator for env-forced hidden columns~~
- ~~NEW: `EXCLUDE_GUI_COLUMNS` env to permanently hide selected GUI email columns (status/timestamp protected)~~
- ~~BUG: defer queue inserts without a final status so multiple-recipient processing sees complete queue data~~
- ~~BUG: unify text and date filter clear buttons (hover animation and color)~~
- ~~BUG: do not block GUI animations for automatic parsing while refresh pause is enabled; still block on manual Parse now~~
- ~~BUG: confirm before removing the custom brand logo~~
- ~~BUG: mobile sticky-header toggle uses the current header height, respecting hidden/shown columns~~
- ~~BUG: force favicon refresh after brand logo upload/removal~~
- ~~NEW: custom brand logo via `BRAND_LOGO_PATH` and GUI upload/remove, with dynamic favicon and CSS-normalized sizing~~
- ~~NEW: update the application logo and favicon to the v2 white transparent logo~~
- ~~NEW: reorganize the user settings modal into a cleaner two-column layout~~
- ~~NEW: remove `privex-helpers`/`privex-loghelper` dependencies and use local utility/logging implementations~~
- ~~BUG: filtered status pie counts statuses across all pages without pagination or MAX_LIMIT influence~~
- ~~BUG: force refresh statistic charts after parser completion when autorefresh is not paused~~
- ~~BUG: load the GitHub stars button when the donate dialog opens automatically~~
- ~~BUG: apply the UI blur setting when the donate dialog opens automatically~~
- ~~NEW: export prompts for the current page or all filtered rows; Excel header styling and column widths follow the GUI (style-capable XLSX bundle)~~
- ~~BUG: localize status values in the Excel export~~
- ~~NEW: preserve colored status rows in Excel exports when colored rows are enabled~~
- ~~BUG: format the parser loop start message like the Python backend logs~~
- ~~NEW: countdown to the next parser start on the "Parse now" action; replaced the obsolete `#navi` refresh button with an autorefresh pause/resume toggle~~
- ~~NEW: replace the GUI auto-refresh with backend parse status polling; the table is force-refreshed when parsing finishes and GUI actions are blocked while parsing~~
- ~~BUG: re-show the emails table when results arrive after a "nothing found" state; refresh silently when rows are already visible~~
- ~~NEW: parser loop runs inside the container every `PARSE_INTERVAL` minutes (default 1, 0 disables) instead of external cron; added a "Parse now" GUI action (disabled while parsing) and show the interval in tips~~
- ~~BUG: wait for RethinkDB primary availability before parsing and use a single upsert to avoid startup save errors~~
- ~~BUG: use the host timezone inside the containers so backend log timestamps match the host clock~~
- ~~NEW: "Remember me" login option keeps the session until logout~~
- ~~NEW: hide/show email table columns from a header right-click menu; the whole table header pulses when columns are hidden, and column resizing/Excel export respect visible columns~~
- ~~NEW: status is always visible while queue_id can be hidden from the column menu~~
- ~~NEW: Client and Relay columns in the email table, search-by dropdown, sorting and Excel export ([#30](https://github.com/drlight17/mta-log-parser/issues/30))~~
- ~~BUG: parse postfix `NOQUEUE: reject` log lines ([#29](https://github.com/drlight17/mta-log-parser/issues/29))~~
- ~~NEW: allow overriding built-in parser regular expressions from `.env` via `PARSER_*_REGEX` ([#25](https://github.com/drlight17/mta-log-parser/issues/25), [#28](https://github.com/drlight17/mta-log-parser/issues/28))~~
- ~~BUG: accept a missing space after `Subject:` when parsing postfix subjects ([#25](https://github.com/drlight17/mta-log-parser/issues/25))~~
- ~~BUG: robust postfix subject extraction and RFC 2047 decoding with rspamd-style same-charset word gluing, folded separators and truncated words ([#25](https://github.com/drlight17/mta-log-parser/issues/25), [#28](https://github.com/drlight17/mta-log-parser/issues/28))~~
- ~~SECURITY: upgrade Werkzeug to 3.1.9 to fix `safe_join()` Windows device name handling (dependabot #10)~~
- ~~SECURITY: hash web UI passwords and migrate legacy plaintext values on login~~
- ~~SECURITY: restrict user management, harden LDAP auth and session cookies, enforce a strong `SECRET_KEY`~~
- ~~BUG: parser/import, retry, lockfile, pagination and status handling fixes~~
- ~~cleanup: remove dead code, debug output and unused imports~~

Ver. 1.8.5
- ~~BUG: dependabot security alert fix~~
- ~~BUG: install Python packages system-wide instead of virtualenv ([pr#26](https://github.com/drlight17/mta-log-parser/pull/26))~~
- ~~BUG: wrong vertical popup alias offset in case after email details modal, do forced body height: max-content in css~~
- ~~GUI: add ability to hide navi or to make in without label to fit in mobile narrow width window~~
- ~~BUG: on multiple recipient click number goes to filter~~
- ~~BUG: tips permanently hidden remove summary details tags~~
- ~~NEW: donate icon in footer~~

Ver. 1.8.4
- ~~GUI: add ability to config gui max log show interval (now it is 3 days) by .env variable~~
- ~~BUG: gui add non-breaking space ( ) instead of space in multiple recipients row between number and recipient~~
- ~~BUG: add flex-wrap: nowrap; to .multiple_with_aliases .multiple_mailtos to create proper vertical column of recipients in #mail_to_details~~
- ~~BUG: mobile narrow gui users edit page fix~~
- ~~BUG: add error handler for overlimit query (if query output is overlimit RETHINK_ARR_LIMIT env var)~~
- ~~GUI: add ability to turn off gui parser operating block (by .env variable)~~
- ~~GUI: remove > [...] in tips modal~~
- ~~dependabot security fix (python 3.9, quart 0.20.0, werkzeug 3.0.6)~~
- ~~BUG: in user edit menu changing gui settings cause infinite loading circle~~
- ~~BUG: add ability to set length of date string in log file to extract timestamp (by .env variable)~~

VER. 1.8.3
- ~~BUG: multipe recipients view in mobile narrow gui~~
- ~~BUG: block also autorefresh in case of GUI blocking while parsing~~
- ~~BUG: parser wrong recognize as multiple mail_to the following exim example~~
- ~~BUG: parser exim no relay and client ip addresses examples~~
- ~~BUG: parsing exim(only alias as rcpt in example)/postfix(only rcpt as rcpt in example) , with multiple rcpt it works as expected - maybe some algorithm issue~~
- ~~mobile GUI: make swipe less sensitive~~
- ~~mobile GUI BUG: dont swipe in log_lines details area~~
- ~~mobile GUI BUG: title of hidden helper z-index blocks navigation and dont fit narrow width devices~~
- ~~mobile GUI: stats titles dont fit (visually blocks by refresh button)~~
- ~~add desciption for "Save filters" option with info about full unblocking dates range  if turned on~~
- ~~BUG: "Index `timestamp` was not found on table `maildata.sent_mail` in..." error handle if not index found~~
- ~~BUG: [issue 14](https://github.com/drlight17/mta-log-parser/issues/14)~~

VER. 1.8.2
- ~~some GUI styling fixes~~
- ~~don't update rows in table while parsing is running (cause multiple recipients with wrong status) - block page update while parsing is running by env variable~~
- ~~BUG: mailto splitting process issue~~

VER. 1.8.1
- ~~BUG: exim multiple mail_to parsing fix~~
- ~~add number of days to overall stats title (from housekeeping var)~~
- ~~BUG: version check comparision fix~~
- ~~copyright year add~~
- ~~add static versioning~~
- ~~BUG: email details modal -> subject - sometimes colored as status~~

VER. 1.8
- ~~[SECURITY: werkzeug debugger vulnerable](https://github.com/drlight17/mta-log-parser/security/dependabot/3)~~  
- ~~parse exim mail_to in milter reject case (rspamd for example), add prepare info to README~~
- ~~aliases parsing for exim in multiple recipients emails~~
- ~~BUG: stats for log_lines filter apply fix~~
- ~~parse relay and client port in exim~~
- ~~[BUG: postfix rejected lines with NOQUEUE become one db record with multiple status](https://github.com/drlight17/mta-log-parser/issues/13)~~
- ~~BUG: exim parser for log_selector= +all~~
- ~~replace CDN js libraries to local~~
- ~~styling of long subject column~~
- ~~auto scroll to the top on email details modal when swipe left/right~~

VER. 1.7.1
- ~~BUG: Unhandled error during execution of scheduler flush. This is likely a Vue internals bug~~
- ~~BUG: exit button overflow in mobile view~~
- ~~multiple mailto added index number~~
- ~~BUG: not all recipients appear in mail_to column if big newsletter (exim example qid 1rnZID-00DxLS-G1) --- main.py:257 ??~~
- ~~improve GUI for many recipients - scroll with max-height~~
- ~~remove TLS from non TLS text~~

VER. 1.7
- ~~click arrows for modal view to get first and last message correspondly~~
- ~~BUG: loading on top sometimes~~
- ~~home and end key bindings for modal view to get first and last message respectively~~
- ~~sort icon to the same shevrons as main menu gui show/hide buttons~~
- ~~BUG: vertical scroll of modals by arrow keys~~
- ~~TLS + status in the email details~~
- ~~bigger bars and fonts for top charts~~
- ~~main menu buttons border~~
- ~~turn off blur by default for mobile devices (use is_mobile var)~~
- ~~move settings and tips to modal menus~~
- ~~change "Hide" to cross (times icon), cross (times icon) to eye icon, add Hide title, change clear exclude slash eye icon to trash alternate icon (or group two icons like [this](https://fomantic-ui.com/elements/icon.html#icons))~~
- ~~multiple mail_to save as array~~
- ~~remake multiple filtered stats~~
- ~~remake multiple filtered emails and details view (TEST in different MTA!!!)~~
- ~~remake addFilterLink for multiple (TEST in different MTA!!!)~~
- ~~BUG: unknown with all recipients in exchange top 10 recipients stats~~
- ~~BUG: trim comma in exchange recipients~~
- ~~BUG: swipes pass 6 email instead of 1~~
- ~~BUG: context menu is on the left (Macbook)~~
- ~~BUG: multiple with no aliases link on the parent TD~~
- ~~optimize and fix mail_to querie with and without not(!)~~
- ~~show stats context menu with no data~~
- ~~BUG: use stats context menu in mobile view~~
- ~~make stats bars more thick in mobile view~~
- ~~add tips about stats context menu (long press and right click)~~
- ~~BUG: vertical scroll mobile view jump to top (modal details)~~
- ~~BUG: change multiple li to span to fix overflow and hover effects~~
- ~~add postfix orig_to (alias) to multiple mail_to li list (in brackets after to)~~
- ~~BUG: email list and detail alias appearance (details look awful)~~
- ~~BUG: fix stats top mail_to_alias appearance~~
- ~~stats context menu max height with scroll for many hiddens + place context menu to the left from cursor~~
- ~~mobile multiple view aliases in one row (hover effect must be fixed)~~
- ~~BUG: emails list multiple overflow view~~
- ~~BUG: prevent vertical scrolling when swiping left and right (modal details)~~
- ~~BUG: prevent swipe when swiping log_lines in (modal details)~~
- ~~BUG: fix postfix mail_to multiple regex (with orig_to)~~
- ~~hidden addresses stats indicator~~
- ~~show slow log_lines queries attention after choosing this filter (notie)~~
- ~~BUG: emails list width is wider then other gui blocks with editable column width turned on~~  
- ~~BUG: fix stat cached over hover details~~

VER. 1.6
- ~~use more then one CPU core when parsing (moment timestamp convert of related logs is variable)~~
- ~~add ability to exclude some addresses from the TOP charts (frontend gui cookies + backend permanent using settings)~~
- ~~add stats cached text background for better readability~~
- ~~show all currently excluded in gui (backend in tips, frontend in gui)~~
- ~~BUG: currently excluded unknown list fix~~
- ~~BUG: fix currently excluded context menu (right click) doesn't appear in mobile view~~
- ~~clear all currently excluded from cookies button~~
- ~~BUG: exclude unknown~~
- ~~add not (!) to text filters~~
- ~~BUG: fix not(!) appearance in mobile mode~~
- ~~BUGs with all stats after not(!) were added~~
- ~~process sharelink, save and restore not (!) parameter value and from link~~
- ~~BUG: stats_app is not defined~~
- ~~fix "invalid data" in cached stats after cookie clear (replace with error text or copy last date to browser localstorage to use it in this case)~~
- ~~[security fix](https://github.com/drlight17/mta-log-parser/security/dependabot/1)~~
- ~~closed graphs and settings/tips by default~~

VER. 1.5.5
- ~~BUG: auto turn on "save filters" on every link come even without paramaters~~
- ~~BUG: not active pages buttons~~
- ~~localize statuses in table~~
- ~~localize statuses in stats~~
- ~~BUG: invalid date in watermarks in some conditions (clear_cookies wrong usage, try drop new logs to docker)~~
- ~~optimize cleanup rethinkdb query with between~~

VER. 1.5.4
- ~~save incoming URL if not authorized to get to this URL after authorization~~
- ~~widths of footer and main wrapper are now 100%~~
- ~~fix of filter buttons in responsive mode~~
- ~~LDAP version override function (for errors like "Operation unavailable without authentication")~~

VER. 1.5.3
- ~~share link~~  
- ~~fix order by share_link (call get_URL_params in proper place)~~
- ~~dont fetch all statuses in filtered_pie if status is in the filter + get all statuses from emails response to form filtered_pie~~
- ~~fix api error loading hide~~
- ~~fix invalid date in lt~~

VER. 1.5.2
- ~~remove arrow key binding after modal close~~
- ~~filter on stats click~~
- ~~auto refresh must change timestamp_lt~~
- ~~fix maximum call stack size exceeded when draw_donut is called~~

VER. 1.5.1
- ~~exim mail_from parser improvement~~
- ~~quart + werkzeug versions pip fix~~
- ~~filter notie message doubling fix~~

VER. 1.5
- ~~BUG: exim regexp for qid sometimes no mail_from match!~~
- ~~use between instead of filter in emails api~~
- ~~add buttons to manually refresh stats~~
- ~~add timestamps of stats cookies to charts (watermark)~~
- ~~exported name with date~~
- ~~stats refresh animation~~
- ~~notie warning about not filled dates with stay (when filters set to true)~~
- ~~cache all charts until filters change (compare localStorage filters values with current vue vars values)~~
- ~~apply current date filter to top_senders and top_recipients (between hack)~~
- ~~force clear cookie before show filtered stats~~
- ~~deal with stats visibility and run draw charts~~
- ~~fix of fetch errors in main_app.js~~
- ~~reconnection to rethinkdb if disconnected in case of multiple refreshes with heavy queries~~

VER. 1.4
- ~~summaries and graphs for period and overall:~~
- ~~rethinkdb query for overall_pie (statuses %)~~
- ~~rethinkdb query for filtered_pie (statuses %)~~
- ~~rethinkdb query for filtered_throughoutput (top senders, top recipients)~~
- ~~fix of refresh positioning of view (because of hidable GUI blocks)~~
- ~~fix of wrong titles for multiple recipients filter links~~
- ~~no data for bar charts~~
- ~~force local storage, session and cookies clear after upgrade~~
- ~~search button for text filter instead of watcher~~
- ~~export to xlsx file (table) (?)~~
- ~~ldap auth~~
- ~~add selfsigned ca cert append in Dockerfile for TLS connections i.e. LDAPS~~
- ~~BUG: dont run emails query on the auth page~~

VER. 1.3.1 
- ~~add new universal datetime extractor (datefinder) for parser~~

VER. 1.3 
- ~~mobile swipes in message details~~
- ~~small css modal arrows fix~~
- ~~BUG: swipes stays after modal closed~~
- ~~multi-user access: create/edit/delete accounts gui, first-time access registration gui~~
- ~~BUG: no notie notification if created from auth menu~~
- ~~use another page edit and delete form instead of modal - troubles with multiple forms and submits~~
- ~~BUG: almost empty this.settings on auth page => no dark theme, modal prefs and so on~~
- ~~force logout if current logged in user account were deleted~~

VER. 1.2.1
- ~~improve modal arrows height sticky~~

VER. 1.2
- ~~multiple recipients localization ~~
- ~~modal arrows to open next and previous message details~~
- ~~bind arrow keys for modal left and right arrows~~
- ~~initial MS Exchange server csv log file support~~
- ~~BUG: cloning of #update_available while refreshed~~   
- ~~BUG: no #update_available if nothing found (with refresh)~~

VER. 1.1.7.5 
- ~~log_lines timestamp format must match current GUI timestamp format~~ 
- ~~update available message in footer~~
- ~~rethinkdb array_limit set in .env~~

- VER. 1.1.7.4
- ~~BUG: error while search mail_to in last version with exim~~ 
- ~~open/hide button for tips and user settings~~
- ~~refresh rotation animation only in the moment of refresh~~

VER. 1.1.7.3
- ~~BUG: postfix queue ID length may not be equal to 10 symbols~~
- ~~BUG: exim wrong parsing mail_to for some bounces ~~
- ~~add DLR developed logo in footer~~

VER. 1.1.7.2
- ~~BUG: log_lines filter outputs the same id emails (only exim?)~~
- ~~BUG: dark mode filling text search with black font color instead of white~~
- ~~add TLS encrypted connection icon to message status (maybe TLS info on icon hover?)~~

VER. 1.1.7.1
- ~~fix #filter-email coloring in all modes and with resetfilters button~~
- ~~loading circle after full page reload in dark mode~~
- ~~wrong row coloring if there are status keywords in table tds~~
- ~~fix link line color in dark mode~~ 

VER. 1.1.7
- ~~"before refresh" timer in GUI~~
- ~~dont show loading circle when autorefresh~~ 
- ~~force add domain from URL to the titles, if nothing else is filled in .env file~~
- ~~docker update procedure description in README~~

VER. 1.1.6.1
- ~~default_period GUI minutes after 60 to hours and after 1440 to days~~
- ~~some gui and tips polish~~
- ~~dirty waits (like in setDark() for 1000 ms) replace with waitForElm or remove waits~~
- ~~build docker image and place it to docker hub~~

VER. 1.1.5
- ~~dark theme mode (use inverted class for ui elements)~~
- ~~optimize table colored_rows for dark mode~~
- ~~default dark mode from the browser~~  
- ~~api error darkmode~~
- ~~save dark mode at login screen~~
- ~~dark css for hide table header button in mobile view~~
- ~~toggleLoading show on locale change~~
- ~~optimization of log_lines and mail_to query filters so threr is no need for the forced 24 hours time period~~

VER. 1.1.4
- ~~gui autorefresh 0 value as "no autorefresh"~~
- ~~to fix log_lines filter 1 min timeout (504 error) by forced apply time period (in frontend)~~
- ~~to fix mail_to filter in postfix~~
- ~~padding to the cells in table resizable mode~~

VER. 1.1.3
- ~~tail realtime parsing mode + gui autorefresh (with config seconds)~~
- ~~fix refresh undefined time on login page~~
- ~~add mail_domain variable to env for the site title (or fetch from the current URL)~~
- ~~replace input type numbers to range to prevent wrong values~~
- ~~no table found exception process~~
- ~~check that nothing found function added~~
- ~~update log file in docker if rotated~~
- ~~css hover cell link effect~~
- ~~nginx rewrite static remove~~

VER. 1.1.2
- ~~exclude-marquee remove~~   
- ~~fix broken colResizable~~   
- ~~save filters turn off must apply current last minutes!~~   
- ~~loading circle during api call and request waiting~~  
- ~~fix focus to password input on login load~~   
- ~~fix of emails page if localStorage is empty (force reload page on error like "Cannot read properties of undefined (reading 'log_out')")~~
- ~~fix wrong text search filter if reload button is clicked~~  
- ~~fix of notie z-index in firefox (under loading modal)~~ 
- ~~fix not parsed statuses (unknown status?) for postfix~~
- ~~on row click instead of show button~~
- ~~make new refresh button~~
- ~~fix settings show when reload with no locale loaded~~

VER. 1.1.0
- ~~parser cuts the 1st symbol in queue ID (E6E6462414 instead of EE6E6462414 for example)~~
- ~~add message subject to the parser and GUI~~
- ~~add message size to the parser and GUI~~
- ~~log rotation configuration~~
- ~~calendar js date picker for Older than and Newer than~~
- ~~add sticky-headers~~
- ~~add more statuses to parser and GUI (reject, milter-reject)~~
- ~~add last page, first page buttons to GUI~~
- ~~add sort columns~~
- ~~make docker container~~
- ~~add saving of current filter for page reload (use local storage as user settings)~~
- ~~add up button~~
- ~~button to turn on/off blur modal effect~~
- ~~create logo and favicon~~
- ~~sort css~~
- ~~add icons for statuses~~
- ~~add status styling gui tumbler~~
- ~~remove marquee in mobile mode~~
- ~~loading modal instead of div above table~~
- ~~add other popular MTA support (parser.py + settings.py + .env)~~
- ~~EXIM: multiple recipients + multiple statuses + multiple relays parsing, processing and output~~
- ~~add log lines search filter (for multiple recipients)~~
- ~~SENDMAIL:~~
- ~~add * to search filters on backend~~
- ~~fix pagination calculation~~
- ~~refactor sticky related stuff~~
- ~~fix parse of relay and client if without ip address "\[x.x.x.x\]"~~
- ~~add gui table columns resize switcher~~
- ~~port from vue2 to vue3, fix next bugs~~
- ~~pager doesn't work~~
- ~~reset button doesn't work~~
- ~~no logo shown~~
- ~~add locale support: + env var for datetime format (to sync datepicker format with webui.py)~~
- ~~addFilterLink() locale support~~
- ~~fetch supported locales based on /static/locales folder using python flask and send them to template~~
- ~~Current browser locale not supported message to notie (row 194)~~
- ~~fix modal close button position in wide width window~~
- ~~500 ms delay for loading circle~~
- ~~api_error locale handling~~
- ~~get from browser~~
- ~~calendar localization based on locale~~
- ~~fallback locale if browser locale is not in supported locales~~
- ~~replace "postfixparser" folder and code with "mlp"~~
- ~~rename to mta log parser~~
- ~~errors if js modules didn't load~~
- ~~no results message if no rows returned~~
- ~~fix broken colResizable~~
- ~~fix calendar not working~~
- ~~focus to password input on login page~~
- ~~login page~~
- ~~notie~~
- ~~backend login messages replace with notie~~
- ~~fix right click to reset column widths~~
- ~~save lang JSON into localStorage for cache (faster page reloads)~~
- ~~make placeholders or hide all page content while loading~~ ~~and default language fallback if no localization for element found~~
- ~~fix no messages on login page (errors, warns, info)~~
- ~~format datetime inputs with datetimeformat from .env~~
- ~~fix narrow columns widths (status, dates, IDs) to some percentages with resizable columns off~~
- ~~filter autofill on click at cells according to its type (timestamp fills date, queue id fills text queue id etc.)~~
- ~~sticky header gui switcher~~
- ~~cleanup from tablesorter~~

VER. 1.0.0
- ~~page goes to top when refresh without colResize~~
- ~~save sticky header state in localStorage~~
- ~~fix append icons to statuses on refresh button with tablesort off~~
- ~~sort by all found rows instead of current page only~~
- ~~permanent refresh in mobile mode when text inputs are in focus~~
- ~~add show/hide thead in mobile mode~~
- ~~add gui option show logs from last N minutes~~ \+ env default_value for this
- ~~styling table in modal (+ marquee)~~ 
- ~~forbid special symbols (?, / and so on) in text search input~~  
- ~~remaining window height if strong filter is applied (also this happen when maximum results per page is small) - recalc windows height on loadEmails()~~
- ~~fix page goes to top when loadEmails() is called~~ 
- ~~firefox dont support css resize on th and tables (maybe try https://mottie.github.io/tablesorter/docs/example-widget-resizable.html)~~    
- ~~fix loading goes to the top and wrong modal conversion after show details clicks and call any loadEmails()~~  
- ~~firefox overflow hidden css fix (it has no support for :has selector since 103)~~
- ~~reset date filters and all filters buttons~~
