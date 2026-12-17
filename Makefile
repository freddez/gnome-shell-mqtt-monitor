UUID := mqtt-monitor@fredz
DEST := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)
FILES := metadata.json extension.js prefs.js entries.js stylesheet.css schemas icons LICENSE

.PHONY: schemas install uninstall pack clean

schemas:
	glib-compile-schemas schemas

install: schemas
	mkdir -p $(DEST)
	cp -r $(FILES) $(DEST)/

uninstall:
	rm -rf $(DEST)

pack:
	gnome-extensions pack --force --extra-source=entries.js --extra-source=icons --extra-source=LICENSE .

clean:
	rm -f schemas/gschemas.compiled $(UUID).shell-extension.zip
