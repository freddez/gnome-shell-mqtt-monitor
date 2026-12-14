import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const DEFAULT_COLOR = '#ffffff';

function rgbaToHex(rgba) {
    const h = v => Math.round(v * 255).toString(16).padStart(2, '0');
    return `#${h(rgba.red)}${h(rgba.green)}${h(rgba.blue)}`;
}

export default class MqttMonitorPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(720, 640);

        const page = new Adw.PreferencesPage({
            title: 'MQTT',
            icon_name: 'network-server-symbolic',
        });
        window.add(page);

        // --- Server --------------------------------------------------------
        const server = new Adw.PreferencesGroup({title: 'MQTT Server'});
        page.add(server);

        const host = new Adw.EntryRow({title: 'Host', text: settings.get_string('host')});
        host.connect('changed', () => settings.set_string('host', host.text));
        server.add(host);

        const port = new Adw.SpinRow({
            title: 'Port',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 65535, step_increment: 1}),
        });
        port.value = settings.get_int('port');
        port.connect('notify::value', () => settings.set_int('port', port.value));
        server.add(port);

        const user = new Adw.EntryRow({title: 'Username', text: settings.get_string('username')});
        user.connect('changed', () => settings.set_string('username', user.text));
        server.add(user);

        const password = new Adw.PasswordEntryRow({
            title: 'Password',
            text: settings.get_string('password'),
        });
        password.connect('changed', () => settings.set_string('password', password.text));
        server.add(password);

        // --- Topics --------------------------------------------------------
        const addButton = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            tooltip_text: 'Add topic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        const topicsGroup = new Adw.PreferencesGroup({
            title: 'Topics',
            description: 'MQTT wildcards + and # are supported.',
            header_suffix: addButton,
        });
        page.add(topicsGroup);

        let topics = settings.get_value('topics').deepUnpack()
            .map(([topic, label, unit, color]) => ({topic, label, unit, color}));
        let rows = [];

        const save = () => {
            settings.set_value('topics', new GLib.Variant('a(ssss)',
                topics.map(t => [t.topic, t.label, t.unit, t.color])));
        };

        const rebuild = () => {
            for (const r of rows)
                topicsGroup.remove(r);
            rows = topics.map((t, i) => this._buildTopicRow(t, i, topics.length, {
                changed: save,
                remove: () => {
                    topics.splice(i, 1);
                    save();
                    rebuild();
                },
                move: delta => {
                    const [item] = topics.splice(i, 1);
                    topics.splice(i + delta, 0, item);
                    save();
                    rebuild();
                },
            }));
            for (const r of rows)
                topicsGroup.add(r);
        };

        addButton.connect('clicked', () => {
            topics.push({topic: '', label: '', unit: '', color: DEFAULT_COLOR});
            save();
            rebuild();
            rows.at(-1).expanded = true;
        });

        rebuild();
    }

    _buildTopicRow(t, index, count, cb) {
        const row = new Adw.ExpanderRow({
            title: GLib.markup_escape_text(t.label || t.topic || '(new topic)', -1),
            subtitle: GLib.markup_escape_text(t.topic, -1),
        });

        const refreshTitle = () => {
            row.title = GLib.markup_escape_text(t.label || t.topic || '(new topic)', -1);
            row.subtitle = GLib.markup_escape_text(t.topic, -1);
        };

        // Color (preview in the row header)
        const rgba = new Gdk.RGBA();
        if (!rgba.parse(t.color || DEFAULT_COLOR))
            rgba.parse(DEFAULT_COLOR);
        const colorButton = new Gtk.ColorDialogButton({
            dialog: new Gtk.ColorDialog({with_alpha: false}),
            rgba,
            valign: Gtk.Align.CENTER,
        });
        colorButton.connect('notify::rgba', () => {
            t.color = rgbaToHex(colorButton.rgba);
            cb.changed();
        });
        row.add_suffix(colorButton);

        const mkButton = (icon, tooltip, sensitive, handler) => {
            const b = new Gtk.Button({
                icon_name: icon,
                tooltip_text: tooltip,
                valign: Gtk.Align.CENTER,
                sensitive,
                css_classes: ['flat'],
            });
            b.connect('clicked', handler);
            row.add_suffix(b);
            return b;
        };
        mkButton('go-up-symbolic', 'Move up', index > 0, () => cb.move(-1));
        mkButton('go-down-symbolic', 'Move down', index < count - 1, () => cb.move(1));
        mkButton('user-trash-symbolic', 'Remove', true, () => cb.remove());

        const mkEntry = (title, key) => {
            const e = new Adw.EntryRow({title, text: t[key]});
            e.connect('changed', () => {
                t[key] = e.text;
                refreshTitle();
                cb.changed();
            });
            row.add_row(e);
        };
        mkEntry('Topic', 'topic');
        mkEntry('Label', 'label');
        mkEntry('Unit', 'unit');

        return row;
    }
}
