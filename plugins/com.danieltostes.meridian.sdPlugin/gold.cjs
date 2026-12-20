'use strict';

// XAU spot and GC futures are quoted in USD per troy ounce.
const gramsPerTroyOunce = 31.1034768;
const usdPerGram = price => price / gramsPerTroyOunce;

function goldDayPerGram(day) {
  const converted = {
    ...day,
    points: day.points.map(([time, price]) => [time, usdPerGram(price)])
  };
  for (const field of ['open', 'previous', 'reference', 'high', 'low', 'yearHigh', 'yearLow']) {
    if (Number.isFinite(day[field])) converted[field] = usdPerGram(day[field]);
  }
  return converted;
}

module.exports = { usdPerGram, goldDayPerGram };
