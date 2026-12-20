'use strict';
const {getMarkets}=require('./intraday.cjs');
const finite = n => Number.isFinite(n) ? n : null;
const userAgent = 'Meridian/1.3 (Stream Deck)';

async function json(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': userAgent },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('HTTP ' + res.status);
  }
  return res.json();
}

function limited(load, interval) {
  let pending, next = 0;
  return async () => {
    if (!pending || Date.now() >= next) {
      next = Date.now() + interval;
      pending = load();
    }
    return pending;
  };
}

// Home forecast and CAMS air quality by Open-Meteo (https://open-meteo.com/).
const {forecast,locationQuery}=require('./settings.cjs');
const place = locationQuery + '&forecast_days=2';
const forecastURL = 'https://api.open-meteo.com/v1/forecast' + place +
  '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_min,temperature_2m_max,precipitation_probability_max,uv_index_max' +
  '&hourly=temperature_2m,weather_code,is_day';
const airURL = 'https://air-quality-api.open-meteo.com/v1/air-quality' + place +
  '&hourly=european_aqi&current=european_aqi';
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: forecast.zone });

const getWeather = limited(async () => {
  const [weather, air] = await Promise.all([forecastURL, airURL].map(url => json(url).catch(() => null)));
  const daily = weather?.daily;
  if (!daily || daily.time?.length !== 2 || daily.time[0] !== localDate.format(Date.now())) return [];
  return daily.time.map((date, index) => {
    // Match local noon by its timestamp. A local day can have 23 or 25 hours.
    function reading(feed, name) {
      if (index === 0) return feed?.current?.time?.startsWith(date) ? finite(feed.current[name]) : null;
      const i = feed?.hourly?.time?.indexOf(date + 'T12:00');
      return finite(feed?.hourly?.[name]?.[i]);
    }
    return {
      temp: reading(weather, 'temperature_2m'),
      lo: finite(daily.temperature_2m_min?.[index]),
      hi: finite(daily.temperature_2m_max?.[index]),
      rain: finite(daily.precipitation_probability_max?.[index]),
      uv: finite(daily.uv_index_max?.[index]),
      aqi: reading(air, 'european_aqi'),
      code: reading(weather, 'weather_code'),
      isDay: reading(weather, 'is_day'),
      date
    };
  });
}, 10 * 60000);

module.exports = { getMarkets, getWeather };
