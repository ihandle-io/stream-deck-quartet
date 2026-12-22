# Quotes and charts

Meridian reads a local file supplied by you. On a fresh install the nine market keys say **Add data**. The screenshot in the README uses fictional data. An optional Windows updater can populate the file with recent public market observations.

## Optional automatic updates on Windows

The Windows ZIP includes a **Market Updates** folder. Use these files only if you are authorized to access the data providers listed below. The updater runs separately from Stream Deck and stores quotes in your Windows user profile.

1. Install Stream Deck 8 and the Meridian plugin. The updater uses the existing Node 24 runtime.
2. Open PowerShell in the **Market Updates** folder. Run `./Setup-MarketUpdates.ps1` to configure the local file and the Windows task. The setup preserves other Meridian settings. If you already use a different quote file, add `-UseManagedSnapshot` only if you want to switch to the managed feed.
3. Restart Stream Deck completely. The **Meridian Market Updates** task runs at sign-in and every ten minutes in your user session. It keeps two weeks of sampled intraday detail, with daily observations retained for up to a year as available.
4. To refresh immediately, open Task Scheduler and run **Meridian Market Updates**. To stop automatic refreshes, disable or delete that task. The existing local quote file remains available to Meridian.

The setup selects `%APPDATA%\Meridian\markets.json`. For manual setup, including PCs where PowerShell scripts are restricted, copy `update-markets.cjs` and `launch-market-updates.vbs` into `%APPDATA%\Meridian`, set `marketFile` to the full path of `markets.json`, and double-click `launch-market-updates.vbs` for an initial refresh. In Task Scheduler, create a task for your signed-in user with an action that runs `wscript.exe` using arguments `//B //NoLogo "<full path to launch-market-updates.vbs>"`. Set a logon trigger and a time trigger that repeats every ten minutes. The launcher locates the newest available Node 24 or later runtime.

| Instruments | Sources |
| --- | --- |
| EUR/BRL, USD/BRL, EUR/USD | Yahoo Finance chart data, with AwesomeAPI bid and Frankfurter ECB daily-reference fallbacks |
| Ibovespa, Dow, STOXX Europe 600, ANT | Yahoo Finance chart data, with individual historical closing-price fallbacks |
| BTC/USD | Coinbase Exchange spot and hourly history |
| Gold | XAUS spot and historical USD per troy ounce, converted to USD per gram |

Intraday data can be delayed by the provider. The updater uses provider timestamps, keeps the last observation while an exchange is closed, and retains newer observations if a fallback returns older data. Yahoo Finance's chart endpoint can change without notice. If a provider is unavailable, Meridian uses its most recent valid sample. See [third-party services](THIRD-PARTY.md) for data sources.

## Use your own quote file

1. Save the example below as `markets.json` in a local folder. Use a full path you control.
2. In [Meridian settings](settings.md), set `marketFile` to that path. Use forward slashes or double each backslash in Windows JSON. Restart Stream Deck after changing settings.
3. On Home, tap EUR/BRL for a chart. Hold the key for the last sample time in Berlin. The date on an old quote takes precedence over the percentage. Rotate the chart range dial to explore the available history.

These three synthetic observations are one minute apart. Dates in a real file should reflect the time the quote was observed.

```json
{
  "eur": {
    "previous": 6.08,
    "weekAgo": 6.12,
    "points": [
      [1704096000000, 6.04],
      [1704096060000, 6.07],
      [1704096120000, 6.05]
    ]
  }
}
```

Each point is a pair of Unix milliseconds and a positive price. Use a dot for the decimal separator in the file. The keys format prices with a decimal comma. The newest point supplies the Home value. Charts need two points in the selected time span, measured back from the newest observation. One day shows up to 24 hours. Highs and lows are sampled values. Missing intervals have no additional observations.

| Key | Unit |
| --- | --- |
| `eur`, `usd`, `eurusd` | BRL per EUR, BRL per USD, USD per EUR |
| `btc`, `ant` | USD per Bitcoin, USD per Anthropic share |
| `ibov`, `dow`, `stoxx` | Ibovespa, Dow Jones Industrial Average and STOXX Europe 600 index points |
| `gold` | USD per gram of gold |

Optional fields `previous` and `weekAgo` are reference prices for percentage changes. Optional `volume` is rolling 24-hour USD volume for Bitcoin or shares traded for Anthropic. Supply only instruments and data you are authorized to use. Verify units with your provider.

For automatic updates, have your provider or export script write a new file and rename it over the previous one. Meridian checks roughly every two minutes while the dashboard is visible. A chart may reuse a cached reading. The UTF-8 JSON must be a regular file under 8 MiB with at most 100,000 observations per instrument. Keep provider credentials outside Meridian. Malformed updates may leave a saved reading on the Deck.

Optional Google News RSS headlines are off by default. See [settings](settings.md) for the opt-in. A market chart works without headlines.
