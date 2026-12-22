# Quartet privacy and permissions

Quartet 2.1.2 public beta runs four plugins on your computer. They exchange button events, images and dial updates with the local Stream Deck app. Quartet has no analytics service or developer-operated account server.

**Before sharing a screen**, check the physical Deck, Stream Deck editor and any preview windows. Calendar blocks, city labels, media information, usage limits and market data may be visible there. You can use the clocks, instrument, globe and print studio without connecting a calendar or an assistant account.

## Defaults and network requests

| Feature | When it connects | What the request contains |
| --- | --- | --- |
| Home weather and expanded forecast | When weather is visible | [Open-Meteo](https://open-meteo.com/) receives the configured coordinates, time zone and requested weather or air quality fields. The default is central Berlin. Air quality uses [CAMS](https://atmosphere.copernicus.eu/) data via Open-Meteo. |
| Skyline clocks | While viewing a city skyline | Open-Meteo receives that city’s fixed coordinates and requested forecast fields. |
| Atlas | When using ISS mode | CelesTrak or SatNOGS receives a request for satellite 25544. Pass estimates use the selected city on the computer. |
| Market news | Only with `marketNews` set to `true` | Google News RSS receives a predefined search query for the selected market and regional language settings. Opening a link uses your browser. |
| Optional Windows market updater | After enabling its scheduled task, at sign-in and every ten minutes | Yahoo Finance, AwesomeAPI, Frankfurter, Coinbase Exchange, XAUS, B3, STOXX, Autario and Market History may receive instrument symbols, historical date ranges, intervals and ordinary request metadata. |
| Assistant usage | When the Usage key is visible and a compatible CLI is available | The local Codex CLI can contact OpenAI using your existing sign-in to retrieve account usage limits. Quartet does not request conversation history for this feature. |

The providers can see your network address and normal request metadata. Meridian does not use your device location. Use city-center coordinates instead of a home address. Quotes and chart points come from a local JSON file that you choose. Quartet does not upload that file, calendar contents, instrument recordings or prints to these providers.

Some keys intentionally open an app or website. Holding the first Atlas dial opens the selected location in Apple Maps on Mac or Google Maps on Windows. The Windows weather shortcut defaults to MSN Weather for Berlin and ChatGPT can open chatgpt.com. External apps, browsers, Elgato integrations, WebView2 and signed-in services have their own privacy and synchronization settings.

## What local controls can access

**Calendar.** Linking events is optional. On macOS, EventKit requires Full Calendar Access for reading. Meridian Calendar reads the requested date range and does not edit events. On Windows, you can supply local ICS exports or explicitly enable the default calendar from a running classic Outlook session. Those exports can contain sensitive information beyond what the Deck displays. Keep them private.

The provider can process titles even when the Deck says **Busy**. By default Meridian replaces titles with **Busy** before building the display. Time blocks, dates, calendar colors and event counts stay visible. Set `showEventTitles` to `true` to reveal names. Opening your calendar app can show its full contents independently of this setting.

**Assistant and clipboard.** Assistant controls inspect desktop app controls and may read composer text, window or conversation identifiers and selected menu items to identify the intended action. Recap inserts a fixed prompt as an unsent draft. The Mac helper can temporarily use the clipboard and attempt to restore it. Holding Recap replaces the clipboard on both platforms. Clipboard history, app drafts and cloud sync can retain content independently. Dictate can start voice input through the selected app. Check which conversation and account are active before pressing a key.

**Audio and media.** The mixer reads and changes device levels and mute states. On Windows it also matches process names to audio sessions. On macOS the extra mixer dials communicate with Wave Link on the local computer. After a skyline media key press, the helper can read player, track, artist, playback and repeat information while that view remains open. The Mac helper may check which processes are producing sound. Afterglow records instrument events and synthesizes a WAV file. Neither the mixer nor the instrument records microphone audio.

**Performance and system controls.** The dashboard reads local usage counters, network byte totals, battery status and supported temperature sensors, including compatible MSI Center and NVIDIA driver sensors. Its history stays in memory for up to six hours. FPS can use a foreground game’s Metal readings on Mac or a designated PresentMon CSV on Windows. If you run the optional Windows game watcher, it captures frame intervals for games locally, including while they are in the background. Its CSV contains application names, process IDs and frame data. System keys can launch apps, change Do Not Disturb or prevent sleep temporarily. Mac Focus can read the local Do Not Disturb status and invokes the Meridian Focus shortcut on a key press. Windows can launch your custom shortcuts from the Meridian Apps folder. Keep only trusted shortcuts there.

**Permissions.** macOS can ask for Calendars, Automation or Accessibility permissions. Accessibility permits control of other apps. Only approve helpers and actions you trust. Revoke these permissions in System Settings → Privacy & Security. On Windows, desktop controls use the current user’s session. Desktop automation and endpoint volume changes can affect other apps. No feature requires disabling system security protections.

## Files on your computer

| Content | macOS | Windows |
| --- | --- | --- |
| Optional settings | `~/Library/Application Support/Meridian/settings.json` | `%APPDATA%\Meridian\settings.json` |
| Calendar and app overrides | Calendar permissions and Shortcuts are managed by macOS | `%APPDATA%\Meridian\calendar` and `%APPDATA%\Meridian\Apps` |
| Meridian status log | `~/Library/Logs/Meridian` | `%LOCALAPPDATA%\Meridian\Logs` |
| Optional game watcher and frame data | — | `%LOCALAPPDATA%\Meridian\PresentMon` |
| Optional market update scripts, snapshot and error log | — | `%APPDATA%\Meridian` |
| Afterglow studio settings and best score | `~/Library/Application Support/Afterglow` | `%LOCALAPPDATA%\Afterglow`, also used for the Stage WebView2 profile |
| Atlas orbit cache | `~/Library/Caches/AtlasDeck` | `%LOCALAPPDATA%\AtlasDeck\Cache` |
| Prism gallery | `~/Library/Application Support/PrismDeck` | `%LOCALAPPDATA%\PrismDeck` |
| Other status logs | `~/Library/Logs/` under Afterglow, AtlasDeck and PrismDeck | The corresponding plugin folders under `%LOCALAPPDATA%` |
| Recordings and prints | `~/Music/Afterglow` and `~/Pictures/Prism` | `%USERPROFILE%\Music\Afterglow` and `%USERPROFILE%\Pictures\Prism` |

The Mac calendar reader sends results through a temporary private pipe. Status logs can include timestamps, visible key types, app availability, paths and diagnostic errors. Review logs before sharing. Stream Deck stores its own profile and plugin data. Backups or redirected folders can also retain copies.

## Turning features off

Quit Stream Deck before changing the files. Remove the settings file to restore defaults, including hidden event titles and disabled news. To stop reading calendar data, revoke calendar permission on Mac or remove the supplied ICS and Outlook opt-in files on Windows. Remove the optional Focus shortcut in Shortcuts if you no longer use it. Disable or delete the separate Meridian Market Updates task in Task Scheduler to stop quote-provider requests.

Uninstall the profile and plugins through Stream Deck. To clear separate local data, review the folders above and remove only the files you no longer need. Back up any wanted gallery, recordings or prints first. Keep user settings, market snapshots and calendar exports out of public repositories and support attachments.
