import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ICONS, getIcon, loadEntries, migrateSettings, saveEntries} from './entries.js';

const DEFAULT_COLOR = '#ffffff';

function rgbaToHex(rgba) {
    const h = v => Math.round(v * 255).toString(16).padStart(2, '0');
    return `#${h(rgba.red)}${h(rgba.green)}${h(rgba.blue)}`;
}

export default class MqttMonitorPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        migrateSettings(settings);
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

        const topics = loadEntries(settings);
        let rows = [];

        const save = () => saveEntries(settings, topics);

        const rebuild = () => {
            for (const r of rows)
                topicsGroup.remove(r);
            rows = topics.map((t, i) => this._buildTopicRow(t, {
                changed: save,
                remove: () => {
                    topics.splice(i, 1);
                    save();
                    rebuild();
                },
                drop: dragged => {
                    const from = rows.indexOf(dragged);
                    if (from < 0 || from === i)
                        return false;
                    topics.splice(i, 0, ...topics.splice(from, 1));
                    save();
                    // Let the drag finish before destroying its source row
                    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                        rebuild();
                        return GLib.SOURCE_REMOVE;
                    });
                    return true;
                },
            }));
            for (const r of rows)
                topicsGroup.add(r);
        };

        addButton.connect('clicked', () => {
            topics.push({topic: '', label: '', unit: '', color: DEFAULT_COLOR, icon: ''});
            save();
            rebuild();
            rows.at(-1).edit();
        });

        rebuild();
    }

    _buildTopicRow(t, cb) {
        const row = new Adw.ActionRow();
        const headerIcon = new Gtk.Image();
        row.add_prefix(headerIcon);

        const refresh = () => {
            row.title = GLib.markup_escape_text(t.label || t.topic || '(new topic)', -1);
            row.subtitle = GLib.markup_escape_text(t.topic, -1);
            headerIcon.gicon = getIcon(this.path, t.icon);
            headerIcon.visible = headerIcon.gicon !== null;
        };
        refresh();

        // Drag handle: dropping a row on another one takes its position
        const handle = new Gtk.Image({
            icon_name: 'list-drag-handle-symbolic',
            tooltip_text: 'Drag to reorder',
            cursor: Gdk.Cursor.new_from_name('grab', null),
            css_classes: ['dim-label'],
        });
        const source = new Gtk.DragSource({actions: Gdk.DragAction.MOVE});
        source.connect('prepare', (_source, x, y) => {
            const [, hotX, hotY] = handle.translate_coordinates(row, x, y);
            source.set_icon(new Gtk.WidgetPaintable({widget: row}).get_current_image(), hotX, hotY);
            return Gdk.ContentProvider.new_for_value(row);
        });
        handle.add_controller(source);
        row.add_prefix(handle);

        const target = Gtk.DropTarget.new(Adw.ActionRow.$gtype, Gdk.DragAction.MOVE);
        target.connect('drop', (_target, dragged) => cb.drop(dragged));
        row.add_controller(target);

        const removeButton = new Gtk.Button({
            icon_name: 'user-trash-symbolic',
            tooltip_text: 'Remove',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        removeButton.connect('clicked', () => cb.remove());
        row.add_suffix(removeButton);

        // Color (also editable in the topic window)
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

        row.edit = () => this._openTopicWindow(t, row.get_root(), colorButton, () => {
            refresh();
            cb.changed();
        });
        const editButton = new Gtk.Button({
            icon_name: 'document-edit-symbolic',
            tooltip_text: 'Edit',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        editButton.connect('clicked', () => row.edit());
        row.add_suffix(editButton);

        return row;
    }

    // Adw.Dialog would need GNOME 46
    _openTopicWindow(t, parent, rowColorButton, changed) {
        const group = new Adw.PreferencesGroup({
            margin_top: 12,
            margin_bottom: 24,
            margin_start: 24,
            margin_end: 24,
        });

        const mkEntry = (title, key) => {
            const e = new Adw.EntryRow({title, text: t[key]});
            e.connect('changed', () => {
                t[key] = e.text;
                changed();
            });
            group.add(e);
        };
        mkEntry('Topic', 'topic');
        mkEntry('Label', 'label');
        mkEntry('Unit', 'unit');

        const colorRow = new Adw.ActionRow({title: 'Color'});
        const colorButton = new Gtk.ColorDialogButton({
            dialog: rowColorButton.dialog,
            valign: Gtk.Align.CENTER,
        });
        rowColorButton.bind_property('rgba', colorButton, 'rgba',
            GObject.BindingFlags.SYNC_CREATE | GObject.BindingFlags.BIDIRECTIONAL);
        colorRow.add_suffix(colorButton);
        colorRow.activatable_widget = colorButton;
        group.add(colorRow);

        group.add(this._buildIconRow(t, changed));

        const content = new Adw.ToolbarView({content: group});
        content.add_top_bar(new Adw.HeaderBar());
        const window = new Adw.Window({
            title: 'Edit Topic',
            transient_for: parent,
            modal: true,
            default_width: 480,
            content,
        });
        const shortcuts = new Gtk.ShortcutController();
        shortcuts.add_shortcut(new Gtk.Shortcut({
            trigger: Gtk.ShortcutTrigger.parse_string('Escape'),
            action: Gtk.NamedAction.new('window.close'),
        }));
        window.add_controller(shortcuts);
        window.present();
    }

    _buildIconRow(t, changed) {
        const row = new Adw.ActionRow({
            title: 'Icon',
            subtitle: 'Replaces the label in the top bar; the label is shown on hover',
        });
        const image = new Gtk.Image();
        const name = new Gtk.Label();
        const content = new Gtk.Box({spacing: 6});
        content.append(image);
        content.append(name);
        const button = new Gtk.MenuButton({child: content, valign: Gtk.Align.CENTER});
        row.add_suffix(button);
        row.activatable_widget = button;

        const refresh = () => {
            image.gicon = getIcon(this.path, t.icon);
            image.visible = image.gicon !== null;
            name.label = ICONS.find(i => i.id === t.icon)?.title ?? 'None';
        };
        refresh();

        // Built on first use: the icon grid would slow the window down
        button.set_create_popup_func(() => {
            button.popover ??= this._buildIconPopover(id => {
                t.icon = id;
                refresh();
                changed();
            });
        });
        return row;
    }

    _buildIconPopover(onSelected) {
        const popover = new Gtk.Popover();
        const select = id => {
            popover.popdown();
            onSelected(id);
        };

        const search = new Gtk.SearchEntry({placeholder_text: 'Search icons', hexpand: true});
        const none = new Gtk.Button({label: 'None', tooltip_text: 'Show the label instead'});
        none.connect('clicked', () => select(''));
        const header = new Gtk.Box({spacing: 6});
        header.append(search);
        header.append(none);

        const grid = new Gtk.FlowBox({
            selection_mode: Gtk.SelectionMode.NONE,
            activate_on_single_click: true,
            homogeneous: true,
            min_children_per_line: 8,
            max_children_per_line: 8,
            valign: Gtk.Align.START,
        });
        const icons = new Map();
        for (const icon of ICONS) {
            const child = new Gtk.FlowBoxChild({
                tooltip_text: icon.title,
                child: new Gtk.Image({
                    gicon: getIcon(this.path, icon.id),
                    pixel_size: 24,
                    margin_top: 6,
                    margin_bottom: 6,
                    margin_start: 6,
                    margin_end: 6,
                }),
            });
            child.update_property([Gtk.AccessibleProperty.LABEL], [icon.title]);
            icons.set(child, icon);
            grid.append(child);
        }
        grid.connect('child-activated', (_grid, child) => select(icons.get(child).id));
        grid.set_filter_func(child => {
            const {id, title, keywords} = icons.get(child);
            const text = `${id} ${title} ${keywords}`.toLowerCase();
            return search.text.toLowerCase().split(/\s+/).every(word => text.includes(word));
        });
        search.connect('search-changed', () => grid.invalidate_filter());

        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6});
        box.append(header);
        box.append(new Gtk.ScrolledWindow({
            child: grid,
            hscrollbar_policy: Gtk.PolicyType.NEVER,
            min_content_height: 280,
        }));
        popover.child = box;
        popover.connect('show', () => {
            search.text = '';
            search.grab_focus();
        });
        return popover;
    }
}
