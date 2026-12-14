import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const RESTART_DELAY_S = 10;
const SETTINGS_DEBOUNCE_MS = 500;

/** Match a received topic against an MQTT filter (+ and # wildcards). */
function topicMatches(filter, topic) {
    if (filter === topic)
        return true;
    const f = filter.split('/');
    const t = topic.split('/');
    for (let i = 0; i < f.length; i++) {
        if (f[i] === '#')
            return true;
        if (i >= t.length)
            return false;
        if (f[i] !== '+' && f[i] !== t[i])
            return false;
    }
    return f.length === t.length;
}

function sanitizeColor(color) {
    return /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s%]+\)|[a-zA-Z]+)$/.test(color) ? color : null;
}

/**
 * Runs a single mosquitto_sub for all topics and reports incoming messages.
 * Credentials go through a private config file (0600) so that they do not
 * show up in the process list.
 */
class MqttClient {
    constructor(onMessage, onStatus) {
        this._onMessage = onMessage;
        this._onStatus = onStatus;
        this._proc = null;
        this._cancellable = null;
        this._restartId = 0;
        this._decoder = new TextDecoder('utf-8');
    }

    start(config) {
        this.stop();
        this._config = config;
        if (!config.host || config.topics.length === 0) {
            this._onStatus('Not configured');
            return;
        }
        this._spawn();
    }

    _writeConfigDir() {
        const dir = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'mqtt-monitor']);
        GLib.mkdir_with_parents(dir, 0o700);
        const lines = [];
        if (this._config.username)
            lines.push(`-u ${this._config.username}`);
        if (this._config.password)
            lines.push(`-P ${this._config.password}`);
        const path = GLib.build_filenamev([dir, 'mosquitto_sub']);
        const file = Gio.File.new_for_path(path);
        file.replace_contents(new TextEncoder().encode(`${lines.join('\n')}\n`),
            null, false, Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        return dir;
    }

    _spawn() {
        const c = this._config;
        const argv = ['mosquitto_sub', '-v', '-h', c.host, '-p', String(c.port)];
        for (const t of c.topics)
            argv.push('-t', t);

        try {
            const launcher = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
            });
            launcher.setenv('XDG_CONFIG_HOME', this._writeConfigDir(), true);
            this._proc = launcher.spawnv(argv);
        } catch (e) {
            this._onStatus(`Error: ${e.message}`);
            this._scheduleRestart();
            return;
        }

        const target = `${c.host}:${c.port}`;
        this._onStatus(`Connecting to ${target}…`);
        let connected = false;
        this._cancellable = new Gio.Cancellable();
        const proc = this._proc;
        const cancellable = this._cancellable;

        this._readLines(new Gio.DataInputStream({base_stream: proc.get_stdout_pipe()}),
            cancellable, line => {
                if (!connected) {
                    connected = true;
                    this._onStatus(`Connected to ${target}`);
                }
                this._handleLine(line);
            });

        let lastError = null;
        this._readLines(new Gio.DataInputStream({base_stream: proc.get_stderr_pipe()}),
            cancellable, line => {
                lastError = line;
                this._onStatus(line);
            });

        proc.wait_async(cancellable, (p, res) => {
            try {
                p.wait_finish(res);
            } catch {
                return; // cancelled: intentional stop
            }
            if (this._proc !== proc)
                return;
            this._proc = null;
            this._onStatus(`${lastError ?? 'mosquitto_sub exited'} — retrying in ${RESTART_DELAY_S} s`);
            this._scheduleRestart();
        });
    }

    _readLines(stream, cancellable, callback) {
        stream.read_line_async(GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            let bytes;
            try {
                [bytes] = s.read_line_finish(res);
            } catch {
                return;
            }
            if (bytes === null)
                return; // EOF
            callback(this._decoder.decode(bytes));
            this._readLines(stream, cancellable, callback);
        });
    }

    _handleLine(line) {
        // -v format: "<topic> <payload>"
        const idx = line.indexOf(' ');
        const topic = idx < 0 ? line : line.slice(0, idx);
        const payload = idx < 0 ? '' : line.slice(idx + 1);
        this._onMessage(topic, payload.trim());
    }

    _scheduleRestart() {
        if (this._restartId)
            return;
        this._restartId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, RESTART_DELAY_S, () => {
            this._restartId = 0;
            this._spawn();
            return GLib.SOURCE_REMOVE;
        });
    }

    stop() {
        if (this._restartId) {
            GLib.source_remove(this._restartId);
            this._restartId = 0;
        }
        this._cancellable?.cancel();
        this._cancellable = null;
        const proc = this._proc;
        this._proc = null;
        proc?.force_exit();
    }
}

export default class MqttMonitorExtension extends Extension {
    enable() {
        this._settings = this.getSettings();

        this._button = new PanelMenu.Button(0.0, this.metadata.name, false);
        this._box = new St.BoxLayout({style_class: 'panel-status-menu-box mqtt-monitor-box'});
        this._button.add_child(this._box);

        this._statusItem = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._itemsSection = new PopupMenu.PopupMenuSection();
        this._button.menu.addMenuItem(this._itemsSection);
        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._button.menu.addMenuItem(this._statusItem);
        this._button.menu.addAction('Settings', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._button);

        this._client = new MqttClient(
            (topic, payload) => this._onMessage(topic, payload),
            status => this._statusItem.label.text = status);

        this._settingsChangedId = this._settings.connect('changed', () => {
            if (this._debounceId)
                GLib.source_remove(this._debounceId);
            this._debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTINGS_DEBOUNCE_MS, () => {
                this._debounceId = 0;
                this._reload();
                return GLib.SOURCE_REMOVE;
            });
        });

        this._reload();
    }

    disable() {
        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }
        this._settings.disconnect(this._settingsChangedId);
        this._client.stop();
        this._client = null;
        this._button.destroy();
        this._button = null;
        this._box = null;
        this._statusItem = null;
        this._itemsSection = null;
        this._entries = null;
        this._settings = null;
    }

    _reload() {
        const topics = this._settings.get_value('topics').deepUnpack()
            .map(([topic, label, unit, color]) => ({topic: topic.trim(), label, unit, color}))
            .filter(t => t.topic);

        this._box.destroy_all_children();
        this._itemsSection.removeAll();

        this._entries = topics.map(t => {
            const color = sanitizeColor(t.color);
            const style = color ? `color: ${color};` : '';
            const panelLabel = new St.Label({
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'mqtt-monitor-value',
                style,
            });
            this._box.add_child(panelLabel);

            const item = new PopupMenu.PopupMenuItem('', {reactive: false});
            item.label.style = style;
            const time = new St.Label({
                style_class: 'mqtt-monitor-time',
                x_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.add_child(time);
            this._itemsSection.addMenuItem(item);

            const entry = {...t, panelLabel, item, time, value: null};
            this._render(entry);
            return entry;
        });

        if (this._entries.length === 0) {
            this._box.add_child(new St.Label({
                text: 'MQTT',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }

        this._client.start({
            host: this._settings.get_string('host').trim(),
            port: this._settings.get_int('port'),
            username: this._settings.get_string('username'),
            password: this._settings.get_string('password'),
            topics: [...new Set(topics.map(t => t.topic))],
        });
    }

    _render(entry) {
        const value = entry.value ?? '–';
        const unit = entry.value !== null && entry.unit ? ` ${entry.unit}` : '';
        const prefix = entry.label ? `${entry.label} ` : '';
        entry.panelLabel.text = `${prefix}${value}${unit}`;
        entry.item.label.text = `${entry.label || entry.topic}: ${value}${unit}`;
    }

    _onMessage(topic, payload) {
        if (!this._entries)
            return;
        const now = GLib.DateTime.new_now_local().format('%H:%M:%S');
        for (const entry of this._entries) {
            if (!topicMatches(entry.topic, topic))
                continue;
            entry.value = payload;
            entry.time.text = now;
            this._render(entry);
        }
    }
}
