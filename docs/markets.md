# Quotes and charts

Meridian reads a local file supplied by you. On a fresh install the nine market keys say **Add data**. The screenshot in the README uses fictional data. No quote service or brokerage account is included.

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
