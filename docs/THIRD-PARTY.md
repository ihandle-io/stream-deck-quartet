# Third-party software, artwork and data

The notices below travel with Quartet. Each component retains its own terms. Keep the license files in the plugin folders when sharing a copy. The named projects and data providers do not sponsor or endorse Quartet.

## Weather and air quality

**Weather data by [Open-Meteo](https://open-meteo.com/).** Meridian uses [forecast data](https://open-meteo.com/en/docs) and [air-quality data](https://open-meteo.com/en/docs/air-quality-api) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It converts timestamps to local time, rounds values and groups hourly readings into charts and summaries.

European air quality uses **[CAMS ENSEMBLE](https://confluence.ecmwf.int/spaces/CKB/pages/202173092/CAMS+Regional+European+air+quality+analysis+and+forecast+data+documentation)** forecasts from the Copernicus Atmosphere Monitoring Service, delivered through Open-Meteo. The [air-quality documentation](https://open-meteo.com/en/docs/air-quality-api#citation) credits the contributing institutions. Outside Europe, model coverage and resolution differ. Readings are estimates.

Open-Meteo's [free API terms](https://open-meteo.com/en/terms) limit access to noncommercial use. Commercial deployments need an appropriate service arrangement. The data license and API access terms apply separately.

## Atlas

The two Earth textures use NASA Earth Observatory imagery. Atlas resamples each historical composite to 2160 × 1080 and stores compressed RGB data. The plugin's `MAPS.txt` gives the exact source images, projection and processing details.

- **Day** uses [Blue Marble, Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/), July 2004 with topography and bathymetry, produced by Reto Stöckli, NASA Earth Observatory, NASA Goddard Space Flight Center.
- **Night** uses [Black Marble, Earth at Night](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), 2016. NASA Earth Observatory imagery by Joshua Stevens using Suomi NPP VIIRS data from Miguel Román, NASA Goddard Space Flight Center.

See [NASA's media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) when reusing the imagery.

Atlas bundles [satellite.js 6.0.2](https://www.npmjs.com/package/satellite.js/v/6.0.2) under the MIT license in `satellite-LICENSE.txt`. It estimates ISS positions and passes locally using SGP4. On demand, it retrieves orbital elements for NORAD 25544 from [CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php) under its [usage policy](https://celestrak.org/usage-policy.php), with [SatNOGS DB](https://db.satnogs.org/satellite/XSKZ-5603-1870-9019-3066/) as a fallback. SatNOGS DB data are credited to Libre Space Foundation and contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The package includes no live orbital elements.

## Fonts and bundled libraries

| Where | Component and source | Included notices |
| --- | --- | --- |
| All four plugins | Glyph outlines derived from [Inter](https://github.com/rsms/inter) by the Inter Project Authors. The extracted outlines remain under SIL OFL 1.1. | `Inter-OFL.txt` in each plugin |
| Meridian on Windows | Unmodified [ical.js 2.2.1](https://registry.npmjs.org/ical.js/-/ical.js-2.2.1.tgz) for local calendars, distributed as `win-cal-ical.cjs` under MPL 2.0 | `win-cal-ical-LICENSE.txt` |
| Afterglow on Windows | Core, WinForms and x64 loader libraries from [Microsoft WebView2 SDK 1.0.3537.50](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50). The Edge WebView2 runtime is installed separately. | `windows/WebView2-LICENSE.txt` and `windows/WebView2-NOTICE.txt` |
| Prism | [gifenc 1.0.3 source](https://registry.npmjs.org/gifenc/-/gifenc-1.0.3.tgz), MIT. Includes an adaptation of [PnnQuant.js](https://github.com/mcychan/PnnQuant.js) and an LZW encoder. | `gifenc-LICENSE.txt`, `NOTICE.txt` and `THIRD-PARTY.txt` |
| Prism | [resvg-js 2.6.2 source](https://github.com/yisibl/resvg-js/tree/v2.6.2) and [resvg/usvg source](https://github.com/zimond/resvg/tree/3495d870), MPL 2.0. The two files from the [published WebAssembly package](https://registry.npmjs.org/@resvg/resvg-wasm/-/resvg-wasm-2.6.2.tgz) are unchanged. | `resvg-LICENSE.txt`, `NOTICE.txt` and `THIRD-PARTY.txt` |

Prism’s `THIRD-PARTY.txt` also covers [woff2](https://github.com/yisibl/woff2-rs/tree/88cce4c), both tiny-skia libraries, Rust and additional dependency notices. It distinguishes versions visible in the binary from a broader list reconstructed from upstream manifests. The wrapper release omits its own Cargo lockfile.

## Separate services and development tools

Meridian reads local market snapshots. Use data you are authorized to access and share. If you enable Google News RSS, headlines and links come from their respective publishers via [Google News](https://news.google.com/). Those services and connected desktop apps have their own terms. A copy of Quartet does not grant rights to redistribute their content.

The optional Windows updater requests market observations from [Yahoo Finance](https://finance.yahoo.com/), [AwesomeAPI](https://docs.awesomeapi.com.br/api-de-moedas), [Frankfurter](https://frankfurter.dev/), [Coinbase Exchange](https://docs.cdp.coinbase.com/exchange/introduction/welcome), [XAUS](https://xaus.com/), [B3](https://www.b3.com.br/), [STOXX](https://stoxx.com/), [FRED DJIA](https://fred.stlouisfed.org/series/DJIA) via [Autario](https://autario.com/) and [Market History](https://getmarkethistory.com/). Providers retain their own market-data and access terms. The Yahoo Finance chart endpoint is an experimental integration. Use an appropriate provider arrangement for your use, and keep quotes on your device. No downloaded prices or provider credentials ship with Quartet.

The repository uses [ws](https://github.com/websockets/ws) and [resvg-js](https://github.com/yisibl/resvg-js) for development. The npm development tree is separate from the packaged plugins. Stream Deck provides the Node.js runtime.
