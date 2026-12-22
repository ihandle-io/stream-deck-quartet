# Engineering notes for Quartet 2.1.2 public beta

## Package layout

The shared source builds separate packages for Apple silicon macOS and Windows 11 x64. Use Python 3.9 or newer to run `python3 tools/build.py` from the source root. On Windows use `py -3 tools/build.py`. Add `--cli` with the path to Elgato’s Stream Deck CLI to validate the manifests. The build writes to `dist/Mac` and `dist/Windows` unless you set `--out`. It does not install anything.

Each plugin archive has one reverse-DNS `.sdPlugin` root. The packager selects platform-specific files, keeps the Calendar app bundle together and sets Mac helper execute bits in the ZIP. The plugin IDs remain stable across upgrades. Reinstalling the same ID affects existing profiles too.

The combined profile targets Stream Deck + XL model 20GBX9901. Each of its five pages has 36 keys and six dials. The builder checks navigation, actions and static image references. It generates page IDs and uses built-in page jumps. Meridian’s separate detail profile is embedded in the plugin. Windows uses Meridian’s native assistant and app controls. Mac retains Elgato’s ChatGPT & Codex actions.

## Native dependencies

Stream Deck supplies the Node.js runtime. Use Stream Deck 8 or later for the profile. Helpers are prebuilt. The following notes separate runtime requirements from optional rebuild tools.

### macOS

Use Apple silicon with macOS 14 or newer. Meridian invokes [Apple’s developer-tools Python](https://docs.python.org/3/using/mac.html) at `/usr/bin/python3` for the default audio controls and performance helpers. Xcode or its Command Line Tools may be required. Wave Link 3 supplies the additional mixer channels. Temperature support depends on matching sensor keys. The current sensor map targets the base M4. Game FPS requires a compatible foreground game and macOS Metal tracing tools.

The Mac binaries are signed ad hoc. They have no Developer ID or notarization. [Gatekeeper](https://support.apple.com/en-us/102445) can prevent a downloaded helper from running. Do not disable security protections to install a plugin. A public production distribution should use a trusted signing and notarization process and be tested on a clean machine.

The Swift sources in `native/mac` provide MacChat, Meridian Calendar, the media helper, Afterglow Synth and Stage, and Prism Proof. Build with Swift and a compatible macOS SDK. For Calendar, preserve the embedded and bundle privacy descriptions, keep the helper at `Meridian Calendar.app/Contents/MacOS/Events`, and sign and verify the whole bundle before packaging. For media, preserve the Automation usage description. Changes to helper signatures or locations can require renewed consent. No signing keys ship with Quartet.

### Windows

The desktop helpers target .NET Framework 4.8. Stage also requires the x64 Microsoft Edge WebView2 runtime. The custom executables are unsigned. Windows or organizational policy can block them.

For a rebuild use Roslyn from the .NET 8 SDK with Microsoft .NET Framework 4.8 reference assemblies. Set `CSC` to the SDK’s `Roslyn/bincore/csc.dll` and `NET48` to the reference directory. Run `python3 tools/compile-desktop.py` for the Meridian desktop helper. See [mixer and metrics](audio-metrics.md), [media](media.md) and [creative helpers](creative-windows.md) for component-specific requirements.

The original desktop and creative builds used SDK 8.0.428, .NET Framework reference package 1.0.3 and WebView2 SDK 1.0.3537.50. The reference package matched NuGet’s catalog SHA-512. Its offline signature validation reported legacy timestamp trust and expired countersignature warnings on Mac. These build-only reference files do not ship in the packages. The WebView2 package passed signature validation.

## Verification

Use Node 24 and run `npm ci` followed by `npm test`. Installation of development dependencies contacts the package registry. The test suite uses synthetic data and isolates native integrations. Tests specific to macOS skip other hosts.

- `tests/settings.cjs` simulates both platforms, checks default and opt-in calendar labels, and tests weather requests and local-day boundaries with mock responses.
- Windows routing tests use a disposable process, a sample ICS file and mocked native calls. Mac routing tests use temporary modules and simulated events. Check the real hardware separately.
- Creative tests cover rendering and export formats. The optional `tests/creative-audio.cjs` can compare PCM from the two packaged synths using a .NET 8 host on Apple silicon.
- Native Windows checks are opt-in. The [acceptance checklist](windows-controls.md) covers controls and app integration. The optional `node tests/win-audio-metrics.cjs --windows-read-only` polls real audio and performance devices on Windows.
- `tests/market-updater.cjs` exercises the optional Windows quote updater with synthetic responses, including delayed quotes, historical retention and fallback behavior. The Windows ZIP includes a separate optional setup folder.

Windows live playback, user interface automation, calendars, media sessions and physical hardware remain unverified on Windows. Tests on a development Mac do not establish fresh-install behavior under security quarantine. Keep a backup of existing profiles before testing updates.

## Configuration and data

See [settings](settings.md), [market files](markets.md), [media controls](media.md) and the [privacy notes](../PRIVACY.md). Home weather and skyline forecasts use [Open-Meteo](https://open-meteo.com/), with air quality from [CAMS](https://atmosphere.copernicus.eu/). Quotes come from a local file. Google News RSS is optional. The packages retain the applicable font, map, renderer, calendar, satellite, WebView2 and GIF library notices.
