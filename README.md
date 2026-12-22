# Stream Deck Quartet

**Four interactive layouts for Stream Deck + XL** · 36 keys · 6 dials · macOS and Windows

[Get the public beta](https://github.com/ihandle-io/stream-deck-quartet/releases) · [Mac setup](docs/Mac.txt) · [Windows setup](docs/Windows.txt) · [Permissions](PRIVACY.md) · [Contribute](CONTRIBUTING.md)

Tap New York, Berlin or São Paulo to spread its skyline across the Deck. The sky changes with the local sun and weather. Press the waveform to see what’s playing. The next four keys take you back a track, pause or resume, skip ahead and change repeat mode.

![New York at sunset with the five music controls, local weather and a sample track on the dial strip](docs/Skyline.png)

The preview uses the actual key and dial renderers with fictional weather and track information. [Playback support](docs/media.md) varies by app. On Mac, try Apple Music or Spotify. Windows uses the current system media session.

## Install the beta

1. Back up your profiles. Select the **Mac** ZIP for Apple silicon running macOS 14 or later, or the experimental **Windows** ZIP for Windows 11 x64. Use Stream Deck 8 or later. This profile requires the + XL model.
2. Extract the ZIP and read **START HERE.txt**. Review [permissions and data flow](PRIVACY.md). The Mac helpers are ad hoc signed and unnotarized. The Windows helpers are unsigned. Local security policies can block them.
3. Open the four `.streamDeckPlugin` files, then import **Quartet.streamDeckProfile**. Existing profiles that use the same plugin IDs also receive the new version.

The Mac performance and volume readers need Apple’s command line tools. Windows playback, calendars, automation, audio devices and the physical Deck still need a Windows hardware test. A clean download on a second Mac also needs verification.

## Explore the layouts

| Page | Main interaction | Leave |
| --- | --- | --- |
| Meridian | Press a reading, quote, date, city or weather key for a full-grid view | Bottom right opens Afterglow |
| Codex | Eight assistant shortcuts below the dashboard | Center returns to Meridian |
| Afterglow | Play the skyline or record a take | Bottom right opens Atlas |
| Atlas | Explore the Earth and city time zones | Bottom right opens Prism |
| Prism | Select, animate or export a print | Bottom right opens Meridian |

Use [Windows setup](docs/Windows.txt) or [Mac setup](docs/Mac.txt). The Windows notes cover [calendar](docs/calendar-windows.md), [audio and telemetry](docs/audio-metrics.md), [desktop shortcuts](docs/windows-controls.md) and [creative layouts](docs/creative-windows.md).

### Meridian on Windows

![Dashboard with synthetic system, quote, weather and audio readings](docs/Windows-Home.png)

Version 2.1.1 adds MSI Center CPU temperature readings, an NVIDIA temperature fallback and an optional PresentMon watcher that keeps recording when a game loses focus. See [audio and performance setup](docs/audio-metrics.md).

Version 2.1.2 includes an optional Windows market updater with intraday currencies, stock and index samples, Bitcoin and gold. See [market updater setup](docs/markets.md).

Calendar titles appear as **Busy** by default. The home forecast starts in Berlin. Customize both in [settings](docs/settings.md). The nine quote keys read a [local market file](docs/markets.md). The example above uses synthetic prices. News lookups are optional.

Weather data by [Open-Meteo](https://open-meteo.com/). Air quality from CAMS ENSEMBLE via Open-Meteo. See [attribution and service terms](docs/THIRD-PARTY.md) before deploying the weather integration commercially.

## Project map

- `plugins/` holds the shared Node.js plugins, renderers, media, fonts, platform adapters and precompiled helpers. The source manifests support both platforms. Platform builds select only the appropriate helpers and adjust names, buttons and tooltips.
- `profiles/` contains the four sanitized Mac export templates. These are build inputs. The build combines them, generates new identifiers and replaces cross-profile links with page jumps. Use the resulting **Quartet** profile for installation.
- `native/mac/` holds Swift sources, the app plist and the original Focus shortcut. `native/windows/` holds C# sources. The app-specific files in the plugins select the correct platform at runtime.
- `tools/build.py` creates the two packages from those shared inputs. The independent `Meridian Day` screen for charts, clocks, calendar and weather remains embedded in Meridian.
- `tests/` includes offline fixtures for the four plugins. `docs/` contains user notes, build details and known limitations.

## Build and test

Python 3.9 or later can assemble both releases using the supplied binaries, with no external Python packages. From the project root run the following command on macOS, or use `py -3 tools/build.py` on Windows.

```sh
python3 tools/build.py
```

Look in `dist/Windows` and `dist/Mac`. Pass `--platform windows` or `--platform mac` for one target. Add `--cli /path/to/streamdeck` to validate all generated manifests using Elgato’s CLI. Use `--out` for a different destination. Builds only assemble files in the chosen output area. They do not install plugins or change profiles.

For the test suite, use Node 24, then run these commands. The Windows preview expects the default Windows build path. On Windows, set the PYTHON environment variable if the interpreter command differs from python.

```sh
npm ci
npm test
npm run preview
```

The preview is rendered from the actual Windows profile using synthetic data. Shared code lives in the plugin directories, so a change to calendar navigation, market charts or the city artwork goes into both builds. Keep action UUIDs stable to preserve existing assignments. Do not edit the generated packages.

## Releases and licensing

See [build notes](docs/build.md) for native prerequisites and [contributing](CONTRIBUTING.md) for checks. To assemble a release, synchronize the versions in the npm manifests and four plugin manifests, commit the tested changes, then run `python3 tools/release.py --cli /path/to/streamdeck` from a clean checkout. It packages both platforms, the tracked source and checksums under `dist/release/`. Tag the verified commit and upload those four files together.

Quartet’s original code is available under the [MIT License](LICENSE). Bundled libraries, fonts, artwork and data retain their [own terms](docs/THIRD-PARTY.md). For sensitive issues, use [private reporting](SECURITY.md).
