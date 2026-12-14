# MQTT Monitor — GNOME Shell extension

Shows values published on an MQTT broker in the GNOME top bar.
A **single** `mosquitto_sub` process is spawned for all topics.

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
  label, a unit and a color. The list order is the display order.

Any change restarts `mosquitto_sub`. If it exits (unreachable broker, etc.), it is
restarted every 10 s; the last error message is shown in the menu.

## Security

The username and password are not passed on the command line (where `ps` would show
them): they are written to `$XDG_RUNTIME_DIR/mqtt-monitor/mosquitto_sub` (mode 0600),
which `mosquitto_sub` reads through `XDG_CONFIG_HOME`.
The password is stored in plain text in dconf.
