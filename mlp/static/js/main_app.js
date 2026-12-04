// append path_prefix to the base_url if any is set
const path_prefix = document.currentScript.getAttribute('path_prefix');
const base_url = path_prefix + '/api/emails';
const base_url2 = path_prefix + '/api/auth';
const base_url3 = path_prefix + '/api/stats';
const base_url4 = path_prefix + '/api/process_check';
// get datetime_format from .env
var datetime_format = document.currentScript.getAttribute('datetime_format');
if (datetime_format == '') {
        datetime_format = 'YYYY-MM-DDTHH:mm:ss.sssZ';
}
// get mail_domain from .env
var mail_domain = document.currentScript.getAttribute('mail_domain');

// timezone used to interpret and display log timestamps (must match the backend)
var log_timezone = document.currentScript.getAttribute('log_timezone') || '';
var log_timezone_offset = parseInt(document.currentScript.getAttribute('log_timezone_offset'), 10);
if (isNaN(log_timezone_offset)) {
    log_timezone_offset = null;
}

// get gui_max_log_period from .env
var gui_max_log_period = document.currentScript.getAttribute('gui_max_log_period');
var forced_hidden_columns = [];
try {
    forced_hidden_columns = JSON.parse(document.currentScript.getAttribute('exclude_gui_columns') || '[]');
} catch (e) {
    forced_hidden_columns = [];
}
if (!Array.isArray(forced_hidden_columns)) {
    forced_hidden_columns = [];
}
forced_hidden_columns = forced_hidden_columns.filter((column) => column !== 'status' && column !== 'timestamp');

// get current mlp version
var parser_version = document.currentScript.getAttribute('parser_version');

// get current login
const login = document.currentScript.getAttribute('login');

// license state checked by the backend for every endpoint
var donate_licensed_initial = document.currentScript.getAttribute('donate_licensed') === 'true';

// get HOUSEKEEPING_DAYS from .env
var housekeeping_days = document.currentScript.getAttribute('housekeeping_days');
if (housekeeping_days == '') {
        housekeeping_days = 0;
}

// get locale langs
var lang_files = JSON.parse(document.currentScript.getAttribute('lang_files'));

//var notie_message_code = document.currentScript.getAttribute('notie_message_code');
var notie_message = document.currentScript.getAttribute('notie_message');

// get args if any
var sent_args = document.currentScript.getAttribute('args');

// Shared scratch variables used by notification helpers
var text = '';
var text_tls = '', text_no_tls = '', mail_obj;
var touchstartX = 0, touchstartY = 0, touchendX = 0, touchendY = 0;

const app = Vue.createApp({
    // to work with both quart and vue variables on the template pages
    delimiters: ['[[', ']]'],
    data() {
        return {
            localeData: [],
            fallbackLocaleData: [],
            locales: lang_files,
            loading: true,
            gui_max_log_period: gui_max_log_period,
            donation_receive: '2202 2021 5875 7462',
            donate_status_pending: false,
            donate_status_checked: false,
            donate_licensed: donate_licensed_initial,
            donate_show_timer: null,
            donate_show_retry_timer: null,
            update_version: '',
            update_script_available: false,
            update_script_present: false,
            update_docker_available: false,
            upgrade_running: false,
            upgrade_output: '',
            //hidden_settips: true,
            hidden_stats: true,
            error: null,
            emails: [],
            hidden_columns: [],
            column_order: [],
            forced_hidden_columns: forced_hidden_columns,
            dragged_column: null,
            column_hover_outside: false,
            column_drag_ended_at: 0,
            column_drag_bound: false,
            search: "",
            search_error: false,
            search_by: "id",
            text_filters: [],
            text_filter_key_seq: 0,
            status_filter: "NOFILTER",
            status_menu_open: false,
            date_filter__gt: "",
            date_filter__lt: "",
            page: 1,
            page_count: 1,
            page_reset: false,
            order: "timestamp",
            order_dir: "desc",
            count: 0,
            stats_refresh_pending: false,
            stats_refresh_previous_count: 0,
            page_switch_load: false,
            filter_page_reset: false,
            first_emails_load: true,
            emails_render_nonce: 0,
            pending_header_alignment: false,
            restoring_filters: true,
            msg: [],
            index: 0,
            msg_length: 0,
            modal_page_loading: false,
            force_logout_started: false,
            boot_hide_timer: null,
            boot_display_timer: null,
            settings: [],
            login: login,
            accounts: [],
            acc: [],
            edit_type: '',
            password: '',
            password2: '',
            show_password: false,
            show_password2: false,
            path_page: 0,
            loaded_settings: false,
            vertical_menu: false,
            filters_changed: false,
            isEqual: true,
            swiped: false,
            is_mobile: false,
            reduced_navi: false,
            processing: false,
            parse_status_timer: null,
            parse_status_running: false,
            parse_status_initialized: false,
            parse_manual_active: false,
            parse_done_marker: '',
            parse_countdown: '',
            autorefresh_paused: window.localStorage['autorefresh_paused'] === 'true'
        }
    },
    computed: {
        email_filter() {
            let d = {};

            if (this.search !== "") {
                d['search'] = this.search;
                d['search_by'] = this.search_by;
            }
            var text_filters = (this.text_filters || []).filter((rule) => rule.enabled !== false && rule.field && rule.value !== "");
            if (text_filters.length > 0) {
                d['text_filters'] = JSON.stringify(text_filters.map((rule) => ({
                    field: rule.field,
                    value: rule.value,
                    equal: rule.equal !== false,
                    mode: rule.mode === 'or' ? 'or' : 'and'
                })));
            }
            if (this.status_filter !== "NOFILTER") {
                d['status_codes'] = this.status_filter;
            }
            if (this.date_filter__gt !== "") {
                d['timestamp__gt'] = this.date_filter__gt;
            }
            if (this.date_filter__lt !== "") {
                d['timestamp__lt'] = this.date_filter__lt;
            }

            return d;
        },
        isDisabled() {
            return (
                 (this.search_by!== "id" || this.search.length > 0 || (this.text_filters || []).some((rule) => rule.enabled !== false && rule.value && rule.value.trim().length > 0) || this.status_filter !== "NOFILTER" || this.date_filter__gt.length > 0 || this.date_filter__lt.length > 0) && !this.search_error
                )
        },
        has_error() {
            return (
                (typeof this.error) !== 'undefined' &&
                this.error !== '' &&
                this.error !== null &&
                this.error !== false
            ) 
        },
        hidden_columns_text() {
            var locale = this.localeData.emails_list || {};
            var fallback = this.fallbackLocaleData.emails_list || {};
            var key = (this.forced_hidden_columns.length > 0 && this.hidden_columns.length === 0)
                ? 'hidden_columns_env_indicator'
                : 'hidden_columns_indicator';
            return locale[key] !== undefined ? locale[key] : fallback[key];
        }/*,
        email() {
            return this.modelValue
        }*/
    },
    watch: {
        // equal value watch
        isEqual: {
         handler(val){
           if (this.settings.filters) {
                    this.saveFilters();
                }
           this.mark_filters_changed();
         },
         deep: true
        },
        search(val) {

            // text input validation
            if (val.match(/[()\\/$?+\[\]]/)) {
                if (this.localeData.notie.one == undefined) {
                    text = this.fallbackLocaleData.notie.one
                } else {
                    text = this.localeData.notie.one
                }
                notie.alert({type: 'error', text: text+val+'»</b>'});
                $('#text_search').focus();
                $('#text_search').css('color','red');
                this.search_error = true;
            } else {
                if (this.settings.dark) {
                    $('#text_search').css('color', 'white');
                } else {
                    $('#text_search').css('color', 'initial');
                }
                if (this.settings.filters) {
                    this.saveFilters();
                    
                } else {
                    $('#default_period_div').show();
                }
                this.mark_filters_changed();
                this.search_error = false;

            }
        },
        search_by(val) {
            if (this.localeData.notie.twenty_six == undefined) {
                    text = this.fallbackLocaleData.notie.twenty_six
            } else {
                text = this.localeData.notie.twenty_six
            }
            if (val == 'log_lines' ) {
                notie.alert({type: 'warning', text: text, time: 6});
            }
            if (this.search !== "") {
                if (this.settings.filters) {
                    this.saveFilters();
                } else {
                    $('#default_period_div').show();
                }
                this.mark_filters_changed();
                this.reset_page();
            }
        },
        status_filter(val) {
            if (this.settings.filters) {
                this.saveFilters();
            }
            this.mark_filters_changed();
            this.reset_page();
            this.debounce_emails(true);
        },
        date_filter__gt(val) {
            // check if empty
            if (val == '' ) {
                this.check_date_lt();
            }
            this.saveFilters();
            this.mark_filters_changed();

            // do not debounce on datestart change
            //this.debounce_emails(true);
        },
        date_filter__lt(val) {
            if (this.settings.filters) {
                this.saveFilters();
            }
            this.mark_filters_changed();
            this.reset_page();
            this.debounce_emails(true);
        },
        page(val) {
            // The email page is the only one that paginates; the auth/login
            // pages only restore cur_page from storage and must not reload emails.
            if (this.path_page !== 2) return;
            //save current page
            this.saveCurPage();
            if (this.page_reset) return;
            if (this.filter_page_reset) {
                // Page reset caused by a filter change, not by pager navigation
                this.filter_page_reset = false;
            } else {
                this.page_switch_load = true;
            }
            this.debounce_emails(true);
        },
        text_filters: {
            handler(val) {
                if (this.settings.filters) {
                    this.saveFilters();
                }
                this.mark_filters_changed();
            },
            deep: true
        },
        localeData(val) {
            if (val && val.user_settings && this.settings && this.settings.default_period !== undefined) {
                this.settings.default_period_processed = this.ConvertSeconds(this.settings.default_period * 60, false);
            }
        },
        loaded_settings(newVal, oldVal) {
            if (oldVal === false && newVal === true) {
                this.debounce_emails();
            }
        }
    },
    methods: {
        mark_filters_changed() {
            if (!this.restoring_filters) {
                this.filters_changed = true;
            }
        },
        normalize_status_filter(value) {
            var valid = ['sent', 'bounced', 'deferred', 'reject', 'multiple', 'unknown'];
            var codes = Array.isArray(value) ? value : String(value || '').split(',');
            codes = codes.map(function (code) { return String(code).trim(); })
                .filter(function (code, index, all) {
                    return valid.indexOf(code) >= 0 && all.indexOf(code) === index;
                });
            return codes.length ? codes.join(',') : 'NOFILTER';
        },
        status_codes() {
            if (!this.status_filter || this.status_filter === 'NOFILTER') {
                return [];
            }
            return String(this.status_filter).split(',').filter(function (code) { return code; });
        },
        is_status_selected(code) {
            return this.status_codes().indexOf(code) >= 0;
        },
        toggle_status_filter(code) {
            var codes = this.status_codes();
            var index = codes.indexOf(code);
            if (index >= 0) {
                codes.splice(index, 1);
            } else {
                codes.push(code);
            }
            this.status_filter = codes.length ? codes.join(',') : 'NOFILTER';
        },
        mark_status_filter(code) {
            code = String(code || '').trim();
            if (!code) {
                return;
            }
            var codes = this.status_codes();
            if (codes.indexOf(code) < 0) {
                codes.push(code);
                this.status_filter = codes.join(',');
            }
            this.status_menu_open = false;
        },
        status_filter_label(code) {
            var key = 'status_filter_' + code;
            var label = this.localeData.filters && this.localeData.filters[key] !== undefined
                ? this.localeData.filters[key]
                : (this.fallbackLocaleData.filters || {})[key];
            return label !== undefined ? label : code;
        },
        status_filter_text() {
            var codes = this.status_codes();
            if (!codes.length) {
                return this.status_filter_label('NOFILTER');
            }
            var self = this;
            return codes.map(function (code) { return self.status_filter_label(code); }).join(', ');
        },
        status_color_style(code) {
            if (!this.settings.colored) {
                return {};
            }
            var status_colors = this.settings.status_color || {};
            var color = status_colors[code];
            if (!color) {
                return {};
            }
            var text_color = 'black';
            if (this.settings.dark) {
                color = code !== 'NOFILTER'
                    ? this.shadeColor(color, -40)
                    : (status_colors.NOFILTER_dark || color);
                text_color = 'white';
            }
            return {'background-color': color, 'color': text_color};
        },
        status_filter_control_style() {
            var codes = this.status_codes();
            var code = codes.length > 1 ? 'multiple' : (codes[0] || 'NOFILTER');
            return this.status_color_style(code);
        },
        debounce_emails: _.debounce(function(refresh) {
           this.loadEmails(refresh);
        }, 400),
        submitForm(action) {
            $(this.$refs.act_type).attr('value', action);
            if (action == 'delete') {
                window.app.validation(true);
            }

        },
        onResize() {

            if (window.matchMedia('(max-width: 767px)').matches) {
                this.is_mobile = true;
                // force blur turn off on mobile devices
                this.settings.blurring = false;
            } else {
                this.is_mobile = false;
            }

            if (window.matchMedia('(max-width: 574px)').matches) {
                this.reduced_navi = true;
            } else {
                this.reduced_navi = false;
            }

            var $table = $('#emails-list');
            if ($table.length && this.settings && this.settings.resizable) {
                if (this.is_mobile) {
                    // The narrow/mobile table is stacked, so column resizing distorts it
                    this.disableResizableTableColumns($table);
                } else if (!this.resizableTableReady($table)) {
                    this.callResizableTableColumns($table);
                }
            }

            var thead = $('#emails-list thead');
            if (thead.length) {
                if (this.is_mobile && this.settings.sticky) {
                    this.checkButtonArrow(thead);
                } else {
                    thead.find('.hide-sticky-header-button').remove();
                    thead.css('top', 0);
                    thead.removeData('header-collapsed');
                }
            }
        },
        check_button() {
            if (this.isDisabled) {
                this.debounce_emails(true);
            }
        },
        text_filter_value_present(index) {
            var rule = (this.text_filters || [])[index];
            return !!(rule && String(rule.value || '').trim() !== '');
        },
        text_filter_is_active(index) {
            var rule = (this.text_filters || [])[index];
            return !!(rule && rule.enabled !== false && String(rule.value || '').trim() !== '');
        },
        apply_text_filters_now(reload) {
            this.$nextTick(() => {
                if (this.settings.filters) {
                    this.saveFilters();
                }
                if (reload === false) {
                    // Removing/disabling an empty filter does not change the query
                    return;
                }
                this.filters_changed = true;
                this.reset_page();
                this.debounce_emails(true);
            });
        },
        text_filter_enabled_changed(index) {
            // Saves the new state first; changing enabled only matters if it has a value
            this.apply_text_filters_now(this.text_filter_value_present(index));
        },
        text_filter_mode_changed(index) {
            this.apply_text_filters_now(this.text_filter_is_active(index));
        },
        new_text_filter_key() {
            this.text_filter_key_seq = (this.text_filter_key_seq || 0) + 1;
            return 'text-filter-' + this.text_filter_key_seq;
        },
        apply_metadata_filter(field, value, close_modal) {
            value = (value === undefined || value === null) ? '' : String(value).trim();
            if (value === '') {
                return;
            }
            if (!this.search || !this.search_by || this.search_by === field) {
                this.search_by = field;
                this.search = value;
            } else {
                var filters = this.text_filters || [];
                var index = filters.findIndex(function (rule) {
                    return rule.field === field;
                });
                if (index >= 0) {
                    filters[index].value = value;
                    filters[index].enabled = true;
                } else if (filters.length < 4) {
                    filters.push({field: field, value: value, equal: true, mode: 'and', enabled: true, _key: this.new_text_filter_key()});
                    this.$nextTick(() => {
                        $('#filters-wrapper .text-filter-row').last().transition('fade down in');
                    });
                } else {
                    this.search_by = field;
                    this.search = value;
                }
            }
            if (close_modal && $('#mail-modal').modal('is active')) {
                $('#mail-modal').modal('hide');
            }
            this.reset_page();
            this.debounce_emails(true);
        },
        add_text_filter() {
            if (this.text_filters.length >= 4) {
                return;
            }
            this.text_filters.push({field: 'mail_from', value: '', equal: true, mode: 'and', enabled: true, _key: this.new_text_filter_key()});
            this.$nextTick(() => {
                $('#filters-wrapper .text-filter-row').last().transition('fade down in');
            });
        },
        remove_text_filter(index) {
            var self = this;
            var rule = this.text_filters[index];
            var was_active = this.text_filter_is_active(index);
            var finish = function () {
                var current = rule ? self.text_filters.findIndex(function (item) {
                    return item._key === rule._key;
                }) : index;
                if (current >= 0) {
                    self.text_filters.splice(current, 1);
                }
                if (was_active) {
                    self.filters_changed = true;
                }
                if (self.settings.filters) {
                    self.saveFilters();
                }
                self.apply_text_filters_now(was_active ? undefined : false);
            };
            var $row = rule ? $('#filters-wrapper .text-filter-row[data-text-filter-key="' + rule._key + '"]') : $();
            if (!$row.length) {
                finish();
                return;
            }
            $row.transition('fade down out', 500, finish);
        },
        search_field_label(field) {
            var locale = this.localeData.filters || {};
            var fallback = this.fallbackLocaleData.filters || {};
            var key = 'search_by_' + field;
            return locale[key] !== undefined ? locale[key] : fallback[key];
        },
        clearFilter(field) {
            if (field === 'date_filter__gt' && !this.settings.filters) {
                return;
            }
            this[field] = '';
            this.reset_page();
            this.debounce_emails(true);
        },
        check_date_lt () {
            if (this.path_page == 2) {
                if (window.app.settings.filters) {
                    if (window.app.date_filter__gt == '') {
                        if (this.localeData.notie.twenty_two == undefined) {
                            text = this.fallbackLocaleData.notie.twenty_two
                        } else {
                            text = this.localeData.notie.twenty_two
                        }
                        notie.alert({type: 'warning', text: text, time: 10});
                    }
                }
            }
        },
        // table to excel export
        ForceParse() {
            if (this.processing) {
                return;
            }
            var locale = this.localeData.notie || {};
            var fallback = this.fallbackLocaleData.notie || {};
            var started = locale.thirty_one !== undefined ? locale.thirty_one : fallback.thirty_one;
            var busy = locale.thirty_two !== undefined ? locale.thirty_two : fallback.thirty_two;
            var failed = locale.thirty_three !== undefined ? locale.thirty_three : fallback.thirty_three;

            this.parse_manual_active = true;
            this.start_parse_status();
            this.set_processing(true);
            setTimeout(() => {
                if (this.parse_manual_active) {
                    this.parse_manual_active = false;
                    this.set_processing(false);
                }
            }, 120000);
            fetch(`${path_prefix}/api/parse`, {method: 'POST', cache: 'no-store'})
                .then((response) => response.json().then((data) => ({status: response.status, data: data})))
                .then((res) => {
                    if (res.status === 409 || (res.data && res.data.error === 'busy')) {
                        notie.alert({type: 'warning', text: busy, time: 5});
                    } else if (!res.data || res.data.error) {
                        this.parse_manual_active = false;
                        this.set_processing(false);
                        notie.alert({type: 'error', text: failed, time: 5});
                    } else if (res.data.status === 'started') {
                        notie.alert({type: 'success', text: started, time: 3});
                    } else {
                        this.parse_manual_active = false;
                        this.set_processing(false);
                        notie.alert({type: 'success', text: started, time: 3});
                        this.refresh_emails_after_parse();
                    }
                })
                .catch(() => {
                    this.parse_manual_active = false;
                    this.set_processing(false);
                    notie.alert({type: 'error', text: failed, time: 5});
                });
        },
        toggle_autorefresh() {
            this.autorefresh_paused = !this.autorefresh_paused;
            window.localStorage['autorefresh_paused'] = this.autorefresh_paused;
            if (!this.autorefresh_paused) {
                this.start_parse_status();
                this.refresh_emails_after_parse();
            } else {
                this.parse_countdown = '';
                if (!this.parse_manual_active) {
                    this.stop_parse_status();
                    this.set_processing(false);
                }
            }
        },
        stop_parse_status() {
            if (this.parse_status_timer) {
                clearTimeout(this.parse_status_timer);
                this.parse_status_timer = null;
            }
            this.parse_status_initialized = false;
            this.parse_countdown = '';
        },
        autorefresh_title() {
            var locale = this.localeData.pager || {};
            var fallback = this.fallbackLocaleData.pager || {};
            var key = this.autorefresh_paused ? 'autorefresh_resume_title' : 'autorefresh_pause_title';
            return locale[key] !== undefined ? locale[key] : fallback[key];
        },
        refresh_stats_after_parse(chart_types) {
            if (typeof stats_app === 'undefined' || !stats_app || typeof stats_app.force_refresh !== 'function') {
                return;
            }
            chart_types = chart_types || ['overall_pie', 'filtered_pie', 'filtered_top_senders', 'filtered_top_recipients'];
            chart_types.forEach((chart_type) => {
                try {
                    stats_app.force_refresh(chart_type);
                } catch (err) {
                    console.error('Stats refresh failed:', err);
                }
            });
        },
        refresh_stats_after_parse_when_ready(chart_types, attempts) {
            attempts = attempts || 0;
            if (typeof stats_app === 'undefined' || !stats_app || typeof stats_app.force_refresh !== 'function') {
                if (attempts < 20) {
                    setTimeout(() => this.refresh_stats_after_parse_when_ready(chart_types, attempts + 1), 250);
                }
                return;
            }
            this.refresh_stats_after_parse(chart_types);
        },
        overall_stats_cache_expired() {
            var data = this.getCookie('overall_pie');
            var created = this.getCookie('overall_pie_created');
            if (!data || !created) {
                return true;
            }
            var created_ts = new Date(created).getTime();
            if (isNaN(created_ts)) {
                return true;
            }
            return (Date.now() - created_ts) >= 3600 * 1000;
        },
        charts_to_refresh_after_new_rows() {
            var chart_types = ['filtered_pie', 'filtered_top_senders', 'filtered_top_recipients'];
            // Overall stats are refreshed only once their hour-long cache is stale
            if (this.overall_stats_cache_expired()) {
                chart_types.unshift('overall_pie');
            }
            return chart_types;
        },
        apply_pending_stats_refresh() {
            if (!this.stats_refresh_pending) {
                return;
            }
            this.stats_refresh_pending = false;
            if (this.count - this.stats_refresh_previous_count > 8) {
                // Enough new rows: invalidate chart caches (overall only if its hour expired)
                this.refresh_stats_after_parse_when_ready(this.charts_to_refresh_after_new_rows());
            }
        },
        refresh_emails_after_parse() {
            if (!this.autorefresh_paused) {
                // All stats/charts stay cookie-cached until enough new rows arrive
                this.stats_refresh_pending = true;
                this.stats_refresh_previous_count = this.count || 0;
            }
            var $table = $('#emails-list');
            if ($table.length && $table.is(':visible') && $table.find('tbody tr').length > 0) {
                this.loadEmails(false, undefined, true);
            } else {
                this.loadEmails(true, undefined, true);
            }
        },
        should_block_processing() {
            return !this.autorefresh_paused || this.parse_manual_active === true;
        },
        set_processing(state) {
            if (state && !this.should_block_processing()) {
                state = false;
            }
            this.processing = state;
            if (state) {
                $('#emails-list td.filter_linked span').addClass('disabled');
            } else {
                $('#emails-list td.filter_linked span').removeClass('disabled');
            }
        },
        format_countdown(total) {
            total = Math.max(0, Math.floor(total));
            var h = Math.floor(total / 3600);
            var m = Math.floor((total % 3600) / 60);
            var s = total % 60;
            var pad = (n) => (n < 10 ? '0' : '') + n;
            return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
        },
        start_parse_status() {
            if (this.parse_status_timer) {
                return;
            }
            if (this.autorefresh_paused && !this.parse_manual_active) {
                return;
            }
            var poll = () => {
                fetch(`${path_prefix}/api/parse_status?_=${Date.now()}`, {cache: 'no-store'})
                    .then((response) => response.json())
                    .then((res) => {
                        if (this.autorefresh_paused && !this.parse_manual_active) {
                            this.stop_parse_status();
                            return;
                        }
                        if (!this.parse_status_initialized) {
                            this.parse_status_initialized = true;
                            this.parse_done_marker = res.marker || '';
                            this.parse_status_running = !!res.running;
                            if (res.running) {
                                this.set_processing(true);
                            }
                        } else {
                            var was_running = this.parse_status_running;
                            var was_manual = this.parse_manual_active;
                            this.parse_status_running = !!res.running;
                            var refresh = false;
                            if (res.running) {
                                this.set_processing(true);
                            } else {
                                if (was_running) {
                                    this.set_processing(false);
                                    refresh = true;
                                }
                                if (res.marker && res.marker !== this.parse_done_marker) {
                                    refresh = true;
                                }
                            }
                            if (res.marker) {
                                this.parse_done_marker = res.marker;
                            }
                            if (refresh) {
                                this.parse_manual_active = false;
                            }
                            if (refresh && (!this.autorefresh_paused || was_manual)) {
                                if ($('#mail-modal').modal('is active')) {
                                    $('#mail-modal').modal('hide all');
                                    setTimeout(() => {
                                        this.email_modal_appearance('fade');
                                    }, 1000);
                                }
                                this.refresh_emails_after_parse();
                            }
                        }
                        if (this.autorefresh_paused) {
                            this.parse_countdown = '';
                        } else if (res.running) {
                            this.parse_countdown = '';
                        } else if (res.next_parse_in !== undefined && res.next_parse_in !== null) {
                            this.parse_countdown = this.format_countdown(res.next_parse_in);
                        } else {
                            this.parse_countdown = '';
                        }
                        if (this.autorefresh_paused && !this.parse_manual_active) {
                            this.stop_parse_status();
                        } else {
                            this.parse_status_timer = setTimeout(poll, 1000);
                        }
                    })
                    .catch(() => {
                        if (this.autorefresh_paused && !this.parse_manual_active) {
                            this.stop_parse_status();
                            return;
                        }
                        this.parse_status_timer = setTimeout(poll, 5000);
                    });
            };
            poll();
        },
        ExportPrompt() {
            var locale = this.localeData.user_settings || {};
            var fallback = this.fallbackLocaleData.user_settings || {};
            var prompt = locale.export_prompt !== undefined ? locale.export_prompt : fallback.export_prompt;
            var current = locale.export_current_page !== undefined ? locale.export_current_page : fallback.export_current_page;
            var all = locale.export_all_pages !== undefined ? locale.export_all_pages : fallback.export_all_pages;
            var cancel = locale.export_cancel !== undefined ? locale.export_cancel : fallback.export_cancel;

            notie.select({
                text: prompt,
                cancelText: cancel,
                cancelCallback: function() {},
                choices: [
                    {type: 4, text: current, handler: () => this.ExportToExcel('xlsx', null, null, false)},
                    {type: 1, text: all, handler: () => this.ExportToExcel('xlsx', null, null, true)},
                ]
            });
        },
        export_columns() {
            var columns = [];
            $('#emails-list thead th').each(function() {
                columns.push({
                    id: $(this).attr('id'),
                    label: $(this).text().trim(),
                    width: Math.round($(this).get(0).getBoundingClientRect().width) || 100
                });
            });
            return columns;
        },
        css_color_to_hex(color) {
            if (!color || typeof color !== 'string') {
                return null;
            }
            color = color.trim();
            if (/^#[0-9a-f]{6}$/i.test(color)) {
                return color.substring(1).toUpperCase();
            }
            if (/^#[0-9a-f]{3}$/i.test(color)) {
                return (color[1] + color[1] + color[2] + color[2] + color[3] + color[3]).toUpperCase();
            }
            var match = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
            if (match) {
                var toHex = (value) => parseInt(value, 10).toString(16).padStart(2, '0');
                return (toHex(match[1]) + toHex(match[2]) + toHex(match[3])).toUpperCase();
            }
            return null;
        },
        export_row_color(code) {
            if (!this.settings.colored) {
                return null;
            }
            var color = this.css_color_to_hex((this.settings.status_color || {})[code]);
            if (!color) {
                return null;
            }
            if (this.settings.dark && code !== 'NOFILTER') {
                color = this.shadeColor('#' + color, -40).substring(1);
            }
            return color;
        },
        apply_export_row_colors(wb, emails, columns) {
            if (!this.settings.colored) {
                return;
            }
            var status_index = columns.findIndex((column) => column.id === 'status');
            if (status_index < 0) {
                return;
            }
            var ws = wb.Sheets[wb.SheetNames[0]];
            if (!ws) {
                return;
            }
            var text_rgb = this.settings.dark ? 'FFFFFF' : '000000';
            emails.forEach((m, row_index) => {
                var code = (m.status && m.status.code) ? m.status.code : 'unknown';
                var rgb = this.export_row_color(code);
                if (!rgb) {
                    return;
                }
                columns.forEach((column, col_index) => {
                    var address = XLSX.utils.encode_cell({r: row_index + 1, c: col_index});
                    if (!ws[address]) {
                        return;
                    }
                    ws[address].s = ws[address].s || {};
                    ws[address].s.fill = {patternType: 'solid', fgColor: {rgb: rgb}};
                    ws[address].s.font = ws[address].s.font || {};
                    ws[address].s.font.color = {rgb: text_rgb};
                });
            });
        },
        localized_status(code) {
            var locale = this.localeData.filters || {};
            var fallback = this.fallbackLocaleData.filters || {};
            var key = 'status_filter_' + code;
            if (locale[key] !== undefined) {
                return locale[key];
            }
            return fallback[key] !== undefined ? fallback[key] : code;
        },
        export_cell_value(column_id, m) {
            switch (column_id) {
                case 'timestamp':
                    return this.format_date(m.timestamp, datetime_format, false);
                case 'id':
                    return m.id;
                case 'status':
                    return this.localized_status((m.status && m.status.code) ? m.status.code : 'unknown');
                case 'mail_from':
                    return m.mail_from;
                case 'mail_to':
                    var mail_to = m.mail_to;
                    if (!_.isEmpty(m.mail_to_alias) && (mail_to.match(/\[[^\]]*]/g) == null)) {
                        mail_to = '[{"mail_to": "' + Object.keys(m.mail_to_alias) + '", "mail_to_alias": "' + Object.values(m.mail_to_alias) + '"}]';
                    }
                    return mail_to;
                case 'subject':
                    return m.subject;
                case 'size':
                    return m.size;
                case 'first_attempt':
                    return this.format_date(m.first_attempt, datetime_format, false);
                case 'last_attempt':
                    return this.format_date(m.last_attempt, datetime_format, false);
                case 'client':
                    return this.format_host(m.client && m.client.host, m.client && m.client.ip);
                case 'relay':
                    return this.format_host(m.relay && m.relay.host, m.relay && m.relay.ip, m.relay && m.relay.port);
                default:
                    return '';
            }
        },
        build_export_table(columns, emails) {
            var table = document.createElement('table');
            var thead = document.createElement('thead');
            var head_row = document.createElement('tr');
            columns.forEach(function(column) {
                var th = document.createElement('th');
                th.textContent = column.label;
                head_row.appendChild(th);
            });
            thead.appendChild(head_row);
            table.appendChild(thead);

            var tbody = document.createElement('tbody');
            emails.forEach((m) => {
                var row = document.createElement('tr');
                columns.forEach((column) => {
                    var td = document.createElement('td');
                    td.textContent = this.export_cell_value(column.id, m);
                    row.appendChild(td);
                });
                tbody.appendChild(row);
            });
            table.appendChild(tbody);
            return table;
        },
        style_export_sheet(wb, columns) {
            var ws = wb.Sheets[wb.SheetNames[0]];
            if (!ws) {
                return;
            }
            ws['!cols'] = columns.map((column) => ({wpx: column.width || 100}));
            if (ws['!ref']) {
                var range = XLSX.utils.decode_range(ws['!ref']);
                for (var c = range.s.c; c <= range.e.c; c++) {
                    var cell = ws[XLSX.utils.encode_cell({r: 0, c: c})];
                    if (cell) {
                        cell.s = {
                            font: {bold: true},
                            fill: {patternType: 'solid', fgColor: {rgb: 'D9D9D9'}},
                            alignment: {vertical: 'center'}
                        };
                    }
                }
            }
        },
        export_write(wb, type, fn, dl) {
            var cur_date = new Date(Date.now());
            cur_date = this.format_date(cur_date, datetime_format, true);
            return dl ?
                XLSX.write(wb, {bookType: type, bookSST: true, type: 'base64', cellStyles: true}) :
                XLSX.writeFile(wb, fn || ('exported-data_' + cur_date + '.' + (type || 'xlsx')), {cellStyles: true});
        },
        async fetch_all_emails() {
            var limit = 1000;
            var page = 1;
            var all = [];
            var total = null;
            while (true) {
                var url = this.get_emails_url(page, limit);
                var res = await fetch(url, {cache: 'no-store'}).then((response) => {
                    window.app.handleAuthResponse(response);
                    return response.json();
                });
                if (res.error || !res.result) {
                    throw new Error(res.error || 'Invalid export response');
                }
                var rows = res.result;
                all = all.concat(rows);
                total = res.count;
                if (rows.length === 0 || (total !== undefined && total !== null && all.length >= total) || page > 10000) {
                    break;
                }
                page += 1;
            }
            return all;
        },
        ExportToExcel(type, fn, dl, all_pages) {
            var columns = this.export_columns();
            if (!all_pages) {
                var source = document.getElementById('emails-list');
                var $clone = $(source).clone();
                $clone.find('td.status span').each(function() {
                    var code = $(this).text().trim();
                    $(this).text(window.app.localized_status(code));
                });
                var wb = XLSX.utils.table_to_book($clone[0], {sheet: 'sheet1'});
                this.style_export_sheet(wb, columns);
                this.apply_export_row_colors(wb, this.emails, columns);
                return this.export_write(wb, type, fn, dl);
            }
            this.fetch_all_emails().then((emails) => {
                var table = this.build_export_table(columns, emails);
                var wb = XLSX.utils.table_to_book(table, {sheet: 'sheet1'});
                this.style_export_sheet(wb, columns);
                this.apply_export_row_colors(wb, emails, columns);
                this.export_write(wb, type, fn, dl);
            }).catch((err) => {
                console.error(err);
                var locale = this.localeData.user_settings || {};
                var fallback = this.fallbackLocaleData.user_settings || {};
                var text = locale.export_error !== undefined ? locale.export_error : fallback.export_error;
                notie.alert({type: 'error', text: text, time: 6});
            });
        },
        arrowKeyUnBind() {
            document.onkeydown = null;
        },
        // bind arrow keys for modal arrow buttons
        arrowKeyBind(modal) {
            document.onkeydown = function(e) {
                switch(e.which) {
                    case 33: //page up
                    break;

                    case 34: //page down
                    break;

                    case 38: // up
                    $(modal).find('.scrolling.content')[0].scrollBy({top: -200, behavior: "smooth"});
                    break;

                    case 40: // down
                    $(modal).find('.scrolling.content')[0].scrollBy({top: 200, behavior: "smooth"})
                    break;

                    case 37: case 36:// left and home
                    if (window.app.index <= 0 && window.app.page <= 1) {
                        $('.prev_email').blur();
                    } else {
                        $('.prev_email').focus();
                    }
                    break;

                    case 39: case 35:// right and end
                    if (window.app.index >= window.app.msg_length-1 && window.app.page >= window.app.page_count) {
                        $('.next_email').blur();
                    } else {
                        $('.next_email').focus();
                    }
                    break;
                    default: return; // exit this handler for other keys
                }
                e.preventDefault(); // prevent the default action (scroll / move caret)

            };
        },
        // bind swipe moves for modal left and right actions
        swipeBind(modal) {
            if (!(this.swiped)) {
                modal.addEventListener('touchstart', e => {
                  touchstartX = e.changedTouches[0].screenX
                  touchstartY = e.changedTouches[0].screenY
                }/*,
                    {passive: false}*/
                )


                modal.addEventListener('touchend', e => {

                  touchendX = e.changedTouches[0].screenX
                  touchendY = e.changedTouches[0].screenY
                  window.app.checkDirection(e);
                },
                    {
                        /*passive: false,
                        once:true*/
                    }

                )
            }

            /*modal.addEventListener('touchmove', e => {
                e.preventDefault();
                e.stopPropagation();
            })*/
            //modal.addEventListener('touchmove', pageswiping.touchmove, {passive: false});

        },
        // detect swipe direction
        checkDirection(e) {
          //if (e.target.className !== "log_lines") {
            if ((Math.abs(touchstartY - touchendY) < 40) && (e.target.scrollWidth <= e.target.clientWidth)/* && (e.target.parentElement.className !== "log_lines")*/) {
                // check if element under cursor is scrollable
                if ($(e.target.parentElement).outerWidth() - $(e.target.parentElement).get(0).scrollWidth > -1 ) {
                    if (touchendX < touchstartX) {
                        if (window.app.index >= window.app.msg_length-1 && window.app.page >= window.app.page_count) {
                            $('.next_email').blur();
                        } else {
                            $('.next_email').focus();
                            $('#mail-modal i.angle.right.icon:not(.double)').focus().click();
                            this.swiped = true;
                        }
                    }
                    if (touchendX > touchstartX) {
                        if (window.app.index <= 0 && window.app.page <= 1) {
                            $('.prev_email').blur();
                        } else {
                            $('.prev_email').focus();
                            $('#mail-modal i.angle.left.icon:not(.double)').focus().click();
                            this.swiped = true;
                        }
                    }
                }
            } else {
                return 0;
            }

          //}
        },
        set_boot_loader_text () {
            var text = this.localeData.loading !== undefined
                ? this.localeData.loading
                : this.fallbackLocaleData.loading;
            $('#boot-loader-text').html(text || '');
        },
        async loadLocaleMessages () {
            const app = this;
            const reloadOnce = function () {
                try {
                    if (window.sessionStorage.getItem('mlp_locale_reload')) {
                        return false;
                    }
                    window.sessionStorage.setItem('mlp_locale_reload', '1');
                } catch (e) {
                    return false;
                }
                return true;
            };

            let fallback = null;
            if ('fallbackLocaleData' in window.localStorage) {
                try {
                    fallback = JSON.parse(window.localStorage['fallbackLocaleData']);
                } catch (e) {
                    window.localStorage.removeItem('fallbackLocaleData');
                }
            }
            if (fallback && Object.keys(fallback).length > 0) {
                this.fallbackLocaleData = fallback;
            } else {
                await $.getJSON(path_prefix + "/static/locales/en.json")
                    .done(function(json_data_fallback) {
                        window.localStorage.setItem("fallbackLocaleData", JSON.stringify(json_data_fallback));
                        app.fallbackLocaleData = json_data_fallback;
                    })
                    .fail(function() {
                        text = "Error! No locales were loaded (maybe locales directory is empty)! Check console log for details and fix all errors!";
                        notie.alert({type: 'error', text: text, stay: true});
                        $("#login").append('<button onClick="window.location.reload();" class="ui button primary refresh-button"><i class="sync icon"></i> Reload page</button>');
                        $(".logo").hide();
                        $('#user-settings').hide();
                        app.toggleLoading(false);
                    });
            }

            let locale = null;
            if ('localeData' in window.localStorage) {
                try {
                    locale = JSON.parse(window.localStorage['localeData']);
                } catch (e) {
                    window.localStorage.removeItem('localeData');
                }
            }
            if (locale && Object.keys(locale).length > 0) {
                this.localeData = locale;
            } else {
                await $.getJSON(path_prefix + "/static/locales/" + this.settings.locale + ".json")
                    .done(function(json_data) {
                        window.localStorage.setItem("localeData", JSON.stringify(json_data));
                        app.localeData = json_data;
                        $(".logo").hide();
                        $('#user-settings').hide();
                        if (reloadOnce()) {
                            location.reload();
                        }
                    })
                    .fail(function() {
                        window.localStorage.setItem("localeData", JSON.stringify(app.fallbackLocaleData));
                        window.localStorage.setItem("locale", "en");
                        window.localStorage.setItem("falled_back", true);
                        app.localeData = app.fallbackLocaleData;
                        $(".logo").hide();
                        $('#user-settings').hide();
                        if (reloadOnce()) {
                            location.reload();
                        }
                    });
            }
            this.set_boot_loader_text();
        },
        // for coloring
        shadeColor(color, percent) {

            var R = parseInt(color.substring(1,3),16);
            var G = parseInt(color.substring(3,5),16);
            var B = parseInt(color.substring(5,7),16);

            R = parseInt(R * (100 + percent) / 100);
            G = parseInt(G * (100 + percent) / 100);
            B = parseInt(B * (100 + percent) / 100);

            R = (R<255)?R:255;  
            G = (G<255)?G:255;  
            B = (B<255)?B:255;  

            R = Math.round(R)
            G = Math.round(G)
            B = Math.round(B)

            var RR = ((R.toString(16).length==1)?"0"+R.toString(16):R.toString(16));
            var GG = ((G.toString(16).length==1)?"0"+G.toString(16):G.toString(16));
            var BB = ((B.toString(16).length==1)?"0"+B.toString(16):B.toString(16));

            return "#"+RR+GG+BB;
        },
        //seconds to hours and days converter
        ConvertSeconds(totalSeconds,show_sec) {
            d = Math.floor(totalSeconds/60/1440); // 60*24
            h = Math.floor((totalSeconds/60-(d*1440))/60);
            totalSeconds %= 3600;
            m = Math.floor(totalSeconds / 60);
            s = totalSeconds % 60;

            output = '';

            if (d>0) {
                output += d + " " + this.localeData.user_settings.days;
            }

            if (h>0) {
                output += " " + h + " " + this.localeData.user_settings.hours;
            }

            if (m>0) {
                output += " " + m + " " + this.localeData.user_settings.minutes;
            }

            if (show_sec) {
                output += " " + s + " " + this.localeData.user_settings.seconds;
            }

            return output;
        },
        ToggleStickyHeader(thead) {
            var collapsed = thead.data('header-collapsed') !== true;
            thead.data('header-collapsed', collapsed);
            window.localStorage['sticky_header_visible'] = collapsed ? 'false' : 'true';
            if (collapsed) {
                // Slide the visible row up, then keep it hidden so only the
                // collapse button remains pinned at the viewport top.
                thead.stop(true, false).animate({top: this.collapsed_header_offset(thead)}, 250, () => {
                    thead.addClass('header-collapsed');
                    thead.css('top', this.collapsed_header_offset(thead));
                });
            } else {
                // Restore the row above the viewport, then slide it down.
                thead.removeClass('header-collapsed');
                thead.css('top', this.collapsed_header_offset(thead));
                thead.stop(true, false).animate({top: 0}, 250);
            }
            $('.hide-sticky-header-button i').toggleClass('down', collapsed).toggleClass('up', !collapsed);
        },
        showTips(a,index,type) {
            $('#tips-modal').modal({
                onHidden: function () {
                    //$('body').removeClass('scrolling');
                },
                    closable: true,
                    inverted: false,
                    blurring: this.settings.blurring
                }).modal('show');
        },
        load_donate_iframe() {
            var githubBtn = document.querySelector('#donate-modal iframe');
            if (githubBtn && !githubBtn.getAttribute('src') && githubBtn.dataset.src) {
                githubBtn.src = githubBtn.dataset.src;
            }
        },
        refresh_favicon() {
            var href = `${path_prefix}/brand_logo?v=${Date.now()}`;
            document.querySelectorAll('link[rel~="icon"]').forEach((link) => link.parentNode.removeChild(link));
            var icon = document.createElement('link');
            icon.rel = 'icon';
            icon.href = href;
            document.head.appendChild(icon);
        },
        brand_logo_env_title() {
            var locale = this.localeData.user_settings || {};
            var fallback = this.fallbackLocaleData.user_settings || {};
            return locale.brand_logo_env_locked !== undefined
                ? locale.brand_logo_env_locked
                : fallback.brand_logo_env_locked;
        },
        upload_brand_logo() {
            if (this.$refs.brandLogoInput) {
                this.$refs.brandLogoInput.click();
            }
        },
        on_brand_logo_selected(event) {
            var file = event.target.files && event.target.files[0];
            event.target.value = '';
            if (!file) {
                return;
            }
            var form = new FormData();
            form.append('logo', file);
            fetch(`${path_prefix}/api/brand_logo`, {method: 'POST', body: form, cache: 'no-store'})
                .then((response) => response.json().then((data) => ({status: response.status, data: data})))
                .then((res) => {
                    if (res.status === 200 && res.data && res.data.status === 'ok') {
                        this.refresh_favicon();
                        setTimeout(() => location.reload(), 300);
                    } else {
                        this.brand_logo_error();
                    }
                })
                .catch(() => this.brand_logo_error());
        },
        remove_brand_logo() {
            var locale = this.localeData.user_settings || {};
            var fallback = this.fallbackLocaleData.user_settings || {};
            var text = locale.brand_logo_remove_confirm !== undefined ? locale.brand_logo_remove_confirm : fallback.brand_logo_remove_confirm;
            var submit = locale.brand_logo_remove_confirm_button !== undefined ? locale.brand_logo_remove_confirm_button : fallback.brand_logo_remove_confirm_button;
            var cancel = locale.export_cancel !== undefined ? locale.export_cancel : fallback.export_cancel;
            notie.confirm({
                text: text,
                submitText: submit,
                cancelText: cancel,
                submitCallback: () => this.remove_brand_logo_confirmed(),
                cancelCallback: function() {}
            });
        },
        remove_brand_logo_confirmed() {
            fetch(`${path_prefix}/api/brand_logo`, {method: 'DELETE', cache: 'no-store'})
                .then((response) => response.json())
                .then((res) => {
                    if (res && res.status === 'ok') {
                        this.refresh_favicon();
                        setTimeout(() => location.reload(), 300);
                    } else {
                        this.brand_logo_error();
                    }
                })
                .catch(() => this.brand_logo_error());
        },
        brand_logo_error() {
            var locale = this.localeData.notie || {};
            var fallback = this.fallbackLocaleData.notie || {};
            var text = locale.brand_logo_error !== undefined ? locale.brand_logo_error : fallback.brand_logo_error;
            notie.alert({type: 'error', text: text, time: 6});
        },
        showDonate(a,index,type) {
            // Load the external GitHub button only when the dialog is actually opened
            this.load_donate_iframe();
            $('#donate-modal').modal({
                onHidden: function () {
                    //$('body').removeClass('scrolling');
                },
                    closable: true,
                    inverted: false,
                    blurring: this.settings.blurring
                }).modal('show');
            this.$nextTick(() => this.load_donate_iframe());
        },
        check_donate_status() {
            if (!login || this.donate_status_pending) {
                return;
            }
            this.donate_status_pending = true;
            fetch(`${path_prefix}/api/donate_status?_=${Date.now()}`, {cache: 'no-store'})
                .then((response) => response.json())
                .then((res) => {
                    this.donate_status_pending = false;
                    this.donate_status_checked = true;
                    this.donate_licensed = !!(res && res.licensed === true);
                    if (!this.donate_licensed) {
                        this.show_donate_if_due();
                    }
                })
                .catch(() => {
                    this.donate_status_pending = false;
                });
        },
        show_donate_if_due() {
            if (!login || this.donate_licensed) {
                return;
            }
            if ($('#donate-modal').modal('is active')) {
                return;
            }
            var week = 7 * 24 * 60 * 60 * 1000;
            var last = parseInt(window.localStorage['donate_modal_last_shown'] || '0', 10);
            if (isNaN(last)) {
                last = 0;
            }
            if (Date.now() - last < week) {
                return;
            }
            // Wait until the page and the donate modal content are rendered, then
            // give the loading modal time to finish hiding before opening it.
            var $donate = $('#donate');
            var $loading_modal = $('#loading-modal');
            if (!this.loaded_settings || this.loading
                || $loading_modal.hasClass('active') || $loading_modal.hasClass('visible')
                || !$donate.length || !$donate.children().length) {
                if (!this.donate_show_retry_timer) {
                    this.donate_show_retry_timer = setTimeout(() => {
                        this.donate_show_retry_timer = null;
                        this.show_donate_if_due();
                    }, 500);
                }
                return;
            }
            if (this.donate_show_timer) {
                return;
            }
            this.donate_show_timer = setTimeout(() => {
                this.donate_show_timer = null;
                window.localStorage['donate_modal_last_shown'] = Date.now();
                this.showDonate();
            }, 400);
        },
        maybe_show_donate(attempt) {
            attempt = attempt || 0;
            if (!login) {
                return;
            }
            if (!this.loaded_settings || !this.settings || this.settings.blurring === undefined || this.loading) {
                if (attempt < 20) {
                    setTimeout(() => this.maybe_show_donate(attempt + 1), 500);
                }
                return;
            }
            if (this.donate_licensed) {
                return;
            }
            if (!this.donate_status_checked) {
                this.check_donate_status();
                return;
            }
            this.show_donate_if_due();
        },
        showSettings(a,index,type) {
            $('#settings-modal').modal({
                onHidden: function () {
                    //$('body').removeClass('scrolling');
                },
                    closable: true,
                    inverted: false,
                    blurring: this.settings.blurring
                }).modal('show');
        },
        toggleHide(object) {
            $(object).transition({
                animation : "fade down",
                onHidden: function () {
                    if (object == '#charts-wrapper') {
                        window.localStorage.setItem("hidden_stats", true);
                        window.app.hidden_stats = true;
                        $(window.app.$refs.statsRef.stop_draws());

                    }
                },
                onVisible: function () {
                    if (object == '#charts-wrapper') {
                        window.localStorage.setItem("hidden_stats", false);
                        window.app.hidden_stats = false;
                        // force clear stats cookies before show filtered stats
                        window.app.clear_cookies('filtered_pie');
                        window.app.clear_cookies('filtered_pie_created');
                        window.app.clear_cookies('filtered_top_senders');
                        window.app.clear_cookies('filtered_top_senders_created');
                        window.app.clear_cookies('filtered_top_recipients');
                        window.app.clear_cookies('filtered_top_recipients_created');
                        $(window.app.$refs.statsRef.run_draws('overall_pie'));
                        $(window.app.$refs.statsRef.run_draws('filtered_pie'));
                        $(window.app.$refs.statsRef.run_draws('filtered_top_senders'));
                        $(window.app.$refs.statsRef.run_draws('filtered_top_recipients'));
                    }
                }
            });  
        },
        reset_page() {
            // Mark this page change as filter-driven rather than a user page switch
            this.filter_page_reset = true;
            this.page_switch_load = false;
            this.page_reset = true;
            this.page_count = 1;
            this.page = 1;
            this.page_reset = false;
            this.$nextTick(() => {
                this.filter_page_reset = false;
            });
        },
        format_date(text,format,tz) {
            var value = (text instanceof Date) ? text : new Date(text);
            if (log_timezone) {
                return this.format_date_in_timezone(value, format, log_timezone);
            }
            if (log_timezone_offset !== null) {
                return moment(value).utcOffset(log_timezone_offset).format(format);
            }
            if (tz) {
                var tzoffset = (new Date()).getTimezoneOffset() * 60000; //offset in milliseconds
                return moment(new Date(text) - tzoffset).utc().format(format);
            } else {
                return moment(new Date(text)).utc().format(format);
            }
        },
        format_date_in_timezone(value, format, time_zone) {
            try {
                var parts = new Intl.DateTimeFormat('en-US', {
                    timeZone: time_zone,
                    hourCycle: 'h23',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                }).formatToParts(value);
                var values = {};
                parts.forEach(function (part) {
                    if (part.type !== 'literal') {
                        values[part.type] = part.value;
                    }
                });
                var utc_millis = Date.UTC(
                    parseInt(values.year, 10),
                    parseInt(values.month, 10) - 1,
                    parseInt(values.day, 10),
                    parseInt(values.hour, 10),
                    parseInt(values.minute, 10),
                    parseInt(values.second, 10)
                );
                return moment.utc(utc_millis).format(format);
            } catch (e) {
                return moment(value).utc().format(format);
            }
        },
        format_host(host, ip, port) {
            if (!host && !ip) {
                return '';
            }
            var address = ip || '';
            if (ip && port) {
                address += ':' + port;
            }
            if (host && address) {
                return host + ' (' + address + ')';
            }
            return host || address;
        },
        ensureResizableColgroup($table) {
            var columns = $table.find('thead th:visible').length;
            var $colgroup = $table.children('colgroup.resizer-colgroup');
            if ($colgroup.length === 1 && $colgroup.children('col').length === columns) {
                return;
            }
            $table.children('colgroup.resizer-colgroup').remove();
            var colgroup = document.createElement('colgroup');
            colgroup.className = 'resizer-colgroup';
            for (var i = 0; i < columns; i++) {
                colgroup.appendChild(document.createElement('col'));
            }
            $table.prepend(colgroup);
        },
        resizableTableReady($table) {
            var columns = $table.find('thead th:visible').length;
            var $colgroup = $table.children('colgroup.resizer-colgroup');
            return $table.hasClass('JColResizer')
                && ($('.JCLRgrips').length > 0)
                && ($colgroup.length === 1)
                && ($colgroup.children('col').length === columns);
        },
        resetResizableTableColumns($found_table) {
            if (this.resizable_init_timer) {
                clearTimeout(this.resizable_init_timer);
                this.resizable_init_timer = null;
            }
            if (($('.JCLRgrips').length > 0) || $found_table.hasClass('JColResizer')) {
                try {
                    $found_table.colResizable({
                        disable: true,
                        flush: true
                    });
                } catch (e) {
                    // ignore partial/old plugin state
                }
            }
            $('.JCLRgrips').remove();
            $found_table.children('colgroup.resizer-colgroup').remove();
            $(document).off('.JColResizer');
        },
        callResizableTableColumns($found_table) {
            // The narrow layout stacks table cells, so fixed column widths distort it
            if (window.matchMedia('(max-width: 767px)').matches) {
                this.disableResizableTableColumns($found_table);
                return;
            }
            this.resetResizableTableColumns($found_table);
            $found_table.addClass('resizable');

            // dirty timeout for correct table width set
            this.resizable_init_timer = setTimeout(() => {
                this.resizable_init_timer = null;
                var $table = $('.emails-list');
                if (!$table.length || !document.contains($table[0]) || !$table.is(':visible')) {
                    return;
                }
                if (window.matchMedia('(max-width: 767px)').matches) {
                    this.disableResizableTableColumns($table);
                    return;
                }
                if ($table[0] !== $found_table[0]) {
                    this.resetResizableTableColumns($table);
                    $table.addClass('resizable');
                } else if (this.resizableTableReady($table)) {
                    return;
                }
                this.ensureResizableColgroup($table);
                $table.colResizable({
                    postbackSafe: true,
                    liveDrag:true,
                    useLocalStorage: true,
                    minWidth: 60
                });
                // to fix resizable handlers height
                $('.JColResizer').css('max-height', $table.height());
                if (this.pending_header_alignment) {
                    this.pending_header_alignment = false;
                    var thead_el = $table.find('thead')[0];
                    if (thead_el) {
                        window.scrollTo({
                            top: thead_el.getBoundingClientRect().top + window.pageYOffset,
                            behavior: 'auto'
                        });
                    }
                }
            }, 600);

        },
        disableResizableTableColumns($found_table) {
            this.resetResizableTableColumns($found_table);
            $found_table.removeClass('resizable JColResizer JPadding');
        },
        callSort(th) {
                if (this.column_drag_ended_at && (Date.now() - this.column_drag_ended_at) < 300) {
                    return;
                }
                if (Date.now() < (this.columns_click_suppress_until || 0)) {
                    return;
                }
                this.order = $(th).attr('id').split(' ').pop();
                if ($(th).hasClass("asc")) {
                    this.order_dir = "desc";   
                } else {
                    this.order_dir = "asc";
                }

                this.saveSort();
                this.loadEmails(true);
        },
        is_column_hidden(column) {
            return this.forced_hidden_columns.indexOf(column) >= 0 || this.hidden_columns.indexOf(column) >= 0;
        },
        is_protected_column(column) {
            return column === 'timestamp' || column === 'status';
        },
        hideable_columns() {
            return [
                {id: 'id', label: 'queue_id'},
                {id: 'mail_from', label: 'mail_from'},
                {id: 'mail_to', label: 'mail_to'},
                {id: 'subject', label: 'subject'},
                {id: 'size', label: 'size'},
                {id: 'first_attempt', label: 'first_attempt'},
                {id: 'last_attempt', label: 'last_attempt'},
                {id: 'client', label: 'client'},
                {id: 'relay', label: 'relay'}
            ];
        },
        column_label(key) {
            var locale = this.localeData.emails_list || {};
            var fallback = this.fallbackLocaleData.emails_list || {};
            return locale[key] !== undefined ? locale[key] : fallback[key];
        },
        load_hidden_columns() {
            try {
                var saved = JSON.parse(window.localStorage['hidden_columns'] || '[]');
                if (Array.isArray(saved)) {
                    this.hidden_columns = saved
                        .map((column) => column === 'queue_id' ? 'id' : column)
                        .filter((column) => !this.is_protected_column(column) && this.forced_hidden_columns.indexOf(column) < 0);
                }
            } catch (e) {
                this.hidden_columns = [];
            }
        },
        save_hidden_columns() {
            window.localStorage['hidden_columns'] = JSON.stringify(this.hidden_columns);
        },
        hide_column(column) {
            if (!column || this.is_protected_column(column)
                || this.forced_hidden_columns.indexOf(column) >= 0
                || this.hidden_columns.indexOf(column) >= 0) {
                return false;
            }
            this.hidden_columns.push(column);
            this.save_hidden_columns();
            this.restyle_emails_after_columns_change();
            return true;
        },
        default_column_order() {
            return [
                'timestamp', 'id', 'status', 'mail_from', 'mail_to', 'subject',
                'size', 'first_attempt', 'last_attempt', 'client', 'relay'
            ];
        },
        load_column_order() {
            var defaults = this.default_column_order();
            var saved = [];
            try {
                saved = JSON.parse(window.localStorage['column_order'] || '[]');
            } catch (e) {
                saved = [];
            }
            if (!Array.isArray(saved)) {
                saved = [];
            }
            var order = [];
            saved.forEach((column) => {
                if (defaults.indexOf(column) >= 0 && order.indexOf(column) < 0) {
                    order.push(column);
                }
            });
            defaults.forEach((column) => {
                if (order.indexOf(column) < 0) {
                    order.push(column);
                }
            });
            this.column_order = order;
        },
        save_column_order() {
            window.localStorage['column_order'] = JSON.stringify(this.column_order);
        },
        column_order_is_default() {
            var defaults = this.default_column_order();
            var current = this.column_order || [];
            if (current.length !== defaults.length) {
                return false;
            }
            return defaults.every(function (id, index) {
                return current[index] === id;
            });
        },
        reset_columns_width() {
            window.localStorage.removeItem('emails-list');
            this.close_columns_menu();
            var $table = $('.emails-list');
            if ($table.length) {
                this.callResizableTableColumns($table);
            }
        },
        reset_column_order() {
            window.localStorage.removeItem('column_order');
            this.column_order = this.default_column_order();
            var $table = $('#emails-list');
            if ($table.length) {
                this.apply_column_order($table);
                this.refresh_column_layout($table);
            }
            this.close_columns_menu();
        },
        reorder_table_columns($table, order) {
            var $head_row = $table.find('thead tr').first();
            var $heads = $head_row.children('th');
            var ids = $heads.map(function () {
                return this.id;
            }).get();
            if (!ids.length) {
                return false;
            }
            var desired = order.filter(function (id) {
                return ids.indexOf(id) >= 0;
            });
            ids.forEach(function (id) {
                if (desired.indexOf(id) < 0) {
                    desired.push(id);
                }
            });

            var header_changed = !desired.every(function (id, i) {
                return id === ids[i];
            });
            if (header_changed) {
                var head_by_id = {};
                $heads.each(function () {
                    if (this.id) {
                        head_by_id[this.id] = this;
                    }
                });
                desired.forEach(function (id) {
                    if (head_by_id[id]) {
                        $head_row.append(head_by_id[id]);
                    }
                });
            }

            // Body rows can be re-rendered by Vue in template order while the
            // header is already reordered, so reorder them every time by id.
            $table.find('tbody tr').each(function () {
                var $row = $(this);
                var cells = $row.children('td').toArray();
                if (!cells.length) {
                    return;
                }
                var by_id = {};
                var has_ids = true;
                cells.forEach(function (cell) {
                    var id = cell.getAttribute('data-column-id');
                    if (id) {
                        by_id[id] = cell;
                    } else {
                        has_ids = false;
                    }
                });
                if (!has_ids) {
                    return;
                }
                var current = $row.children('td').toArray();
                var row_desired = desired.filter(function (id) {
                    return by_id[id] !== undefined;
                });
                var already_ordered = row_desired.every(function (id, i) {
                    return current[i] === by_id[id];
                });
                if (!already_ordered) {
                    row_desired.forEach(function (id) {
                        $row.append(by_id[id]);
                    });
                }
            });
            return header_changed;
        },
        apply_column_order($table) {
            $table = ($table && $table.length) ? $table : $('.emails-list');
            if (!$table.length) {
                return false;
            }
            var before = $table.find('thead th').map(function () {
                return this.id;
            }).get().join('|');
            this.reorder_table_columns($table, this.column_order || []);
            var $heads = $table.find('thead th');
            $heads.attr('draggable', 'false');
            var after = $heads.map(function () {
                return this.id;
            }).get().join('|');
            return before !== after;
        },
        move_column(dragged_id, target_id, after) {
            if (!dragged_id || !target_id || dragged_id === target_id) {
                return false;
            }
            var order = (this.column_order || []).slice();
            var from = order.indexOf(dragged_id);
            if (from < 0) {
                return false;
            }
            order.splice(from, 1);
            var to = order.indexOf(target_id);
            if (to < 0) {
                return false;
            }
            if (after) {
                to += 1;
            }
            order.splice(to, 0, dragged_id);
            this.column_order = order;
            this.save_column_order();
            return true;
        },
        bind_column_drag() {
            if (this.column_drag_bound) {
                return;
            }
            this.column_drag_bound = true;
            var self = this;
            var narrow_layout = function() {
                return window.matchMedia('(max-width: 767px)').matches;
            };
            var clear_drop_indicators = function() {
                $('#emails-list thead th').removeClass('column-drop-before column-drop-after');
            };

            var update_drag_target = function(e) {
                var el = document.elementFromPoint(e.clientX, e.clientY);
                var $target = el ? $(el).closest('#emails-list thead th') : $();
                var inside_table = !!(el && $(el).closest('#emails-list').length);
                var hideable = !self.is_protected_column(self.dragged_column);

                if ($target.length && $target.attr('id') !== self.dragged_column) {
                    self.column_hover_outside = false;
                    self.column_drop_target = {
                        id: $target.attr('id'),
                        after: e.clientX > ($target[0].getBoundingClientRect().left + $target[0].getBoundingClientRect().width / 2)
                    };
                    $('body').removeClass('column-hide-target column-hide-forbidden');
                    clear_drop_indicators();
                    $target.addClass(self.column_drop_target.after ? 'column-drop-after' : 'column-drop-before');
                    return;
                }

                self.column_drop_target = null;
                clear_drop_indicators();
                self.column_hover_outside = !inside_table;
                $('body').toggleClass('column-hide-target', !inside_table && hideable);
                $('body').toggleClass('column-hide-forbidden', !inside_table && !hideable);
            };

            $(document).on('mousedown.mlpColumns', '#emails-list thead th', function(e) {
                if (narrow_layout() || e.which !== 1) {
                    return;
                }
                if ($(e.target).closest('.hide-sticky-header-button').length) {
                    return;
                }
                if (!this.id) {
                    return;
                }
                self.drag_candidate = {id: this.id, x: e.clientX, y: e.clientY};
                self.dragged_column = null;
                self.column_drop_target = null;
            });

            $(document).on('mousemove.mlpColumns', function(e) {
                if (self.drag_candidate && !self.dragged_column) {
                    if (Math.abs(e.clientX - self.drag_candidate.x) > 5
                        || Math.abs(e.clientY - self.drag_candidate.y) > 5) {
                        self.dragged_column = self.drag_candidate.id;
                        self.column_hover_outside = false;
                        self.column_drop_target = null;
                        $('body').addClass('column-drag-in-progress');
                        var $source = $('#emails-list thead th#' + self.dragged_column);
                        $source.addClass('column-dragging');
                        var source_rect = $source[0].getBoundingClientRect();
                        var $ghost = $('<div class="column-drag-ghost"></div>').text($source.text().trim());
                        $ghost.css({
                            width: source_rect.width,
                            height: source_rect.height,
                            left: e.clientX - source_rect.width / 2,
                            top: e.clientY - source_rect.height / 2
                        });
                        $('body').append($ghost);
                        self.column_drag_ghost = $ghost;
                        e.preventDefault();
                    }
                }
                if (self.dragged_column) {
                    e.preventDefault();
                    if (self.column_drag_ghost) {
                        self.column_drag_ghost.css({
                            left: e.clientX - self.column_drag_ghost.outerWidth() / 2,
                            top: e.clientY - self.column_drag_ghost.outerHeight() / 2
                        });
                    }
                    update_drag_target(e);
                }
            });

            $(document).on('mouseup.mlpColumns', function(e) {
                if (self.dragged_column) {
                    var dragged = self.dragged_column;
                    var target = self.column_drop_target;
                    var was_outside = self.column_hover_outside;
                    var hideable = !self.is_protected_column(dragged);
                    self.column_drag_ended_at = Date.now();
                    self.finish_column_drag();
                    if (target) {
                        if (self.move_column(dragged, target.id, target.after)) {
                            var $found_table = $('#emails-list');
                            self.apply_column_order($found_table);
                            self.refresh_column_layout($found_table);
                        }
                    } else if (was_outside && hideable) {
                        self.hide_column(dragged);
                    }
                }
                self.drag_candidate = null;
            });

            $(window).on('blur.mlpColumns', function() {
                self.drag_candidate = null;
                if (self.dragged_column) {
                    self.column_drag_ended_at = Date.now();
                    self.finish_column_drag();
                }
            });
        },
        finish_column_drag() {
            this.column_drag_ended_at = Date.now();
            this.dragged_column = null;
            this.column_hover_outside = false;
            this.column_drop_target = null;
            this.drag_candidate = null;
            if (this.column_drag_ghost) {
                this.column_drag_ghost.remove();
                this.column_drag_ghost = null;
            }
            $('body').removeClass('column-hide-target column-hide-forbidden column-drag-in-progress');
            $('#emails-list thead th').removeClass('column-dragging column-drop-before column-drop-after');
        },
        refresh_column_layout($table) {
            $table = ($table && $table.length) ? $table : $('.emails-list');
            var $sorted = $table.find('thead th').removeClass('asc desc').filter('#' + this.order);
            $sorted.addClass(this.order_dir);
            if (this.settings.resizable && !this.is_mobile) {
                this.callResizableTableColumns($table);
            } else {
                this.disableResizableTableColumns($table);
            }
        },
        toggle_column(column) {
            if (this.is_protected_column(column) || this.forced_hidden_columns.indexOf(column) >= 0) {
                return;
            }
            var index = this.hidden_columns.indexOf(column);
            if (index >= 0) {
                this.hidden_columns.splice(index, 1);
            } else {
                this.hidden_columns.push(column);
            }
            this.save_hidden_columns();
            this.close_columns_menu();
            this.restyle_emails_after_columns_change();
        },
        show_all_columns() {
            this.hidden_columns = [];
            this.save_hidden_columns();
            this.close_columns_menu();
            this.restyle_emails_after_columns_change();
        },
        close_columns_menu() {
            $('#columns-context-menu').removeClass('animate').empty();
        },
        closeTouchSelectMenu() {
            $('#touch-select-menu, #touch-select-backdrop').remove();
            $(window).off('resize.touchSelectMenu');
            $(document).off('keydown.touchSelectMenu');
        },
        openTouchSelectMenu(select) {
            this.closeTouchSelectMenu();
            if (!select || select.disabled || !select.options || select.options.length === 0) {
                return;
            }
            var self = this;
            var rect = select.getBoundingClientRect();
            var viewport = window.visualViewport ? {
                width: window.visualViewport.width,
                height: window.visualViewport.height
            } : {
                width: window.innerWidth,
                height: window.innerHeight
            };
            var menu = document.createElement('div');
            menu.id = 'touch-select-menu';
            for (var i = 0; i < select.options.length; i++) {
                var option = select.options[i];
                var item = document.createElement('div');
                item.className = 'item' + (i === select.selectedIndex ? ' selected' : '') + (option.disabled ? ' disabled' : '');
                item.textContent = option.text;
                item.dataset.value = option.value;
                var optionStyle = window.getComputedStyle(option);
                if (optionStyle.backgroundColor && optionStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') {
                    item.style.backgroundColor = optionStyle.backgroundColor;
                }
                if (optionStyle.color) {
                    item.style.color = optionStyle.color;
                }
                if (!option.disabled) {
                    var chooseItem = function (e) {
                        e.preventDefault();
                        e.stopPropagation();
                        select.value = this.dataset.value;
                        select.dispatchEvent(new Event('change', {bubbles: true}));
                        self.closeTouchSelectMenu();
                    };
                    item.addEventListener('click', chooseItem);
                    item.addEventListener('touchstart', function (e) {
                        var touch = e.changedTouches && e.changedTouches[0];
                        if (touch) {
                            this.__touchItemX = touch.clientX;
                            this.__touchItemY = touch.clientY;
                        }
                    }, {passive: true});
                    item.addEventListener('touchend', function (e) {
                        var touch = e.changedTouches && e.changedTouches[0];
                        if (touch && this.__touchItemX !== undefined
                            && (Math.abs(touch.clientX - this.__touchItemX) > 10 || Math.abs(touch.clientY - this.__touchItemY) > 10)) {
                            return;
                        }
                        chooseItem.call(this, e);
                    }, {passive: false});
                }
                menu.appendChild(item);
            }
            var openedAt = Date.now();
            var backdrop = document.createElement('div');
            backdrop.id = 'touch-select-backdrop';
            var closeBackdrop = function (e) {
                if (Date.now() - openedAt < 400) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                self.closeTouchSelectMenu();
            };
            backdrop.addEventListener('mousedown', closeBackdrop);
            backdrop.addEventListener('touchstart', closeBackdrop, {passive: false});
            document.body.appendChild(backdrop);
            document.body.appendChild(menu);
            var width = Math.min(Math.max(rect.width, 160), Math.max(120, viewport.width - 16));
            menu.style.width = width + 'px';
            menu.style.left = Math.max(8, Math.min(rect.left, viewport.width - width - 8)) + 'px';
            var menuHeight = menu.getBoundingClientRect().height;
            var top = rect.bottom + 4;
            if (top + menuHeight > viewport.height - 8) {
                top = Math.max(8, rect.top - menuHeight - 4);
            }
            menu.style.top = top + 'px';
            $(window).one('resize.touchSelectMenu', function () {
                self.closeTouchSelectMenu();
            });
            $(document).one('keydown.touchSelectMenu', function (e) {
                if (e.key === 'Escape') {
                    self.closeTouchSelectMenu();
                }
            });
        },
        bind_columns_menu_handlers($thead) {
            var self = this;
            $thead.off('contextmenu.columnsMenu touchstart.columnsMenu touchmove.columnsMenu touchend.columnsMenu touchcancel.columnsMenu');
            $thead.on('contextmenu.columnsMenu', function(e) {
                if (Date.now() < (self.columns_contextmenu_suppress_until || 0)) {
                    e.preventDefault();
                    return false;
                }
                self.open_columns_menu(e, $(this).closest('table'));
                return false;
            });
            $thead.on('touchstart.columnsMenu', function(e) {
                var touch = e.originalEvent.touches && e.originalEvent.touches[0];
                if (!touch) {
                    return;
                }
                self.columns_touch = {
                    x: touch.clientX,
                    y: touch.clientY,
                    startX: touch.clientX,
                    startY: touch.clientY
                };
                if (self.columns_touch_timer) {
                    clearTimeout(self.columns_touch_timer);
                }
                self.columns_touch_timer = setTimeout(function() {
                    self.columns_touch_timer = null;
                    if (!self.columns_touch) {
                        return;
                    }
                    if ($('#columns-context-menu').hasClass('animate')) {
                        return;
                    }
                    self.columns_contextmenu_suppress_until = Date.now() + 1000;
                    self.columns_click_suppress_until = Date.now() + 1000;
                    self.open_columns_menu($.Event('contextmenu', {
                        clientX: self.columns_touch.x,
                        clientY: self.columns_touch.y
                    }), $thead.closest('table'));
                }, 500);
            });
            $thead.on('touchmove.columnsMenu', function(e) {
                var touch = e.originalEvent.touches && e.originalEvent.touches[0];
                if (!touch || !self.columns_touch) {
                    return;
                }
                if (Math.abs(touch.clientX - self.columns_touch.startX) > 10
                    || Math.abs(touch.clientY - self.columns_touch.startY) > 10) {
                    clearTimeout(self.columns_touch_timer);
                    self.columns_touch_timer = null;
                    self.columns_touch = null;
                }
            });
            $thead.on('touchend.columnsMenu touchcancel.columnsMenu', function() {
                if (self.columns_touch_timer) {
                    clearTimeout(self.columns_touch_timer);
                    self.columns_touch_timer = null;
                }
                self.columns_touch = null;
            });
        },
        open_columns_menu(event, $table) {
            event.preventDefault();
            event.stopPropagation();
            var menu = document.getElementById('columns-context-menu');
            if (!menu) {
                return false;
            }
            $(menu).empty();

            var locale = this.localeData.emails_list || {};
            var fallback = this.fallbackLocaleData.emails_list || {};
            var title = locale.columns_menu !== undefined ? locale.columns_menu : fallback.columns_menu;
            var hide_text = locale.hide_column !== undefined ? locale.hide_column : fallback.hide_column;
            var show_text = locale.show_column !== undefined ? locale.show_column : fallback.show_column;
            var show_all_text = locale.show_all_columns !== undefined ? locale.show_all_columns : fallback.show_all_columns;
            var reset_text = locale.reset_columns_width !== undefined ? locale.reset_columns_width : fallback.reset_columns_width;
            var reset_position_text = locale.reset_columns_position !== undefined ? locale.reset_columns_position : fallback.reset_columns_position;

            let close = document.createElement('i');
            close.className = 'close large icon link';
            close.addEventListener('click', () => this.close_columns_menu(), {once: true});
            $(menu).append(close);

            let heading = document.createElement('span');
            heading.className = 'menu-item-nonhover';
            let heading_text = document.createElement('u');
            heading_text.textContent = title;
            heading.appendChild(heading_text);
            $(menu).append(heading);

            var hidden = this.hidden_columns;
            this.hideable_columns().forEach(function(column) {
                var id = column.id;
                if (window.app.forced_hidden_columns.indexOf(id) >= 0) {
                    return;
                }
                var is_hidden = hidden.indexOf(id) >= 0;
                let item = document.createElement('span');
                item.className = 'menu-item';
                let icon = document.createElement('i');
                icon.className = is_hidden ? 'eye icon' : 'eye slash icon';
                item.prepend(icon);
                item.appendChild(document.createTextNode(' ' + window.app.column_label(column.label)));
                item.setAttribute('title', is_hidden ? show_text : hide_text);
                item.addEventListener('click', function() {
                    window.app.toggle_column(id);
                }, {once: true});
                $(menu).append(item);
            });

            if (hidden.length > 0) {
                let show_all = document.createElement('span');
                show_all.className = 'menu-item';
                let icon = document.createElement('i');
                icon.className = 'eye icon';
                show_all.prepend(icon);
                show_all.appendChild(document.createTextNode(' ' + show_all_text));
                show_all.addEventListener('click', function() {
                    window.app.show_all_columns();
                }, {once: true});
                $(menu).append(show_all);
            }

            if (!this.column_order_is_default()) {
                let reset_position = document.createElement('span');
                reset_position.className = 'menu-item';
                let icon = document.createElement('i');
                icon.className = 'sort icon';
                reset_position.prepend(icon);
                reset_position.appendChild(document.createTextNode(' ' + reset_position_text));
                reset_position.addEventListener('click', function() {
                    window.app.reset_column_order();
                }, {once: true});
                $(menu).append(reset_position);
            }

            if (this.settings.resizable) {
                let reset = document.createElement('span');
                reset.className = 'menu-item';
                let icon = document.createElement('i');
                icon.className = 'sync alternate icon';
                reset.prepend(icon);
                reset.appendChild(document.createTextNode(' ' + reset_text));
                reset.addEventListener('click', function() {
                    window.app.reset_columns_width();
                }, {once: true});
                $(menu).append(reset);
            }

            menu.style.left = event.clientX + 'px';
            menu.style.top = event.clientY + 'px';
            $(menu).addClass('animate');
            requestAnimationFrame(() => {
                var rect = menu.getBoundingClientRect();
                if (rect.right > window.innerWidth) {
                    menu.style.left = Math.max(0, window.innerWidth - rect.width - 10) + 'px';
                }
                if (rect.bottom > window.innerHeight) {
                    menu.style.top = Math.max(0, window.innerHeight - rect.height - 10) + 'px';
                }
            });
            return false;
        },
        returnAllowedString(string) {
            string_check = string.match(/[()\\/$?+\[\]]/);
            if (string_check) {
                return string.substr(0, string_check.index);
            } else {
                return string;
            }
        },
        multiple_status_localize(object) {
            multiple_check = object.text().indexOf('multiple, see log lines below');
            if (this.localeData.emails_list.multiple_status == undefined) {
                text = this.fallbackLocaleData.emails_list.multiple_status
            } else {
                text = this.localeData.emails_list.multiple_status
            }
            if (multiple_check >=0) {
                str_to_localize = object.text().substr(multiple_check, object.text().length);
                localized_str = object.text().replace(str_to_localize, text);
                object.text(localized_str);
            }
        },
        status_localize(object,mode) {
            if (mode == 0) {
                obj_text = object.text();
            } else {
                obj_text = object;
            }
            if (window.app.localeData.filters['status_filter_'+obj_text] == undefined) {
                text2 = window.app.fallbackLocaleData.filters['status_filter_'+obj_text]
            } else {
                text2 = window.app.localeData.filters['status_filter_'+obj_text]
            }
            return text2;
        },
        multiple_check(object) {

            try {
                parsed = JSON.parse(object.text())
                return parsed;
            } catch (e) {
                return null;
            }
        },
        multiple_process_view(array,object,mode,popup_position) {
            // check parent type

            parent = $(object).parent()
            
            if ($(parent).prop('nodeName') == 'TD') {
                $(parent).empty();
                object = parent;

            } else {
                $(object).contents().filter(function(){ return this.nodeType != 1; }).remove();
                
            }
            var counter = 1;
            for (const element of array) {
                var txt;
                var txt_alias;

                if (typeof element === 'object' && element !== null) {
                    txt = document.createTextNode(element['mail_to']);
                    txt_alias = element['mail_to_alias'];
                } else {
                    txt = document.createTextNode(element);
                    txt_alias = undefined;
                }

                let span = document.createElement('span');
                
                $(span).append(txt);
                // dont append counter if there is only one element in array
                if (array.length > 1) {
                    $(span).prepend(counter+".&nbsp;")
                    counter ++;
                }


                // add indicator and onhover event

                let tooltip = document.createElement('span');
                $(tooltip).text(txt_alias);

                if (this.localeData.filters.filter_link_tip == undefined) {
                    text = this.fallbackLocaleData.filters.filter_link_tip
                } else {
                    text = this.localeData.filters.filter_link_tip
                }
                window.app.bindMailtoFilterClick(tooltip, false, true);
                //if ((mode == 1) && (!(window.matchMedia('(max-width: 767px)').matches))) {
                if ((mode == 1) && (!(window.app.is_mobile))) {

                    $(span).addClass("multiple");
                    $(tooltip).attr('title', text + " «" + this.localeData.emails_list.mail_to + "»");
                    
                    if(typeof txt_alias !== "undefined") {
                        $(span).append("*");
                    }

                    $(span).append($('</br>'));
                    $(object).append(span);
                    dom_object = $(object).find(span);

                    variation = window.app.settings.dark ? 'inverted':null

                    if(typeof txt_alias !== "undefined") {
                        $(dom_object)
                          .popup({
                            onCreate: function(e){
                                $('.ui.popup').addClass('filter_linked')
                                // TODO fix title update
                                $th = $(object).closest('table').find('th').eq($(object).index());
                                if (window.app.localeData.filters.filter_link_tip == undefined) {
                                    text = window.app.fallbackLocaleData.filters.filter_link_tip
                                } else {
                                    text = window.app.localeData.filters.filter_link_tip
                                }
                                $(object).attr('title', text + " «" + $th.text().trim() + "»");
                            },
                            hideOnScroll: false,
                            target   : $(dom_object),
                            exclusive: true,
                            //preserve: true,
                            //content  :  txt_alias,
                            html: $(tooltip),
                            on    : 'hover',
                            inline: true,
                            hoverable: true,
                            position: popup_position || 'top center',
                            variation: variation,
                            //distanceAway: -7
                        });
                    }
                } else {

                    if(typeof txt_alias !== "undefined") {
                        $(tooltip).prepend("   [");
                        $(tooltip).append("]");
                    }

                    if (mode != 2) {
                        $(tooltip).attr('title', text + " «" + this.localeData.emails_list.mail_to + "»");
                    }

                    let container = document.createElement('div');
                    $(container).append(span);

                    if(typeof txt_alias !== "undefined") {
                        $(container).append(tooltip);
                    }
                    $(container).addClass("multiple_with_aliases");
                    $(object).addClass("multiple_with_aliases")
                    $(object).append(container);
                }
            }
            // fix of view of single or not long multiple recipients lists
            if (counter > 8) {
                object.addClass('multiple_mailtos')
            }
            return object
        },
        bindMailtoFilterClick (object,is_multiple,force) {
            $(object).off('click.mailtofilter').on('click.mailtofilter', function(e){
                var multiple;
                if (force || !($('#mail-modal').is(':visible'))) {
                    if (is_multiple) {
                        multiple = window.app.returnAllowedString(e.target.innerText.replace(/[\[\]']+/g,''))
                        // Use regex to match period followed by any whitespace characters
                        const match = multiple.match(/^.*?\.\s+(.*)/);
                        if (match) {
                            multiple = match[1].replace('*', '').trim();
                        } else {
                            multiple = multiple.replace('*', '').trim();
                        }
                        //multiple = window.app.returnAllowedString(e.target.innerText.replace(/[\[\]']+/g,'')).split(". ")[1].replace('*', '').trim();
                    } else {
                        multiple = window.app.returnAllowedString(e.target.innerText.replace(/[\[\]']+/g,'')).replace('*', '').trim()
                    }

                   // multiple = window.app.returnAllowedString(e.target.innerText.replace(/[\[\]']+/g,'')).replace('*', '').trim()
                    e.stopPropagation();
                    window.app.apply_metadata_filter('mail_to', multiple, !!force);
                }
            })
        },
        bind_modal_filter_links() {
            var tip = this.localeData.filters.filter_link_tip !== undefined ? this.localeData.filters.filter_link_tip : this.fallbackLocaleData.filters.filter_link_tip;
            var locale = this.localeData.emails_list || {};
            var fallback = this.fallbackLocaleData.emails_list || {};
            var labels = {
                id: 'queue_id',
                timestamp: 'timestamp',
                status: 'status_code',
                mail_from: 'mail_from',
                mail_to: 'mail_to',
                subject: 'subject',
                client: 'client',
                relay: 'relay'
            };
            var label_for = function (field) {
                var key = labels[field] || field;
                return locale[key] !== undefined ? locale[key] : fallback[key];
            };
            var title_for = function (field) {
                return tip + " «" + label_for(field) + "»";
            };

            var $meta = $('#email-metadata');

            $meta.find('[data-metadata-search]').each(function () {
                var $value = $(this);
                var field = $value.data('metadata-search');
                $value.attr('title', title_for(field))
                    .off('click.metadatafilter')
                    .on('click.metadatafilter', function (e) {
                        e.stopPropagation();
                        var value = window.app.returnAllowedString($value.text()).trim();
                        window.app.apply_metadata_filter(field, value, true);
                    });
            });

            var $timestamp = $meta.find('[data-metadata-date="timestamp"]');
            $timestamp.attr('title', title_for('timestamp'))
                .off('click.metadatafilter')
                .on('click.metadatafilter', function (e) {
                    e.stopPropagation();
                    $('#mail-modal').modal('hide');
                    var value = window.app.returnAllowedString($timestamp.text());
                    window.app.date_filter__gt = value;
                    window.app.date_filter__lt = value;
                    window.app.debounce_emails(true);
                });

            $meta.find('[data-status-code]').each(function () {
                var $code = $(this);
                $code.attr('title', title_for('status'))
                    .off('click.metadatafilter')
                    .on('click.metadatafilter', function (e) {
                        e.stopPropagation();
                        $('#mail-modal').modal('hide');
                        window.app.mark_status_filter(window.app.returnAllowedString($code.attr('data-status-code')));
                        window.app.debounce_emails(true);
                    });
            });

            var $mail_to = $('#mail_to_details');
            if ($mail_to.length) {
                var $recipients = $mail_to.find('span.multiple');
                if ($recipients.length > 0) {
                    $mail_to.attr('title', title_for('mail_to'));
                    $recipients.each(function () {
                        window.app.bindMailtoFilterClick($(this), true, true);
                    });
                } else {
                    $recipients = $mail_to.find('.multiple_with_aliases span');
                    if ($recipients.length > 0) {
                        $recipients.each(function () {
                            $(this).attr('title', title_for('mail_to'));
                            window.app.bindMailtoFilterClick($(this), true, true);
                        });
                    } else {
                        var $single = $mail_to.find('span').first();
                        if ($single.length === 0) {
                            $single = $mail_to;
                        }
                        $single.attr('title', title_for('mail_to'));
                        window.app.bindMailtoFilterClick($single, false, true);
                    }
                }
            }
        },
        addFilterLink(element) {
            $td = element.find('td');
            if (this.localeData.filters.filter_link_tip == undefined) {
                text = this.fallbackLocaleData.filters.filter_link_tip
            } else {
                text = this.localeData.filters.filter_link_tip
            }
            $td.each(function(i, obj) {
                $th = $(obj).closest('table').find('th').eq($(obj).index());
                var column = $th.attr('id');
                if (($th.attr('id') != "size") && ($th.attr('id') != "refresh-button")) {
                    $(obj).addClass('filter_linked');
                }
                if ($th.attr('id') == "id") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        var value = window.app.returnAllowedString($(obj).text()).trim();
                        e.stopPropagation();
                        window.app.apply_metadata_filter('id', value, false);
                    })
                }
                if ($th.attr('id') == "status") {
                    // localize status, keeping the raw code in a stable attribute
                    // (Vue reuses these spans across refreshes)
                    object = $(obj).find('span');
                    var status_code = object.attr('data-status-code') || object.text().trim();
                    var localized_status = window.app.status_localize(status_code, 1);
                    object.attr('data-status-code', status_code);
                    object.text(localized_status !== undefined ? localized_status : status_code);

                    object.attr('title', text + " «" + $th.text().trim() + "»").off('click').on("click", function(e){
                        var code = $(this).attr('data-status-code') || '';
                        window.app.mark_status_filter(window.app.returnAllowedString(code));
                        e.stopPropagation();
                        window.app.debounce_emails(true);
                    })
                }
                if ($th.attr('id') == "mail_from") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        var value = window.app.returnAllowedString($(obj).text()).trim();
                        e.stopPropagation();
                        window.app.apply_metadata_filter('mail_from', value, false);
                    })
                }   
                if ($th.attr('id') == "mail_to") {

                    // localize multiple mail_to
                    object = $(obj).find('span');
                    if (window.app.multiple_check(object) !== null) {
                        multiple_object = window.app.multiple_process_view(window.app.multiple_check(object), object,1)
                        multiple_object_span = multiple_object.find('.multiple_with_aliases span')
                        if (multiple_object_span.length < 1) {
                            multiple_object_span = multiple_object
                        }

                        /*multiple_object_span.attr('title', text + " «" + $th.text().trim() + "»");
                        window.app.bindMailtoFilterClick(multiple_object_span);*/

                        if ($(multiple_object_span).parent().prop('nodeName') == 'DIV') {

                            $(multiple_object_span).attr('title', text + " «" + $th.text().trim() + "»");
                            window.app.bindMailtoFilterClick(multiple_object_span,true);
                        } else {
                            
                            $(multiple_object_span).attr('title', text + " «" + $th.text().trim() + "»");
                            window.app.bindMailtoFilterClick($(multiple_object_span).find('span.multiple'),true);
                        }

                    } else {
                        object.attr('title', text + " «" + $th.text().trim() + "»");
                        window.app.bindMailtoFilterClick(object,false);
                    }
                    
                }
                if (column == "client" || column == "relay") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        var value = window.app.returnAllowedString($(obj).text()).trim();
                        e.stopPropagation();
                        window.app.apply_metadata_filter(column, value, false);
                    })
                }
                if ($th.attr('id') == "subject") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        var value = window.app.returnAllowedString($(obj).text()).trim();
                        e.stopPropagation();
                        window.app.apply_metadata_filter('subject', value, false);
                    })
                }
                if ($th.attr('id') == "timestamp") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        window.app.date_filter__gt = window.app.returnAllowedString($(obj).text());
                        window.app.date_filter__lt = window.app.returnAllowedString($(obj).text());
                        e.stopPropagation();
                        window.app.debounce_emails(true);
                    })
                }
                if ($th.attr('id') == "first_attempt") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        window.app.date_filter__gt = window.app.returnAllowedString($(obj).text());
                        e.stopPropagation();
                        window.app.debounce_emails(true);
                    })
                }
                if ($th.attr('id') == "last_attempt") {
                    $(obj).find('span').attr('title', text + " «" + $th.text().trim() + "»").on("click", function(e){
                        window.app.date_filter__lt = window.app.returnAllowedString($(obj).text());
                        e.stopPropagation();
                        window.app.debounce_emails(true);
                    })
                }

            });
        },
        collapsed_header_offset(thead) {
            var $button = thead.find('.hide-sticky-header-button');
            if (!$button.length || !thead.length) {
                return 0;
            }
            // hide the header row first, then measure where the button lands
            var delta = $button[0].getBoundingClientRect().top - thead[0].getBoundingClientRect().top;
            return -Math.max(delta, 0);
        },
        checkButtonArrow(thead) {

            if (thead.find('.hide-sticky-header-button').length == 0) {
                thead.append('<div class="hide-sticky-header-button"><i class="ui chevron up icon"></i></div>');
                thead.find('.hide-sticky-header-button').on('click', function() {
                    if (Date.now() < (window.app.columns_click_suppress_until || 0)) {
                        return;
                    }
                    window.app.ToggleStickyHeader(thead);
                });
            }

            var collapsed = window.localStorage['sticky_header_visible'] !== 'true';
            thead.data('header-collapsed', collapsed);
            // Keep the header at the viewport top; when collapsed, hide the
            // header row so the collapse button becomes the sticky content.
            thead.toggleClass('header-collapsed', collapsed);
            thead.css('top', collapsed ? this.collapsed_header_offset(thead) : 0);
            $('.hide-sticky-header-button i').toggleClass('down', collapsed).toggleClass('up', !collapsed);
        },
        toggleLoading(state, keep_content, hide_delay) {
            var $boot = $('#boot-loader');
            if (this.loading_hide_timer) {
                clearTimeout(this.loading_hide_timer);
                this.loading_hide_timer = null;
            }
            if (this.boot_hide_timer) {
                clearTimeout(this.boot_hide_timer);
                this.boot_hide_timer = null;
            }
            if (this.boot_display_timer) {
                clearTimeout(this.boot_display_timer);
                this.boot_display_timer = null;
            }
            if (state) {
                if (!keep_content) {
                    $('body').removeClass('scrolling');
                    this.loading = true;
                    $("#main-wrapper").hide();
                }
                var isDark = (window.localStorage['dark'] === 'true');
                $boot.css('display', 'flex');
                // force a frame so showing a previously faded loader can transition in
                void $boot[0].offsetWidth;
                $boot.removeClass('boot-loader-hidden');
                $('#loading-modal').modal({closable: false,blurring: this.settings.blurring,inverted: !isDark}).modal('show');
            } else {
                if (!keep_content) {
                    $("#main-wrapper").show()
                    this.loading = false;
                }
                var finish_hide = () => {
                    $('#loading-modal').modal('hide');
                    this.boot_hide_timer = setTimeout(() => {
                        this.boot_hide_timer = null;
                        $boot.addClass('boot-loader-hidden');
                        this.boot_display_timer = setTimeout(() => {
                            this.boot_display_timer = null;
                            $boot.hide();
                        }, 300);
                    }, 300);
                };
                if (hide_delay) {
                    // Let column resizing finish laying out the header before revealing the table
                    this.loading_hide_timer = setTimeout(() => {
                        this.loading_hide_timer = null;
                        finish_hide();
                    }, hide_delay);
                } else {
                    finish_hide();
                }
                //$('body').addClass('scrolling');
            }
        },
        show_modal_page_loader() {
            // Use exactly the same loader appearance/animation as page loads,
            // but keep the page and the email modal in the DOM.
            this.set_boot_loader_text();
            this.toggleLoading(true, true);
        },
        hide_modal_page_loader() {
            this.toggleLoading(false, true);
            if (!this.settings.blurring) {
                return;
            }
            // Wait for the hide transition to finish, then restore the blur of
            // the email modal that stayed open underneath it.
            var attempts = 0;
            var restore_blur = () => {
                var $loading = $('#loading-modal');
                var $mail = $('#mail-modal');
                var loading_busy = $loading.hasClass('visible') || $loading.hasClass('active') || $loading.hasClass('animating');
                var mail_ready = $mail.hasClass('active')
                    && $mail.hasClass('visible')
                    && !$mail.hasClass('animating');
                if (!loading_busy && mail_ready) {
                    $('body').addClass('blurring');
                    $('#app').addClass('blur-enabled');
                    return;
                }
                if (attempts < 40) {
                    attempts += 1;
                    setTimeout(restore_blur, 100);
                }
            };
            setTimeout(restore_blur, 100);
        },
        check_nothing_found(count,table,error) {
            // if no results don't show table and show notification
            if (count == 0) {
                if (!(error)) {
                    if (this.localeData.notie.nine == undefined) {
                        text = this.fallbackLocaleData.notie.nine
                    } else {
                        text = this.localeData.notie.nine
                    }
                    notie.alert({type: 'info', text: text });
                } else {
                    if (notie_message == 'api_error_overlimit') {
                        if (this.localeData.notie.twenty_eight == undefined) {
                            text = this.fallbackLocaleData.notie.twenty_eight
                        } else {
                            text = this.localeData.notie.twenty_eight
                        }
                    } else {
                        if (this.localeData.notie.eight == undefined) {
                            text = this.fallbackLocaleData.notie.eight
                        } else {
                            text = this.localeData.notie.eight
                        }
                    }

                    notie.alert({type: 'error', text: text, stay: true });
                }

                table.hide();
                $('.JCLRgrips').hide();
            } else {
                table.show();
                $('.JCLRgrips').show();
            }
        },
        loadAccounts() {
            var url = base_url2;

            return fetch(url, {cache: 'no-store'}).then((response) => {
                this.handleAuthResponse(response);
                var contentType = response.headers.get('content-type') || '';
                if (!response.ok || contentType.indexOf('application/json') < 0) {
                    // Server/database errors are temporary: keep the session.
                    throw new Error('invalid auth response');
                }
                return response.json();
            }).then((res) => {
                this.accounts = res;
            }).catch((err) => {
                console.error('Unable to load accounts:', err);
            });

        },
        validation(skip) {
                // looking for password inputs

                if ($("#password").length > 0) {
                    if (this.localeData.register.one == undefined) {
                        one = this.fallbackLocaleData.register.one
                    } else {
                        one = this.localeData.register.one
                    }
                    if (this.localeData.register.two == undefined) {
                        two = this.fallbackLocaleData.register.two
                    } else {
                        two = this.localeData.register.two
                    }
                    if (this.localeData.register.three == undefined) {
                        three = this.fallbackLocaleData.register.three
                    } else {
                        three = this.localeData.register.three
                    }
                    if (this.localeData.register.four == undefined) {
                        four = this.fallbackLocaleData.register.four
                    } else {
                        four = this.localeData.register.four
                    }
                    if (this.localeData.register.five == undefined) {
                        five = this.fallbackLocaleData.register.five
                    } else {
                        five = this.localeData.register.five
                    }
                    if (this.localeData.register.six == undefined) {
                        six = this.fallbackLocaleData.register.six
                    } else {
                        six = this.localeData.register.six
                    }
                            $('.ui.form').form({
                                on: 'submit',
                                errorFocus: 'false',
                                fields: {
                                    login: {
                                        identifier: 'login',
                                        rules: [
                                            {
                                                type: 'empty',
                                                prompt : one
                                            },
                                            {
                                                type: 'minLength[3]',
                                                prompt : two+'{ruleValue}'
                                            }
                                        ]
                                    },
                                    password: {
                                        identifier: 'password',
                                        rules: [
                                            {
                                                type: 'empty',
                                                prompt : three
                                            },
                                            {
                                                type: 'minLength[6]',
                                                prompt : four+'{ruleValue}'
                                            }
                                        ]
                                    },
                                    password2: {
                                        identifier: 'password2',
                                        rules: [
                                            {
                                                type: 'empty',
                                                prompt : six
                                            },
                                            {
                                                type: 'match[password]',
                                                prompt : five
                                            }
                                        ]
                                    }
                                },
                                onSuccess: function (event) {
                                    event.preventDefault();
                                    $('form')[0].submit();
                                    return false;
                                },
                                onFailure: function (event,fields) {
                                    if (skip) {
                                        $('.ui.form').form('set values', {
                                            password: 'blank_pass',
                                            password2: 'blank_pass'
                                        }).form('submit');
                                        return false;
                                    }
                                }
                            })
                }
        },
        get_emails_url(page, limit) {
            var url = base_url, queries = 0;

            if (this.search.length > 0) {
                url += `?equal=${this.isEqual}`;
                queries += 1;
            }

            for (var f in this.email_filter) {
                url += (queries === 0) ? '?' : '&';
                url += `${f}=${encodeURIComponent(this.email_filter[f])}`;
                queries += 1;
            }

            url += (queries === 0) ? '?' : '&';
            url += `page=${page}&limit=${limit}`;
            url += `&order=${this.order}&order_dir=${this.order_dir}&_=${Date.now()}`;
            return url;
        },
        prepare_emails(list) {
            list = list || [];
            for (let i = 0; i < list.length; i++) {
                // process messages with single recipient with alias
                if ((!(_.isEmpty(list[i].mail_to_alias))) && (list[i].mail_to.match(/\[[^\]]*]/g)==null)) {
                    list[i].mail_to = '[{"mail_to": "'+Object.keys(list[i].mail_to_alias)+'", "mail_to_alias": "'+Object.values(list[i].mail_to_alias)+'"}]';
                }
                list[i].timestamp = this.format_date(list[i].timestamp,datetime_format,false);
                list[i].first_attempt = this.format_date(list[i].first_attempt,datetime_format,false);
                list[i].last_attempt = this.format_date(list[i].last_attempt,datetime_format,false);
            }
            return list;
        },
        loadEmails(refresh,processing,stats_check) {
            var request_id = (this.emails_request_seq || 0) + 1;
            this.emails_request_seq = request_id;
            // Only user pager navigation or the post-parse reload may suppress
            // the filter-change flag; regular filter changes must keep it.
            var page_switch = this.page_switch_load === true;
            this.page_switch_load = false;
            var suppress_filters_changed = stats_check === true || page_switch;

            fetch(base_url4, {cache: 'no-store'}).then(function (response) {
                return response.json();
            })
            .then((res) => {
                if (request_id !== this.emails_request_seq) {
                    return;
                }
                if (res['processing']) {
                    if (!window.app.processing && window.app.should_block_processing()) {
                        if (this.localeData.notie.twenty_seven == undefined) {
                            text = this.fallbackLocaleData.notie.twenty_seven
                        } else {
                            text = this.localeData.notie.twenty_seven
                        }
                        window.app.set_processing(true);
                        notie.alert({type: 'info', text: text, time: 5});

                    }
                    setTimeout(() => window.app.loadEmails(refresh,window.app.processing, stats_check), 1000);
                } else {
                    if (window.app.processing) {
                        notie.hideAlerts();
                        window.app.set_processing(false);
                        if ($('#mail-modal').modal('is active')) {
                            $('#mail-modal').modal('hide all');
                            setTimeout(() => {
                                window.app.email_modal_appearance('fade');
                            }, 1000);
                        }
                    }

                    this.check_date_lt();

                    // check if search_error clear search text
                    if (this.search_error) {
                        this.search = "";
                        this.search_error = false;
                    }

                    // show loading modal on emails load
                    if (refresh) {
                        $('#main-wrapper').hide();
                        if (!(this.loading)) {
                            this.toggleLoading(true);
                        }
                    }

                    // load saved sort
                    this.loadSort();

                    var url = this.get_emails_url(this.page, this.settings.page_limit);

                    if (this.path_page == 2) {
                        element = $('#emails-list')[0];

                        return fetch(url, {cache: 'no-store'}).then((response) => {
                            window.app.handleAuthResponse(response);
                            return response.json();
                        }).then((res) => {
                                if (request_id !== this.emails_request_seq) {
                                    return;
                                }
                                if (res && res.error) {
                                    throw new Error(res.error);
                                }
                                this.emails_render_nonce += 1;
                                this.emails = this.prepare_emails(res['result']);

                                this.page_count = res['total_pages'];
                                this.count = res['count'];
                                var stored_parse_count = parseInt(window.localStorage['stats_last_parse_count'], 10);
                                if (this.first_emails_load) {
                                    this.first_emails_load = false;
                                    if (!stats_check) {
                                        if (!isNaN(stored_parse_count) && this.count - stored_parse_count > 8) {
                                            // Enough new data since the last parse: invalidate chart caches
                                            // (overall only if its hour-long cache expired)
                                            this.refresh_stats_after_parse_when_ready(this.charts_to_refresh_after_new_rows());
                                        } else {
                                            // Full reload without enough new data (or no baseline yet):
                                            // keep cached filtered charts
                                            suppress_filters_changed = true;
                                        }
                                    }
                                    // Saved/URL filter restoration is finished
                                    this.restoring_filters = false;
                                }
                                window.localStorage['stats_last_parse_count'] = String(this.count);
                                if (stats_check) {
                                    this.apply_pending_stats_refresh();
                                }

                                var hide_delay = (this.settings.resizable && !this.is_mobile) ? 800 : 0;
                                this.toggleLoading(false, false, hide_delay);
                                // check for updates
                                this.updateCheck();
                                this.maybe_show_donate();

                                // add advanced gui features
                                this.$nextTick(function () {
                                    $found_table = $('.emails-list');
                                    thead = $found_table.find('thead');
                                    window.app.apply_column_order($found_table);

                                    // if no results don't show table and show notification
                                    this.check_nothing_found(this.count,$found_table,false);

                                    if (refresh) {
                                        this.align_emails_table_top();
                                        // internal refresh: don't invalidate cached filtered stats
                                        window.app.setDuration(suppress_filters_changed ? false : undefined);
                                    } else {
                                        // set timestamp_gt if saving filters is off and refresh is false
                                        window.app.setDuration(suppress_filters_changed ? false : undefined);
                                    }
                                    // style selected column for sort
                                    $found_table.find('#'+this.order).removeClass().addClass(this.order_dir);
                                    // if no results don't process empty table
                                    if (this.count != 0) {
                                        // add on row click title
                                        if (this.localeData.tips.five == undefined) {
                                            text = this.fallbackLocaleData.tips.five
                                        } else {
                                            text = this.localeData.tips.five
                                        }
                                        $found_table.find('tbody tr').attr('title', text);

                                        // bind sort to table headers
                                        $('.emails-list th:not(#refresh-button)').one('click',function(){
                                            window.app.callSort(this);
                                        });
                                        
                                        // add sticky table header
                                        if (this.settings.sticky) {
                                            thead.first().css({'top': 0, 'position':'sticky', 'z-index': 1, 'background':'inherit' })/*.addClass('sticky-visible')*/;
                                            // add show/hide sticky header button 
                                            //if (window.matchMedia('(max-width: 767px)').matches)
                                            if (window.app.is_mobile)
                                            {
                                                window.app.checkButtonArrow(thead);
                                            } else {
                                                thead.find('.hide-sticky-header-button').remove();
                                                thead.css('top', 0);
                                                thead.removeData('header-collapsed');
                                            }
                                        } else {
                                            thead.find('.hide-sticky-header-button').remove();
                                            thead.css('top', 0);
                                            thead.removeData('header-collapsed');
                                        }

                                        if (this.settings.resizable && !this.is_mobile) {
                                            // add class resizable
                                            $found_table.addClass('resizable');
                                            if (!this.resizableTableReady($found_table)) {
                                                this.callResizableTableColumns($found_table);
                                            }
                                            if (this.localeData.user_settings.resizable_title_tip == undefined) {
                                                text = this.fallbackLocaleData.user_settings.resizable_title_tip
                                            } else {
                                                text = this.localeData.user_settings.resizable_title_tip
                                            }
                                        } else {
                                            // cleanup if colResizable() was called earlier
                                            this.disableResizableTableColumns($found_table);
                                            if (this.localeData.user_settings.columns_title_tip == undefined) {
                                                text = this.fallbackLocaleData.user_settings.columns_title_tip
                                            } else {
                                                text = this.localeData.user_settings.columns_title_tip
                                            }
                                        }

                                        // the header hint is shown whether or not resizing is enabled
                                        var hidden_names = this.hideable_columns()
                                            .filter((column) => this.is_column_hidden(column.id))
                                            .map((column) => this.column_label(column.label));
                                        if (hidden_names.length > 0) {
                                            var hidden_title = this.localeData.user_settings.hidden_columns_title !== undefined ? this.localeData.user_settings.hidden_columns_title : this.fallbackLocaleData.user_settings.hidden_columns_title;
                                            text += ' ' + hidden_title + ' ' + hidden_names.join(', ');
                                        }
                                        thead.find('th').attr('title', text);

                                        // whole-header binding also covers mobile long-touch
                                        window.app.bind_columns_menu_handlers(thead);
                                    }

                                    // styling of statuses and status filter dropdown
                                    if (!$found_table.find('td.status').hasClass('styled')) {
                                        $found_table.find('td.status:contains("deferred")').addClass('styled')/*.prepend(this.settings.status_icon['deferred'])*/;
                                        $found_table.find('td.status:contains("sent")').addClass('styled')/*.prepend(this.settings.status_icon['sent'])*/;
                                        $found_table.find('td.status:contains("reject")').addClass('styled')/*.prepend(this.settings.status_icon['reject'])*/;
                                        $found_table.find('td.status:contains("bounced")').addClass('styled')/*.prepend(this.settings.status_icon['bounced'])*/;
                                        $found_table.find('td.status:contains("multiple")').addClass('styled')/*.prepend(this.settings.status_icon['multiple'])*/;
                                        $found_table.find('td.status:contains("unknown")').addClass('styled')/*.prepend(this.settings.status_icon['unknown'])*/;
                                    }

                                    if (this.settings.colored) {
                                        for (let x in this.settings.status_color) {
                                            var color = this.settings.status_color[x];
                                            if (this.settings.dark) {
                                                color = x != 'NOFILTER'
                                                    ? this.shadeColor(color,-40)
                                                    : this.settings.status_color.NOFILTER_dark;
                                            }
                                            $found_table.find('td.status:contains("'+x+'")').closest('tr').css('background-color',color);
                                        }
                                    }
                                    // styling sorted column
                                    var sort_column = thead.find('th.asc, th.desc');
                                    sort_column.css('background-color', window.app.settings.status_color['sorted']);
                                    $('.emails-list tr:nth-child(n) td:nth-child('+(sort_column.index()+1)+')').each(function(i, obj) {
                                        $(obj).css('background-color',window.app.settings.status_color['sorted']);
                                    });

                                    // add filter links to table cells
                                    this.addFilterLink($found_table);

                                    // set min date based on housekeeping_days
                                    var min_date=new Date();
                                    if (housekeeping_days != 0) {
                                        min_date.setDate(min_date.getDate()-housekeeping_days);
                                    } else {
                                        min_date = undefined;
                                    }

                                    // samoilov add calendar date picker fields
                                    $('#rangestart').calendar({
                                      onChange: function(date, text, mode) {
                                          // fomat date to iso8601
                                          window.app.date_filter__gt = text;
                                      },
                                      text: this.localeData.calendar,
                                      endCalendar: $('#rangeend'),
                                      monthFirst: false,
                                      minDate: min_date,
                                      maxDate: new Date(Date.now()),
                                      formatter: {
                                        cellTime: 'H:mm',
                                        datetime: datetime_format
                                      }
                                    });
                                    $('#rangeend').calendar({
                                      onChange: function(date, text, mode) {
                                          // fomat date to iso8601
                                          window.app.date_filter__lt = text;
                                      },
                                      text: this.localeData.calendar,
                                      startCalendar: $('#rangestart'),
                                      monthFirst: false,
                                      minDate: min_date,
                                      maxDate: new Date(Date.now()),
                                      formatter: {
                                        cellTime: 'H:mm',
                                        datetime: datetime_format
                                      }
                                    });
                                    // set dark mode
                                    this.setDark($found_table);
                                    this.filters_changed = false;
                                });
                            this.updateCheck();
                        }).catch((res) => {
                            if (request_id !== this.emails_request_seq) {
                                return;
                            }
                            console.error('Error:', res);
                            this.restoring_filters = false;
                            if (stats_check) {
                                this.stats_refresh_pending = false;
                            }
                            if (this.path_page == 2) {
                                this.toggleLoading(false);
                                this.filters_changed = false;
                                this.waitForElm('#emails-list').then((elm) => {
                                    window.app.additional_styling(elm);
                                    window.app.check_nothing_found(this.count,$(elm),true);
                                })
                            }
                        });
                    }
                }
            })
            


            if (this.path_page == 1) {
                this.toggleLoading(false);
                
                this.waitForElm('#auth-list').then((elm) => {
                    window.app.additional_styling(elm);
                    this.loadAccounts();
                })
            }

            if (this.path_page == 0) {
                this.toggleLoading(false);
                window.app.additional_styling();
            }

        },
        auth() {
            window.location = path_prefix+'/auth';
        },
        async copy_donation_to_clipboard() {
            try {                
                if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(this.donation_receive);
                    document.execCommand("copy", this.donation_receive);
                    if (this.localeData.notie.thirty == undefined) {
                        text = this.fallbackLocaleData.notie.thirty
                    } else {
                        text = this.localeData.notie.thirty
                    }
                    notie.alert({type: 'success', text: text, time: 3});

                }
                else {
                    if (this.localeData.notie.twenty_nine == undefined) {
                        text = this.fallbackLocaleData.notie.twenty_nine
                    } else {
                        text = this.localeData.notie.twenty_nine
                    }
                    notie.alert({type: 'warning', text: text, time: 5});
                }
                $('#ton_address_placeholder input').select();
            }
            catch (err) {
                console.error(err)
            }
        },
        show_donation() {
            $('#ton_address_placeholder input').val(this.donation_receive);
            $('#ton_address_placeholder').show();
        },
        emails_back() {
            window.location = path_prefix+'/emails';
        },
        additional_styling(element){

            //this.notieMessages ();

            this.$nextTick(function () {
                // set dark mode
                this.setDark($(element));
                $(element).show();
                this.updateCheck();
                this.maybe_show_donate();
            });
            
        },
        handleAuthResponse(response) {
            if (response.status === 401 || response.redirected) {
                this.forceLogout();
                throw new Error('unauthorized');
            }
            return response;
        },
        forceLogout() {
            if (this.force_logout_started) {
                return;
            }
            this.force_logout_started = true;
            try {
                window.localStorage.clear();
                window.sessionStorage.clear();
            } catch (e) {
                // ignore storage access errors
            }
            this.clear_cookies();
            window.location = path_prefix + '/logout';
        },
        logout() {
            // keep locale and mode settings
            var localeData = localStorage.getItem('localeData');
            var fallbackLocaleData = localStorage.getItem('fallbackLocaleData');
            var locale = localStorage.getItem('locale');
            var dark = localStorage.getItem('dark');
            var hidden_settings_tips = localStorage.getItem('hidden_settings_tips');
            var hidden_stats = localStorage.getItem('hidden_stats');
            var hidden_columns = localStorage.getItem('hidden_columns');
            var column_order = localStorage.getItem('column_order');
            var autorefresh_paused = localStorage.getItem('autorefresh_paused');
            var donate_modal_last_shown = localStorage.getItem('donate_modal_last_shown');
            localStorage.clear();
            localStorage.setItem('localeData',localeData);
            localStorage.setItem('fallbackLocaleData',fallbackLocaleData);
            localStorage.setItem('locale',locale);
            localStorage.setItem('dark',dark);
            localStorage.setItem('hidden_settings_tips',hidden_settings_tips);
            localStorage.setItem('hidden_stats',hidden_stats);
            if (hidden_columns !== null) {
                localStorage.setItem('hidden_columns',hidden_columns);
            }
            if (column_order !== null) {
                localStorage.setItem('column_order',column_order);
            }
            if (autorefresh_paused !== null) {
                localStorage.setItem('autorefresh_paused',autorefresh_paused);
            }
            if (donate_modal_last_shown !== null) {
                localStorage.setItem('donate_modal_last_shown',donate_modal_last_shown);
            }

            // clear stats
            this.clear_cookies('filtered_pie');
            this.clear_cookies('filtered_pie_created');
            this.clear_cookies('filtered_top_senders');
            this.clear_cookies('filtered_top_senders_created');
            this.clear_cookies('filtered_top_recipients');
            this.clear_cookies('filtered_top_recipients_created');

            window.location = path_prefix+'/logout';

        },
        toggle_password(field) {
            this[field] = !this[field];
        },
        show_acc_modal(a,index,type) {
            this.edit_type = type;
            this.password = '';
            this.password2 = '';
            this.show_password = false;
            this.show_password2 = false;

            modal = $('#acc-modal');

            if (this.edit_type) {
                this.acc = a[index];
                this.index = index; 
            } else {
                this.acc = '';
                this.index = '';    
            }

            modal.modal({
                onHidden: function () {
                    //$('body').removeClass('scrolling');
                },
                    closable: true,
                    inverted: false,
                    blurring: this.settings.blurring
                }).modal('show');
            window.app.validation(false);
        },
        getStatusIcon(m,index) {
            if (m[index] !== undefined) {
                mail_obj = JSON.parse(JSON.stringify(m[index]))
                return this.settings.status_icon[mail_obj.status.code]
            }
        },
        getTLSIcon(m,index) {
            if (window.app.localeData.emails_list.status_tls == undefined) {
                    text_tls = window.app.fallbackLocaleData.emails_list.status_tls
                } else {
                    text_tls = window.app.localeData.emails_list.status_tls
            }
            if (window.app.localeData.emails_list.status_notls == undefined) {
                    text_no_tls = window.app.fallbackLocaleData.emails_list.status_notls
                } else {
                    text_no_tls = window.app.localeData.emails_list.status_notls
            }
            var found = false;
            if (m[index] !== undefined) {
                mail_obj = JSON.parse(JSON.stringify(m[index]))
                mail_obj.lines.forEach(element => {
                    if (element['message'].indexOf("TLS") >=0) {
                        found = true
                    }
                });
            }

            return found ? [text_tls,window.app.settings.status_icon['tls']] : [text_no_tls,window.app.settings.status_icon['no_tls']]
        },
        reverse_transition(transition) {
            var reversed = {
                'fade left': 'fade right',
                'fade right': 'fade left',
                'fade up': 'fade down',
                'fade down': 'fade up'
            };
            return reversed[transition] || transition;
        },
        email_modal_appearance(transition) {

            if ($('#mail-modal').modal('is active')) {
                $('#mail-modal').modal('hide all');
            }

            $('#mail-modal').modal({
            onHide: function (e) {
                // for no swipe dimmer blinking

                if (e.prop('nodeName') != 'DIV') {
                    $('#app > div.ui.dimmer.modals').removeClass('visible');
                    $('#app > div.ui.dimmer.modals').removeClass('active');
                    $('#app > div.ui.dimmer.modals').removeClass('hidden');
                    setTimeout(() => $('#app > div.ui.dimmer.modals').hide(), 1000);
                }
            },
            onHidden: function () {
                // fix of loading modal appears on top instead of centered
                $('body').removeClass('scrolling');
                this.swiped = false;
                window.app.arrowKeyUnBind();
            },
            onShow: function () {
                //$('#mail-modal').addClass('scrolling');
            },
            onVisible: function () {
                // fix of mail-modal appears on top instead of centered
                $('#mail-modal').addClass('scrolling');
                // for no swipe dimmer blinking
                $('body').removeClass('dimmed');
                $('body').removeClass('scrolling');
                window.app.arrowKeyBind($(this)[0]);
                window.app.swipeBind($(this)[0]);
                // move to the top of modal content
                $('#mail-modal').find('.scrolling.content')[0].scrollTo({top: 0, behavior: 'smooth'});
            },
            closable: true,
            inverted: false,
            blurring: window.app.settings.blurring,
            centered: true,
            transition: transition,
            duration: 300,
            //dimmerSettings: { opacity: 0.3 }
            }).modal('show');
        },
        show_email_modal(m,index,key,transition) {

            /*console.log(key)
            console.log(index)*/

            if (index < 0 || index >= m.length) {
                if (index < 0) {
                    this.change_modal_page(this.page - 1, key, transition, true);
                } else {
                    this.change_modal_page(this.page + 1, key, transition, false);
                }
                return;
            }

            this.msg = m[index];
            this.index = index;
            this.msg_length = m.length;

            this.email_modal_appearance(transition);


            // fix of fomantic ui scrolling appear on the many related log lines modals
            //$('body').addClass('scrolling');
            // apply styling to modal
            this.$nextTick(function () {

                // for dimmer blurring apply after modal show
                if (window.app.settings.blurring) {
                    $('body').addClass('blurring');
                }
                
                object = $('#email-metadata #mail_to_details')
                // Rebuild from the current message so manual recipient rendering never goes stale.
                object.empty();
                var mailto_value = $('<span>').text(window.app.msg.mail_to);
                object.append(mailto_value);
                if (window.app.multiple_check(mailto_value) !== null) {
                    window.app.multiple_process_view(window.app.multiple_check(mailto_value), mailto_value,1,'top left')
                }
                window.app.multiple_status_localize($('#email-metadata code'));

                // The status <td> is reused by Vue between modals, so its inline
                // background must be reset explicitly to avoid a stale color.
                var status_cell = $('#email-metadata #status_code').parent();
                var multiple_status = $('#email-metadata .recipient-status-list').length > 0;
                if (!status_cell.length) {
                    status_cell = $('#email-metadata .recipient-status-list').closest('td');
                }

                if (this.settings.colored) {
                    var brightness = this.settings.dark ? -40 : 0;
                    var status_colors = this.settings.status_color || {};
                    var status_color = function (code) {
                        var color = status_colors[code];
                        return color ? window.app.shadeColor(color, brightness) : '';
                    };
                    if (multiple_status) {
                        // Multiple recipients: keep the cell neutral and color each detailed status
                        status_cell.css('background-color','inherit');
                        $('#email-metadata .recipient-status-code').each(function () {
                            var code = $(this).attr('data-status-code') || $(this).text().trim();
                            $(this).closest('.recipient-status').css('background-color', status_color(code) || 'inherit');
                        });
                    } else {
                        status_cell.css('background-color', status_color(m[index].status.code));
                    }
                    $('#mail-modal .header').css('background-color',status_color(m[index].status.code));


                } else {
                    // change to inherit due to dark mode changes
                    status_cell.css('background-color','inherit');
                    $('#mail-modal .header').css('background-color','inherit');
                    $('#email-metadata .recipient-status').css('background-color','inherit');
                }

                // status localize
                $('#email-metadata #status_code').text(window.app.status_localize($('#email-metadata #status_code'),0))
                window.app.bind_modal_filter_links();
            });
        },
        change_modal_page(target_page, key, transition, open_last) {
            if (this.modal_page_loading) {
                return;
            }
            target_page = parseInt(target_page, 10);
            if (!target_page || target_page < 1 || target_page > this.page_count) {
                return;
            }
            if (target_page === this.page) {
                if (this.emails.length > 0) {
                    var same_page_index = open_last ? this.emails.length - 1 : 0;
                    this.show_email_modal(this.emails, same_page_index, key, transition);
                }
                return;
            }
            this.modal_page_loading = true;
            // Fade the outgoing email out opposite to the incoming page switch
            // (e.g. left click exits right) while the loading modal appears.
            if ($('#mail-modal').modal('is active')) {
                $('#mail-modal').modal({transition: this.reverse_transition(transition)}).modal('hide all');
            }
            // Show the page-load modal without hiding the page so the background
            // email table keeps its coloring, dark mode and blur.
            this.show_modal_page_loader();
            var url = this.get_emails_url(target_page, this.settings.page_limit);
            fetch(url, {cache: 'no-store'}).then((response) => {
                window.app.handleAuthResponse(response);
                return response.json();
            }).then((res) => {
                var list = this.prepare_emails(res['result']);
                if (list.length === 0) {
                    this.hide_modal_page_loader();
                    if (this.emails.length) {
                        this.show_email_modal(this.emails, this.index, '', 'fade');
                    }
                    this.modal_page_loading = false;
                    return;
                }
                // The target page is already loaded here, so skip the page watcher reload.
                this.page_reset = true;
                this.page = target_page;
                this.emails_request_seq = (this.emails_request_seq || 0) + 1;
                this.emails_render_nonce += 1;
                this.emails = list;
                this.page_count = res['total_pages'];
                this.count = res['count'];
                var index = open_last ? list.length - 1 : 0;
                this.$nextTick(() => {
                    this.page_reset = false;
                    this.apply_emails_table_styles();
                    this.setDark($('#emails-list'));
                    this.show_email_modal(list, index, key, transition);
                    this.hide_modal_page_loader();
                    this.modal_page_loading = false;
                });
            }).catch(() => {
                this.hide_modal_page_loader();
                if (this.emails.length) {
                    this.show_email_modal(this.emails, this.index, '', 'fade');
                }
                this.modal_page_loading = false;
            });
        },
        scroll_to_emails_table_top(instant) {
            var $found_table = $('.emails-list');
            if (!$found_table.length) {
                return;
            }
            var thead = $found_table.find('thead');
            var anchor = thead[0] || $found_table[0];
            var yOffset = 0;
            if (this.is_mobile && $found_table.find('td:first').length > 0) {
                anchor = $found_table.find('td:first')[0];
                var $sticky_button = thead.find('.hide-sticky-header-button');
                var header_height;
                if (thead.hasClass('header-collapsed') && $sticky_button.length) {
                    // collapsed: only the button is visible above the first row
                    header_height = $sticky_button.outerHeight() || 0;
                } else {
                    // expanded: the whole header (row + button) is visible
                    header_height = thead.outerHeight() || thead.height() || 0;
                }
                // include the actual gap between the header and the first row
                var thead_rect = thead[0] ? thead[0].getBoundingClientRect() : null;
                var row_rect = anchor.getBoundingClientRect();
                var header_gap = thead_rect ? Math.max(row_rect.top - thead_rect.bottom, 0) : 0;
                yOffset = -(header_height + header_gap);
            }
            if (anchor) {
                var y = anchor.getBoundingClientRect().top + window.pageYOffset + yOffset;
                window.scrollTo({top: y, behavior: instant ? 'auto' : 'smooth'});
            }
            this.pending_header_alignment = !!(this.settings.resizable && !this.is_mobile);
        },
        align_emails_table_top() {
            this.scroll_to_emails_table_top(false);
            if (!this.is_mobile) {
                return;
            }
            // Charts above the table load asynchronously and change the page
            // height; re-align after their wrapper height settles.
            var wrapper = document.getElementById('charts-wrapper');
            if (!wrapper || !$(wrapper).is(':visible') || typeof ResizeObserver === 'undefined') {
                return;
            }
            if (this.mobile_align_observer) {
                this.mobile_align_observer.disconnect();
            }
            var self = this;
            var timer = null;
            this.mobile_align_observer = new ResizeObserver(function() {
                clearTimeout(timer);
                timer = setTimeout(function() {
                    self.scroll_to_emails_table_top(true);
                }, 150);
            });
            this.mobile_align_observer.observe(wrapper);
            setTimeout(function() {
                if (self.mobile_align_observer) {
                    self.mobile_align_observer.disconnect();
                    self.mobile_align_observer = null;
                }
            }, 4000);
        },
        show_first_email() {
            this.change_modal_page(1, 'home', 'fade right', false);
        },
        show_last_email() {
            this.change_modal_page(this.page_count, 'end', 'fade left', true);
        },
        restyle_emails_after_columns_change() {
            this.$nextTick(() => {
                var $found_table = $('.emails-list');
                if (!$found_table.length) {
                    return;
                }
                this.apply_emails_table_styles();
                this.setDark($found_table);
            });
        },
        apply_emails_table_styles() {
            var $found_table = $('.emails-list');
            var thead = $found_table.find('thead');
            this.apply_column_order($found_table);

            $found_table.find('#'+this.order).removeClass().addClass(this.order_dir);

            if (this.count != 0) {
                var text;
                if (this.localeData.tips.five == undefined) {
                    text = this.fallbackLocaleData.tips.five;
                } else {
                    text = this.localeData.tips.five;
                }
                $found_table.find('tbody tr').attr('title', text);

                $('.emails-list th:not(#refresh-button)').one('click', function () {
                    window.app.callSort(this);
                });
            }

            if (!$found_table.find('td.status').hasClass('styled')) {
                $found_table.find('td.status:contains("deferred")').addClass('styled');
                $found_table.find('td.status:contains("sent")').addClass('styled');
                $found_table.find('td.status:contains("reject")').addClass('styled');
                $found_table.find('td.status:contains("bounced")').addClass('styled');
                $found_table.find('td.status:contains("multiple")').addClass('styled');
                $found_table.find('td.status:contains("unknown")').addClass('styled');
            }

            if (this.settings.colored) {
                for (let x in this.settings.status_color) {
                    var color = this.settings.status_color[x];
                    if (this.settings.dark) {
                        color = x != 'NOFILTER'
                            ? this.shadeColor(color,-40)
                            : this.settings.status_color.NOFILTER_dark;
                    }
                    $found_table.find('td.status:contains("'+x+'")').closest('tr').css('background-color',color);
                }
            }

            var sort_column = thead.find('th.asc, th.desc');
            sort_column.css('background-color', this.settings.status_color['sorted']);
            $('.emails-list tr:nth-child(n) td:nth-child('+(sort_column.index()+1)+')').each(function (i, obj) {
                $(obj).css('background-color', window.app.settings.status_color['sorted']);
            });

            if (this.settings.resizable && !this.is_mobile) {
                $found_table.addClass('resizable');
                if (!this.resizableTableReady($found_table)) {
                    this.callResizableTableColumns($found_table);
                }
            } else {
                this.disableResizableTableColumns($found_table);
            }

            // whole-header binding also covers mobile long-touch
            this.bind_columns_menu_handlers(thead);

            this.addFilterLink($found_table);
        },
        settings_saved(val) {
            this.onSettingsUpdated(val);
            if (this.localeData.notie.two == undefined) {
                text = this.fallbackLocaleData.notie.two
            } else {
                text = this.localeData.notie.two
            }
            notie.alert({type: 'success', text: text });
        },
        settings_loaded(val) {
            this.onSettingsUpdated(val);
            //notie.alert({type: 'info', text: `User settings are loaded from Local Storage`, time: 2})
        },
        saveFilters() {
            window.localStorage['saved_filters.isEqual']=this.isEqual;
            window.localStorage['saved_filters.search']=this.search;
            window.localStorage['saved_filters.status_filter']=this.status_filter;
            window.localStorage['saved_filters.search_by']=this.search_by;
            window.localStorage['saved_filters.text_filters']=JSON.stringify(this.text_filters || []);
            window.localStorage['saved_filters.date_filter__gt']=this.date_filter__gt;
            window.localStorage['saved_filters.date_filter__lt']=this.date_filter__lt;
        },
        saveSort() {
            window.localStorage['order']=this.order;
            window.localStorage['order_dir']=this.order_dir;
        },
        loadSort() {            
            if ('order_dir' in window.localStorage) {
                this.order_dir = window.localStorage['order_dir'];
            }
            if ('order' in window.localStorage) {
                this.order = window.localStorage['order'];
            }
        },
        loadFilters() {
            // Restoring persisted filters is not a user filter change
            this.restoring_filters = true;
            if ('saved_filters.isEqual' in window.localStorage) {
                // convert string to  boolean
                this.isEqual = (window.localStorage['saved_filters.isEqual'] === 'true');
            }
            if ('saved_filters.search' in window.localStorage) {
                this.search = window.localStorage['saved_filters.search'];
            }
            if ('saved_filters.status_filter' in window.localStorage) {
                var saved_status = window.localStorage['saved_filters.status_filter'];
                this.status_filter = this.normalize_status_filter(saved_status);
            }
            if ('saved_filters.search_by' in window.localStorage) {
                this.search_by = window.localStorage['saved_filters.search_by'];
            }
            if ('saved_filters.text_filters' in window.localStorage) {
                try {
                    var saved_text_filters = JSON.parse(window.localStorage['saved_filters.text_filters']);
                    if (Array.isArray(saved_text_filters)) {
                        this.text_filters = saved_text_filters.slice(0, 4).map((rule) => ({
                            field: rule.field,
                            value: rule.value,
                            equal: rule.equal !== false && rule.equal !== 'false',
                            mode: rule.mode === 'or' ? 'or' : 'and',
                            enabled: rule.enabled !== false && rule.enabled !== 'false',
                            _key: this.new_text_filter_key()
                        }));
                    }
                } catch (e) {
                    this.text_filters = [];
                }
            }
            if ('saved_filters.date_filter__gt' in window.localStorage) {
                if (window.localStorage['saved_filters.date_filter__gt'] == 'Invalid date') {
                     window.localStorage.setItem("saved_filters.date_filter__gt", '');
                }
                this.date_filter__gt = window.localStorage['saved_filters.date_filter__gt'];
            }
            if ('saved_filters.date_filter__lt' in window.localStorage) {
                if (window.localStorage['saved_filters.date_filter__lt'] == 'Invalid date') {
                     window.localStorage.setItem("saved_filters.date_filter__lt", '');
                }
                this.date_filter__lt = window.localStorage['saved_filters.date_filter__lt'];
            }

            if ((this.search !== "") || (this.text_filters || []).length > 0 || (this.status_filter !=="NOFILTER") || (this.search_by !=="id") || (this.date_filter__gt !=="") || (this.date_filter__lt !=="")) {
                //notie.alert({type: 'warning', text: 'Saved filters are loaded successfully'});
                if (this.localeData.notie.three == undefined) {
                    text = this.fallbackLocaleData.notie.three
                } else {
                    text = this.localeData.notie.three
                }
                notie.alert({type: 'warning', text: text});
            }
        },
        resetFilters() {
            this.search = "";
            this.isEqual = true;
            this.status_filter = "NOFILTER";
            this.status_menu_open = false;
            this.search_by = "id";
            this.text_filters = [];
            // change start date based on saving filters option?
            if (this.settings.filters) {
                // don't clearup date_filter__gt for optimization purposes! show warning!
                //this.date_filter__gt = "";
                if (this.localeData.notie.twenty_one == undefined) {
                    text = this.fallbackLocaleData.notie.twenty_one
                } else {
                    text = this.localeData.notie.twenty_one
                }
                notie.alert({type: 'warning', text: text, time: 10 });

            } else {
                this.setDuration();
            }
            this.date_filter__lt = "";
            if (this.localeData.notie.four == undefined) {
                text = this.fallbackLocaleData.notie.four
            } else {
                text = this.localeData.notie.four
            }
            this.reset_page();
            this.debounce_emails(true);
        },
        saveCurPage() {
            window.localStorage['cur_page']=this.page;
        },
        sync_filter_settings_to_local() {
            var local = this.$refs.localSettings;
            if (local && local.settings) {
                local.settings.filters = this.settings.filters;
                local.settings.default_period = this.settings.default_period;
                local.settings.default_period_processed = this.settings.default_period_processed;
            }
        },
        persist_filter_settings() {
            window.localStorage.filters = this.settings.filters;
            window.localStorage.default_period = this.settings.default_period;
            this.sync_filter_settings_to_local();
        },
        clear_saved_filters() {
            [
                'saved_filters.isEqual',
                'saved_filters.search',
                'saved_filters.status_filter',
                'saved_filters.search_by',
                'saved_filters.date_filter__gt',
                'saved_filters.date_filter__lt',
                'saved_filters.text_filters'
            ].forEach(function (key) {
                window.localStorage.removeItem(key);
            });
        },
        update_default_period_label() {
            this.settings.default_period_processed = this.ConvertSeconds(this.settings.default_period * 60, false);
            this.sync_filter_settings_to_local();
        },
        apply_default_period() {
            this.update_default_period_label();
            window.localStorage.default_period = this.settings.default_period;
            if (!this.settings.filters) {
                this.setDuration();
                this.reset_page();
                this.debounce_emails(true);
            }
        },
        save_filters_changed() {
            this.$nextTick(() => {
                this.persist_filter_settings();
                if (this.settings.filters) {
                    this.saveFilters();
                } else {
                    this.clear_saved_filters();
                    this.setDuration();
                }
                this.reset_page();
                this.debounce_emails(true);
            });
        },
        setDuration(mark_filters_changed) {
            var self = this;
            this.$nextTick(function () {
                if (!(self.settings.filters)) {
                    var startdate = new Date(new Date(Date.now()) - self.settings.default_period * 60000/* - tzoffset*/);
                    startdate = self.format_date(startdate,datetime_format,true);
                    self.date_filter__gt = startdate;
                    if (mark_filters_changed === false) {
                        // Internal page-switch refresh: keep already-rendered
                        // filtered stats cached instead of treating it as a filter change.
                        self.$nextTick(function () {
                            self.filters_changed = false;
                        });
                    }
                }
            });
        },
        setDark(table) {
            this.$nextTick(function () {
                document.documentElement.classList.remove('dark-init');
                $('#app').toggleClass('blur-enabled', !!(this.settings && this.settings.blurring));
                if ('dark' in window.localStorage) {
                    if (window.localStorage['dark'] === 'true') {
                        $('#app').addClass('dark');
                        $('#user-settings-wrapper').addClass('inverted');
                        $('#user-settings-wrapper > div').addClass('inverted');
                        $('#tips > div').addClass('inverted');
                        $('#filters-wrapper').addClass('inverted');
                        $('#charts-wrapper').addClass('inverted');
                        if (table) {
                            table.addClass('inverted');
                        }
                        if (($("div.logo.login").length > 0) || ($('.api_error_container').length > 0)) {
                            this.waitForElm('#login-form-wrapper').then((elm) => {
                                $(elm).addClass('inverted');
                            });
                            this.waitForElm('#footer').then((elm) => {
                                $(elm).addClass('inverted');
                            });
                            this.waitForElm('.api_error_container').then((elm) => {
                                $(elm).addClass('inverted');
                            });
                            this.waitForElm('#donate > div').then((elm) => {
                                $(elm).addClass('inverted');
                            });
                        } else {
                            $('#donate > div').addClass('inverted');
                            $('#footer').addClass('inverted');
                        }
                    } else {
                        $('#app').removeClass('dark');
                        $('#user-settings-wrapper').removeClass('inverted');
                        $('#user-settings-wrapper > div').removeClass('inverted');
                        $('#tips > div').removeClass('inverted');
                        $('#donate > div').removeClass('inverted');
                        $('#filters-wrapper').removeClass('inverted');
                        $('#charts-wrapper').removeClass('inverted');
                        if (table) {
                            table.removeClass('inverted');
                        }
                        $('#footer').removeClass('inverted');
                    }
                }
            })
        },
        loadCurPage() {
            if (this.path_page !== 2) return;
            if ('cur_page' in window.localStorage) {
                this.page = Number.parseInt(window.localStorage['cur_page']);
            }
        },
        onSettingsUpdated(val) {

            let v = JSON.parse(JSON.stringify(val));
            v.page_limit = Number.parseInt(v.page_limit);
            v.default_period = Number.parseInt(v.default_period);


            let updatePage = (v.default_period !== Number.parseInt(this.settings.default_period) || v.page_limit !== Number.parseInt(this.settings.page_limit) /*|| v.marquee !== this.settings.marquee || v.dark !== this.settings.dark*/ || v.colored !== this.settings.colored || v.sticky !== this.settings.sticky || v.resizable !== this.settings.resizable || v.locale !== this.settings.locale || v.filters !== this.settings.filters);
            

            let reload = false;

            // if locale has changed we need to remove localeData from localStorage
            if ((this.settings.locale !== window.localStorage['locale']) && (this.settings.locale !== undefined)) {
                window.localStorage.removeItem('localeData');
                // load current locale data
                this.settings.locale = v.locale;
                this.loadLocaleMessages();
                reload = true;
            }

            // fix for multiple_process_view popup invert set
            if (this.settings.dark !== undefined) {
                if (v.dark !== this.settings.dark) {
                    $("#settings-modal").modal({
                        onHidden: function () {
                            window.app.toggleLoading(true);
                            $("#settings-modal").hide();
                            location.reload();
                        }
                    }).modal("hide all");
                    //this.toggleLoading(true);
                    //location.reload();
                }
            }

            this.settings = v;
            $('#app').toggleClass('blur-enabled', !!v.blurring);
            if (this.localeData && this.localeData.user_settings) {
                this.settings.default_period_processed = this.ConvertSeconds(this.settings.default_period * 60, false);
            }
            this.loaded_settings = true;


            if (this.path_page != 1) { // in user edit menu changing gui settings cause infinite loading circle if no such check
                if (updatePage) {
                    // reset date filter after save filters is switched on
                    if (this.settings.filters) {
                        // don't clearup date_filter__gt for optimization purposes! show warning!
                        //this.date_filter__gt = "";
                        //this.date_filter__lt = "";
                    } else {
                        this.setDuration();
                    }

                    if (reload) {
                        $("#settings-modal").modal({
                            onHidden: function () {
                                // show loading modal before reload
                                window.app.toggleLoading(true);
                                location.reload();
                            }
                        }).modal("hide");
                    } else {
                        $("#settings-modal").modal({
                            onHidden: function () {
                                window.app.debounce_emails(true);
                            }
                        }).modal("hide");

                    }

                }
            }

        },
        // function for setTimeout in waiting loops
        waitForElm(selector) {
            return new Promise(resolve => {
                if (document.querySelector(selector)) {
                    return resolve(document.querySelector(selector));
                }

                const observer = new MutationObserver(mutations => {
                    if (document.querySelector(selector)) {
                        resolve(document.querySelector(selector));
                        observer.disconnect();
                    }
                });

                observer.observe(document.body, {
                    childList: true,
                    subtree: true
                });
            });
        },
        notieMessages () {
            // The upgrade notice survives the forced reload in a short-lived cookie
            if (this.getCookie('mlp_upgraded_notice')) {
                this.clear_cookies('mlp_upgraded_notice');
                if (this.localeData.notie.twenty == undefined) {
                    text = this.fallbackLocaleData.notie.twenty
                } else {
                    text = this.localeData.notie.twenty
                }
                notie.alert({type: 'warning', text: text, stay: 'true'});
                return;
            }
            // if current browser locale is not supported
            if (window.localStorage["falled_back"]) {
                text = "Current browser «"+ navigator.language.toUpperCase() + "» locale is not supported. Falling back to default «EN» locale!";
                window.localStorage.removeItem("falled_back");
                notie.alert({type: 'info', text: text});
            }

             // login notie messages
            if (notie_message == 'api_error') {
                if (notie_message == 'api_error_overlimit') {
                    if (this.localeData.notie.twenty_eight == undefined) {
                        text = this.fallbackLocaleData.notie.twenty_eight
                    } else {
                        text = this.localeData.notie.twenty_eight
                    }
                } else {
                    if (this.localeData.notie.eight == undefined) {
                        text = this.fallbackLocaleData.notie.eight
                    } else {
                        text = this.localeData.notie.eight
                    }
                }
                notie.alert({type: 'error', text: text})
            }
                
            if (notie_message == 'unauth') {
                if (this.localeData.notie.six == undefined) {
                    text = this.fallbackLocaleData.notie.six
                } else {
                    text = this.localeData.notie.six
                }
                notie.alert({type: 'error', text: text})
            }
            if (notie_message == 'logged_out') {
                if (this.localeData.notie.seven == undefined) {
                    text = this.fallbackLocaleData.notie.seven
                } else {
                    text = this.localeData.notie.seven
                }
                notie.alert({type: 'success', text: text});
            }
            if (notie_message == 'pass_error') {
                if (this.localeData.notie.five == undefined) {
                    text = this.fallbackLocaleData.notie.five
                } else {
                    text = this.localeData.notie.five
                }
                notie.alert({type: 'error', text: text});
            }
            if (notie_message == 'user_created') {
                if (this.localeData.notie.twelve == undefined) {
                    text = this.fallbackLocaleData.notie.twelve
                } else {
                    text = this.localeData.notie.twelve
                }
                notie.alert({type: 'success', text: text});
            }

            if (notie_message == 'user_edited') {
                if (this.localeData.notie.fourteen == undefined) {
                    text = this.fallbackLocaleData.notie.fourteen
                } else {
                    text = this.localeData.notie.fourteen
                }
                notie.alert({type: 'success', text: text});
            }

             if (notie_message == 'user_deleted') {
                if (this.localeData.notie.fifteen == undefined) {
                    text = this.fallbackLocaleData.notie.fifteen
                } else {
                    text = this.localeData.notie.fifteen
                }
                notie.alert({type: 'success', text: text});
            }

            if (notie_message == 'user_creation_error') {
                if (this.localeData.notie.sixteen == undefined) {
                    text = this.fallbackLocaleData.notie.sixteen
                } else {
                    text = this.localeData.notie.sixteen
                }
                notie.alert({type: 'error', text: text});
            }

            if (notie_message == 'no_users_found') {
                if (this.localeData.notie.thirteen == undefined) {
                    text = this.fallbackLocaleData.notie.thirteen
                } else {
                    text = this.localeData.notie.thirteen
                }
                notie.alert({type: 'warning', text: text});
            }
            if (notie_message == 'bind_pass_error') {
                if (this.localeData.notie.seventeen == undefined) {
                    text = this.fallbackLocaleData.notie.seventeen
                } else {
                    text = this.localeData.notie.seventeen
                }
                notie.alert({type: 'error', text: text, stay: 'true'});
            }

            if (notie_message == 'no_ldap_users_found') {
                if (this.localeData.notie.eighteen == undefined) {
                    text = this.fallbackLocaleData.notie.eighteen
                } else {
                    text = this.localeData.notie.eighteen
                }
                notie.alert({type: 'error', text: text, stay: 'true'});
            }
            if (notie_message == 'other_ldap_error') {
                if (this.localeData.notie.twenty_five == undefined) {
                    text = this.fallbackLocaleData.notie.twenty_five
                } else {
                    text = this.localeData.notie.twenty_five
                }
                notie.alert({type: 'error', text: text, stay: 'true'});
            }
            if (notie_message == 'unauth_ldap') {
                if (this.localeData.notie.nineteen == undefined) {
                    text = this.fallbackLocaleData.notie.nineteen
                } else {
                    text = this.localeData.notie.nineteen
                }
                notie.alert({type: 'error', text: text });
            }
            if (notie_message == 'mlp_upgraded') {
                if (this.localeData.notie.twenty == undefined) {
                    text = this.fallbackLocaleData.notie.twenty
                } else {
                    text = this.localeData.notie.twenty
                }
                notie.alert({type: 'warning', text: text, stay: 'true'});
            }
        },
        cookie_paths() {
            // Cookies may exist under '/', '/log', '/log/emails', etc.
            var paths = ['/'];
            if (path_prefix && path_prefix !== '/') {
                paths.push(path_prefix.replace(/\/$/, ''));
            }
            var pathname = window.location.pathname || '/';
            paths.push(pathname);
            var parts = pathname.split('/').filter(function (part) { return part; });
            var current = '';
            for (var i = 0; i < parts.length; i++) {
                current += '/' + parts[i];
                paths.push(current);
            }
            return paths.filter(function (value, index) { return paths.indexOf(value) === index; });
        },
        getCookieValues(name) {
            var pattern = new RegExp(
                "(?:^|; )" + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1') + "=([^;]*)",
                'g'
            );
            var values = [];
            var match;
            while ((match = pattern.exec(document.cookie)) !== null) {
                values.push(decodeURIComponent(match[1]));
            }
            return values;
        },
        getCookie(name) {
            var values = this.getCookieValues(name);
            return values.length ? values[0] : undefined;
        },
        clear_cookies(name) {
            var names = [];
            if (name) {
                names.push(name);
            } else {
                var cookies = document.cookie.split(';');
                for (var i = 0; i < cookies.length; i++) {
                    var equals = cookies[i].indexOf('=');
                    var cookie_name = equals > -1 ? cookies[i].substr(0, equals).trim() : cookies[i].trim();
                    if (cookie_name && names.indexOf(cookie_name) < 0) {
                        names.push(cookie_name);
                    }
                }
            }
            var expire = '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;max-age=0';
            var paths = this.cookie_paths();
            names.forEach(function (cookie_name) {
                paths.forEach(function (path) {
                    document.cookie = cookie_name + expire + ';path=' + path;
                });
                // also clear a cookie created with the browser default path
                document.cookie = cookie_name + expire;
            });
        },
        async clear_client_storage() {
            try {
                localStorage.clear();
            } catch (e) {
                // ignore storage access errors
            }
            try {
                sessionStorage.clear();
            } catch (e) {
                // ignore storage access errors
            }
            this.clear_cookies();
            if (window.caches && typeof caches.keys === 'function') {
                try {
                    var keys = await caches.keys();
                    await Promise.all(keys.map((key) => caches.delete(key)));
                } catch (e) {
                    // ignore cache access errors
                }
            }
        },
        async upgradeCheck (){
            var versions = this.getCookieValues('mlp_current_version');
            var current_version = versions.length ? versions[0] : undefined;
            if (versions.length && versions.every(function (value) { return value === parser_version; })) {
                if (versions.length > 1) {
                    // clean duplicate cookies left under other paths
                    this.clear_cookies('mlp_current_version');
                    document.cookie = "mlp_current_version=" + parser_version + "; max-age=2147483647; path=/";
                }
                return;
            }
            var was_upgraded = versions.length > 0;
            await this.clear_client_storage();

            // store current mlp version for automatic localStorage and cookie cleanup after mlp upgrade
            document.cookie = "mlp_current_version="+parser_version+"; max-age=2147483647; path=/";

            if (was_upgraded) {
                notie_message = "mlp_upgraded";
                this.notieMessages ();
                setTimeout(() => {
                    // show the upgrade notice again after the forced reload
                    document.cookie = "mlp_upgraded_notice=1; max-age=120; path=/";
                    window.location = path_prefix+'/logout';
                }, 5000);
            } else {
                window.location = path_prefix+'/logout';
            }
        },
        addUpdateNotice(version) {
            window.app.waitForElm('#update_available_placeholder').then((elm) => {
                if ($('#update_available').length > 0) {
                    return;
                }
                var text = window.app.localeData.footer.four == undefined ? window.app.fallbackLocaleData.footer.four : window.app.localeData.footer.four;
                var text2 = window.app.localeData.footer.five == undefined ? window.app.fallbackLocaleData.footer.five : window.app.localeData.footer.five;
                $(elm).append(' | <span id="update_available" class="blinking">' + text + " <a href='#' onclick=\"window.app.show_update_options('" + version + "'); return false;\">" + version + "</a>" + text2 + '</span>');
            });
        },
        show_update_options(version) {
            this.update_version = version;
            this.upgrade_output = '';
            this.update_script_available = false;
            this.update_script_present = false;
            this.update_docker_available = false;
            this.upgrade_running = false;
            $('#update-modal').modal({
                closable: true,
                blurring: this.settings.blurring,
                inverted: false
            }).modal('show');
            fetch(`${path_prefix}/api/upgrade_info`, {cache: 'no-store'})
                .then((response) => response.json())
                .then((res) => {
                    this.update_script_present = !!res.script;
                    this.update_docker_available = !!res.docker;
                    this.update_script_available = !!res.available;
                })
                .catch(() => {
                    this.update_script_available = false;
                });
        },
        run_upgrade_script() {
            if (!this.update_script_available || this.upgrade_running) {
                return;
            }
            this.upgrade_running = true;
            var running_text = this.localeData.update_running !== undefined ? this.localeData.update_running : this.fallbackLocaleData.update_running;
            this.upgrade_output = (running_text || 'Running upgrade.sh...') + '\n';
            window.localStorage.setItem('mlp_upgrade_started', String(Date.now()));
            fetch(`${path_prefix}/api/upgrade`, {method: 'POST', cache: 'no-store'})
                .then((response) => response.json())
                .then((res) => {
                    if (!res || !res.started) {
                        this.upgrade_running = false;
                        this.upgrade_output += '\n' + ((res && res.error) || 'Cannot start upgrade');
                        window.localStorage.removeItem('mlp_upgrade_started');
                        return;
                    }
                    this.poll_upgrade_log();
                })
                .catch((err) => {
                    // the app container may restart while the upgrade is running
                    this.upgrade_output += '\n' + String(err);
                    setTimeout(() => this.poll_upgrade_log(), 1500);
                });
        },
        poll_upgrade_log() {
            if (!this.upgrade_running) {
                return;
            }
            var started_at = Number(window.localStorage.getItem('mlp_upgrade_started') || 0);
            if (started_at && (Date.now() - started_at) > 1800000) {
                this.upgrade_running = false;
                this.upgrade_output += '\nUpgrade log polling timed out.';
                window.localStorage.removeItem('mlp_upgrade_started');
                return;
            }
            fetch(`${path_prefix}/api/upgrade_log`, {cache: 'no-store'})
                .then((response) => response.json())
                .then((res) => {
                    if (res && res.output !== undefined) {
                        this.upgrade_output = res.output;
                    }
                    if (res && res.exit_code !== null && res.exit_code !== undefined) {
                        this.upgrade_running = false;
                        this.upgrade_output += '\nExit code: ' + res.exit_code;
                        window.localStorage.removeItem('mlp_upgrade_started');
                    } else {
                        setTimeout(() => this.poll_upgrade_log(), 1000);
                    }
                })
                .catch(() => {
                    setTimeout(() => this.poll_upgrade_log(), 1500);
                });
        },
        maybe_resume_upgrade() {
            var started = window.localStorage.getItem('mlp_upgrade_started');
            if (!started) {
                return;
            }
            if ((Date.now() - Number(started)) > 1800000) {
                window.localStorage.removeItem('mlp_upgrade_started');
                return;
            }
            this.show_update_options(parser_version);
            this.upgrade_running = true;
            this.poll_upgrade_log();
        },
        async updateCheck() {
            if (!(this.getCookie('mlp_latest_version'))) {
                await $.getJSON("https://api.github.com/repos/drlight17/mta-log-parser/releases/latest")
                .done(function(json_data_fallback) {
                    var response = JSON.parse(JSON.stringify(json_data_fallback));
                    var latest = response["tag_name"].substring(1);
                    document.cookie = "mlp_latest_version=" + latest + "; max-age=3600";
                    if (parser_version.localeCompare(latest, undefined, { numeric: true, sensitivity: 'base' }) == '-1') {
                        window.app.addUpdateNotice(latest);
                    }
                })
                .fail(function() {
                    document.cookie = "mlp_latest_version=" + parser_version + "; max-age=3600";
                    console.warn("Failed to get latest version from the repository");
                });
            } else {
                var latest = this.getCookie('mlp_latest_version');
                if (parser_version.localeCompare(latest, undefined, { numeric: true, sensitivity: 'base' }) == '-1') {
                    this.addUpdateNotice(latest);
                }
            }
        },
        get_URL_params () {
            if (sent_args != '') {
                check_params = sent_args.split("?")[1]
            } else {
                check_params = window.location.search
            }
            let urlParams = new URLSearchParams(check_params);

            if ((this.path_page == 2)&&(check_params != '')) {
                if (!(this.settings.filters)) {
                     window.localStorage.setItem("filters", true);
                     // set children filters value to true
                     window.app.$refs.localSettings.settings.filters = true;
                     window.app.$refs.localSettings.saveSettings();

                }
            }

            for (const entry of urlParams.entries()) {
                if (entry[0] == 'equal') {
                    this.isEqual = (entry[1] === 'true');
                }
                if (entry[0] == 'search') {
                    this.search = entry[1]
                }
                if (entry[0] == 'status_codes' || entry[0] == 'status_filter') {
                    this.status_filter = this.normalize_status_filter(entry[1]);
                }
                if (entry[0] == 'search_by') {
                    if (entry[1] == 'id' || entry[1] == 'mail_from' || entry[1] == 'mail_to' || entry[1] == 'subject' || entry[1] == 'client' || entry[1] == 'relay' || entry[1] == 'log_lines') {
                        this.search_by = entry[1]
                    }
                }
                if (entry[0] == 'text_filters') {
                    try {
                        var url_text_filters = JSON.parse(entry[1]);
                        if (Array.isArray(url_text_filters)) {
                            this.text_filters = url_text_filters
                                .filter((rule) => rule && typeof rule.field === 'string' && typeof rule.value === 'string')
                                .slice(0, 4)
                                .map((rule) => ({
                                    field: rule.field,
                                    value: rule.value,
                                    equal: rule.equal !== false && rule.equal !== 'false',
                                    mode: rule.mode === 'or' ? 'or' : 'and',
                                    enabled: rule.enabled !== false && rule.enabled !== 'false',
                                    _key: this.new_text_filter_key()
                                }));
                        }
                    } catch (e) {
                        this.text_filters = [];
                    }
                }
                if (entry[0] == 'date_filter__gt') {
                    if (this.settings.filters) {
                        this.date_filter__gt = entry[1]
                    }/* else {
                        if (this.localeData.notie.twenty_four == undefined) {
                            text = this.fallbackLocaleData.notie.twenty_four
                        } else {
                            text = this.localeData.notie.twenty_four
                        }
                        notie.alert({type: 'warning', text: text });
                    }*/
                }
                if (entry[0] == 'date_filter__lt') {
                    //this.date_filter__lt = this.format_date(entry[1],datetime_format,true);
                    this.date_filter__lt = entry[1]
                }
                if (entry[0] == 'page') {
                    this.page = entry[1];
                    this.saveCurPage();
                }
                if (entry[0] == 'order') {
                    if (entry[1] == 'timestamp' || entry[1] == 'id' || entry[1] == 'status' || entry[1] == 'mail_from' || entry[1] == 'mail_to' || entry[1] == 'subject' || entry[1] == 'size' || entry[1] == 'first_attempt' || entry[1] == 'last_attempt') {
                        this.order = entry[1]
                        this.saveSort();
                    }
                }
                if (entry[0] == 'order_dir') {
                    if (entry[1] == 'asc' || entry[1] == 'desc') {
                        this.order_dir = entry[1]
                        this.saveSort();
                    }
                }
            }

            // clear browser address bar after params get
            history.pushState(null, "", location.href.split("?")[0]);
        },
        unsecuredCopyToClipboard(text) {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            document.body.appendChild(textArea);
            textArea.focus({preventScroll: true});
            textArea.select();
            try {
                document.execCommand('copy');
            } catch (err) {
                console.error('Unable to copy to clipboard', err);
            }
            document.body.removeChild(textArea);
        },
        async shareLink() {
            link = window.location.origin+window.location.pathname+'?'
            link += 'equal='+this.isEqual

            if (this.search) {
                link += '&search='+this.search
            }

            if (this.search_by) {
                link += '&search_by='+this.search_by
            }

            var share_text_filters = (this.text_filters || []).filter((rule) => rule.field && rule.value !== "").map((rule) => ({
                field: rule.field,
                value: rule.value,
                equal: rule.equal !== false,
                mode: rule.mode === 'or' ? 'or' : 'and',
                enabled: rule.enabled !== false
            }));
            if (share_text_filters.length > 0) {
                link += '&text_filters='+encodeURIComponent(JSON.stringify(share_text_filters));
            }

            if (this.status_filter && this.status_filter !== 'NOFILTER') {
                link += '&status_codes='+encodeURIComponent(this.status_filter)
            }

            if (this.date_filter__gt) {
                link += '&date_filter__gt='+this.date_filter__gt
            }

            if (this.date_filter__lt) {
                link += '&date_filter__lt='+this.date_filter__lt
            }

            link += '&page='+this.page+'&order='+this.order+'&order_dir='+this.order_dir;

            if (window.isSecureContext && navigator.clipboard) {
                navigator.clipboard.writeText(link);
            } else {
                this.unsecuredCopyToClipboard(link);
            }

            if (this.localeData.notie.twenty_three == undefined) {
                text = this.fallbackLocaleData.notie.twenty_three
            } else {
                text = this.localeData.notie.twenty_three
            }
            notie.alert({type: 'info', text: text });

        }
    },
    mounted() {

        //TODO need to fix dropdown update
        //$('select.dropdown').addClass("menu");
        //$('select.dropdown ').addClass("dropdown ui");

        // detect mobile view
        this.onResize();
        window.addEventListener('resize', this.onResize);

        $(document).off('click.statusFilterMenu').on('click.statusFilterMenu', function () {
            if (window.app) {
                window.app.status_menu_open = false;
            }
        });

        const syncNotieBlur = function () {
            $('#app').toggleClass('notie-dialog-open', !!document.getElementById('notie-overlay'));
        };
        new MutationObserver(syncNotieBlur).observe(document.body, {childList: true});
        syncNotieBlur();

        // Touch devices cannot open native select pickers reliably; use an in-page menu instead.
        $(document).off('.forceNativeSelect');
        $(document).off('.touchSelectMenu');
        $(document).on('touchstart.touchSelectMenu', 'select.ui.selection.dropdown', function (e) {
            var touch = e.originalEvent.changedTouches && e.originalEvent.changedTouches[0];
            if (touch) {
                this.__touchSelectX = touch.clientX;
                this.__touchSelectY = touch.clientY;
            }
        });
        $(document).on('touchend.touchSelectMenu', 'select.ui.selection.dropdown', function (e) {
            if (this.disabled) {
                return;
            }
            var touch = e.originalEvent.changedTouches && e.originalEvent.changedTouches[0];
            if (touch && this.__touchSelectX !== undefined
                && (Math.abs(touch.clientX - this.__touchSelectX) > 10 || Math.abs(touch.clientY - this.__touchSelectY) > 10)) {
                return;
            }
            e.preventDefault();
            window.app.openTouchSelectMenu(this);
        });

        // detect dark mode
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches && (localStorage.getItem('dark') === null)) {
            this.settings.dark = true;
            localStorage.setItem('dark','true');
        }

        // fix of footer position
        this.waitForElm('#footer').then((elm) => {
            if ($("div.logo.login").length > 0) {
                $(elm).css({'position':'absolute', 'bottom': 0, 'width': '99%'});
            }
        });
        

        this.setDark();

        this.load_hidden_columns();
        this.load_column_order();
        this.bind_column_drag();
        $(document).on('click', function(e) {
            if (!$(e.target).closest('#columns-context-menu').length) {
                window.app.close_columns_menu();
            }
        });
        $(document).on('contextmenu', function(e) {
            if (!$(e.target).closest('#columns-context-menu').length) {
                window.app.close_columns_menu();
            }
        });
        $(window).on('scroll', function() {
            window.app.close_columns_menu();
        });
        $(document).on('keydown', function(e) {
            if (e.key === 'Escape') {
                window.app.close_columns_menu();
            }
        });

        // get current page path
        if (window.location.pathname.slice(-1)=='/') {
            path = window.location.pathname.slice(0, -1)
        } else {
            path = window.location.pathname
        }

        if (path.split('/').reverse()[0] == '') {
            this.path_page = 0;
        }
        if (path.split('/').reverse()[0] == 'auth') {
            this.path_page = 1;
        }
        if (path.split('/').reverse()[0] == 'emails') {
            this.path_page = 2;
        }

        // receive parser state changes from the backend
        if (this.path_page == 2) {
            this.start_parse_status();
        }

        // show loading modal on the page load
        this.toggleLoading(true);
        // check if no saved locale
        if (localStorage.getItem('locale') === null) {
            this.settings.locale = navigator.language.slice(0,2).toLowerCase() || navigator.userLanguage.slice(0,2).toLowerCase();

            localStorage.setItem('locale',this.settings.locale);
        } else {
            this.settings.locale = localStorage.getItem('locale');
        }
        
        this.loadLocaleMessages();

        // check for mlp upgraded
        this.upgradeCheck();

        $('select.dropdown option').addClass("item");  
        
        // check emails applicapable functions
        if (this.path_page == 2) {
            // check setDuration option set
            this.setDuration();

            // load saved filters
            if (this.settings.filters) {
                this.loadFilters();
            }
        }

        this.$nextTick(function () {

            // check and override filters based on the URL params
            this.get_URL_params();

            // apply mail domain from current domain URL if .env MAIL_DOMAIN is empty
            if (mail_domain == '') {
                $('h1 > span').text(window.location.hostname);
            }
            this.notieMessages ();
            window.app.maybe_resume_upgrade();

            // focus on password input timeout
            this.waitForElm('input.ui').then((elm) => {
                elm.focus();
                window.app.validation(false);
            });

            // check if we are on login or api_error screen
            if (this.path_page == 0) {
                if (notie_message != "mlp_upgraded") {
                    this.toggleLoading(false);
                    this.updateCheck();
                }
            }

            // load saved page
            this.loadCurPage();

            // add back to the top button
            addBackToTop({
              diameter: 56,
              scrollDuration: 500,
              backgroundColor: '#767676',
              textColor: '#fff',
              showWhenScrollTopIs: $(window).height()/2,
              zIndex: 5,
              cornerOffset: 30
            });
            this.filters_changed = false;

            // hide load if at error page
            if ($('.api_error_container').length > 0 ) {
                this.toggleLoading(false);
                this.updateCheck();
            }
        });
    },
    beforeDestroy() { 
        window.removeEventListener('resize', this.onResize); 
    }
});
