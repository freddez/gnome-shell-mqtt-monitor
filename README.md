# MQTT Monitor — GNOME Shell extension

Shows values published on an MQTT broker in the GNOME top bar.
A **single** `mosquitto_sub` process is spawned for all topics.

![Values in the top bar, with the menu open](docs/screenshot.png)

## Requirements

- GNOME Shell 45 to 51
- `mosquitto_sub` (package `mosquitto-clients`)

## Installation

```sh
make install
gnome-extensions enable mqtt-monitor@fredz   # on Wayland, log out and back in first
gnome-extensions prefs mqtt-monitor@fredz
```

## Settings

- **Server**: host, port, username, password.
- **Topics**: list of topics (MQTT wildcards `+` and `#` are supported), each with a
  label, a unit, a color and an icon. The list order is the display order;
  edit a topic with its pencil button, drag it by its handle to move it.
  When an icon is set, it replaces the label in the top bar, and the label is shown on
  hover.

Any change restarts `mosquitto_sub`. If it exits (unreachable broker, etc.), it is
restarted every 10 s; the last error message is shown in the menu.

## Security

The username and password are not passed on the command line (where `ps` would show
them): they are written to `$XDG_RUNTIME_DIR/mqtt-monitor/mosquitto_sub` (mode 0600),
which `mosquitto_sub` reads through `XDG_CONFIG_HOME`.
The password is stored in plain text in dconf.

## License

GPL-3.0-or-later (see `LICENSE`), except for the icons, see below.

## Credits

The icons in `icons/` come from [Material Design Icons](https://pictogrammers.com/library/mdi/)
7.4.47 by Pictogrammers, under the Apache 2.0 license (see `icons/LICENSE`).
