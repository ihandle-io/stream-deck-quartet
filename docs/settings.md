# Meridian settings

Meridian works without a settings file. By default the home forecast shows Berlin, event titles appear as **Busy**, market news is off, and no quote file is selected.

## Change your settings

Create the Meridian folder if needed. Save a plain UTF-8 file called `settings.json` at the path for your operating system.

| Platform | File |
| --- | --- |
| macOS | `~/Library/Application Support/Meridian/settings.json` |
| Windows | `%APPDATA%\Meridian\settings.json` |

Here is a complete example using Tokyo for weather and keeping event titles private.

```json
{
  "forecast": {
    "label": "Tokyo",
    "lat": 35.68,
    "lon": 139.69,
    "zone": "Asia/Tokyo"
  },
  "showEventTitles": false,
  "marketFile": "",
  "marketNews": false
}
```

Quit Stream Deck completely and reopen it after a change. The plugin reads the file once at startup. You can omit any top-level setting to use its default. To reset everything, remove the file and restart Stream Deck.

Use a regular file up to 16 KiB, without comments or trailing commas. Malformed JSON and unreadable files fall back to defaults. Boolean settings require the literal JSON value `true` to enable them. Keep the file outside your plugin and source folders. Avoid sharing it in a bug report.

## Home forecast

Set all four forecast fields together. Latitude and longitude are numbers in decimal degrees from −90 to 90 and −180 to 180 respectively. Use a recognized IANA time zone such as `America/Sao_Paulo`. Pick a short Latin-script label of up to 24 characters using the Latin-1 character set. Invalid or incomplete locations revert to Berlin as a unit.

Weather and air quality requests send your coordinates and time zone to [Open-Meteo](https://open-meteo.com/). A nearby city center is usually sufficient. Meridian does not ask for device location. The **EU AQI** tile uses the European index scale. Air quality data comes from the [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/) via Open-Meteo.

The setting covers the home weather keys and expanded forecast. The three skyline clocks, calendar cities, system history and market time labels keep their original zones. The Mac weather shortcut opens Apple Weather. The Windows **PC** weather shortcut opens MSN Weather for Berlin unless you provide a `weather.lnk` shortcut as described in [Windows controls](windows-controls.md).

## Calendar privacy

Setting `showEventTitles` to `true` allows event names on the keys and dial displays. Anyone viewing your Deck, Stream Deck app or shared screen may see them. **Busy** still shows scheduling information such as times, counts and colors. The calendar source can read the original titles regardless of the display setting. Windows items already redacted by the reader stay redacted.

- On macOS, press **Link events** if you want calendar entries. EventKit requires Full Calendar Access for reading events. The helper only reads them. Revoke access in System Settings → Privacy & Security → Calendars.
- On Windows, use [local calendar exports or classic Outlook](calendar-windows.md). Remove the imported files and the Outlook opt-in file to stop those sources.

## Markets

Set `marketFile` to the absolute path of a trusted local JSON snapshot. Use a local drive, escape Windows backslashes in JSON, and expand any home-directory shortcut yourself. URLs, UNC shares and relative paths are rejected. The settings file holds a path, never an API key. See [market files](markets.md) for the expected format and the optional Windows quote updater.

Set `marketNews` to `true` only if you want the optional Google News RSS lookup for market topics. The query identifies a market topic. Your quote file stays local.
