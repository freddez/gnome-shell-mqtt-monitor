// Code shared by extension.js (GNOME Shell process) and prefs.js (GTK process):
// only import libraries available in both.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const ICON_PREFIX = 'mdi:';

/** Bundled Material Design Icons: [name, title, extra search keywords]. */
export const ICONS = [
    // Climate
    ['thermometer', 'Temperature', 'thermometer heat'],
    ['water-percent', 'Humidity', 'moisture'],
    ['gauge', 'Pressure', 'gauge barometer'],
    ['molecule-co2', 'CO₂', 'co2 carbon dioxide air'],
    ['air-filter', 'Air quality', 'filter pm2.5 voc'],
    ['weather-windy', 'Wind', 'weather'],
    ['weather-rainy', 'Rain', 'weather'],
    ['weather-sunny', 'Sun', 'weather sunny uv'],
    ['snowflake', 'Snow', 'weather frost cold freezer'],
    // Energy
    ['flash', 'Electricity', 'power energy lightning flash'],
    ['power-plug', 'Plug', 'power socket outlet'],
    ['meter-electric', 'Electric meter', 'power energy consumption'],
    ['solar-power-variant', 'Solar panel', 'power energy production pv'],
    ['battery', 'Battery', 'charge'],
    ['ev-station', 'EV charger', 'car charging station'],
    ['meter-gas', 'Gas meter', 'energy'],
    // Heating and water
    ['radiator', 'Radiator', 'heating'],
    ['fire', 'Fire', 'flame boiler heating'],
    ['heat-pump', 'Heat pump', 'heating'],
    ['air-conditioner', 'Air conditioner', 'cooling ac'],
    ['fan', 'Fan', 'ventilation'],
    ['water', 'Water', 'drop leak'],
    ['water-boiler', 'Water heater', 'boiler tank'],
    ['pool', 'Pool', 'swimming'],
    // Openings and security
    ['door', 'Door', 'opening'],
    ['window-closed-variant', 'Window', 'opening'],
    ['garage', 'Garage', 'door car'],
    ['window-shutter', 'Shutter', 'blind cover'],
    ['lock', 'Lock', 'security'],
    ['motion-sensor', 'Motion', 'presence pir'],
    ['cctv', 'Camera', 'cctv security'],
    ['smoke-detector', 'Smoke detector', 'fire alarm'],
    ['doorbell', 'Doorbell', 'ring'],
    // Rooms and appliances
    ['home', 'Home', 'house'],
    ['sofa', 'Living room', 'sofa couch'],
    ['bed', 'Bedroom', 'bed'],
    ['stove', 'Kitchen', 'stove oven cooker'],
    ['shower', 'Bathroom', 'shower'],
    ['lightbulb', 'Light', 'bulb lamp'],
    ['washing-machine', 'Washing machine', 'laundry'],
    ['fridge', 'Fridge', 'refrigerator freezer'],
    ['television', 'TV', 'television'],
    ['car', 'Car', 'vehicle'],
    ['flower', 'Plant', 'flower garden soil'],
    // Misc
    ['speedometer', 'Speed', 'gauge speedometer'],
    ['clock-outline', 'Clock', 'time duration'],
    ['wifi', 'Wi-Fi', 'wifi network signal'],
    ['server', 'Server', 'computer'],
    ['alert', 'Alert', 'warning'],
].map(([name, title, keywords]) => ({id: `${ICON_PREFIX}${name}`, title, keywords}));

const ICON_IDS = new Set(ICONS.map(i => i.id));

/**
 * Gio.Icon for a stored icon id, or null if empty or unknown.
 * The "-symbolic" file suffix is what makes St and GTK recolor the icon.
 */
export function getIcon(extensionPath, id) {
    if (!ICON_IDS.has(id))
        return null;
    const name = id.slice(ICON_PREFIX.length);
    return Gio.FileIcon.new(Gio.File.new_for_path(
        GLib.build_filenamev([extensionPath, 'icons', `${name}-symbolic.svg`])));
}

export function loadEntries(settings) {
    return settings.get_value('entries').recursiveUnpack().map(e => ({
        topic: '', label: '', unit: '', color: '', icon: '', ...e,
    }));
}

export function saveEntries(settings, entries) {
    settings.set_value('entries', new GLib.Variant('aa{sv}', entries.map(e =>
        Object.fromEntries(Object.entries(e).map(([k, v]) => [k, new GLib.Variant('s', v)])))));
}

/** Convert the former 'topics' key, once: never when 'entries' has been set. */
export function migrateSettings(settings) {
    if (settings.get_user_value('entries') !== null)
        return;
    const topics = settings.get_value('topics').deepUnpack();
    if (topics.length > 0) {
        saveEntries(settings, topics.map(([topic, label, unit, color]) =>
            ({topic, label, unit, color, icon: ''})));
    }
}
