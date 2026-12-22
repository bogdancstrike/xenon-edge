// Feed for the weather tiles (Open-Meteo, no account). Only the city name the
// user typed into the widget leaves the machine.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { getJson, geocode } = require('./feed-http').client({ ms: 8000 });

const FEEDS = {
  async weather(q) {
    const city = String(q.city || '').trim().slice(0, 80);
    if (!city) throw new Error('set a city in the tile’s settings');
    const place = await geocode(city);
    const f = await getJson('https://api.open-meteo.com/v1/forecast'
      + `?latitude=${place.latitude}&longitude=${place.longitude}&timezone=auto&forecast_days=10`
      + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max,uv_index_max'
      + (q.units === 'f' ? '&temperature_unit=fahrenheit' : ''), { who: 'the weather service' });
    const day = (key, i, none) => { const v = (f.daily[key] || [])[i]; return v === undefined ? none : v; };
    return {
      place: [place.name, place.country_code].filter(Boolean).join(', '),
      temp: f.current.temperature_2m, feels: f.current.apparent_temperature,
      code: f.current.weather_code, wind: f.current.wind_speed_10m,
      daily: (f.daily.time || []).map((date, i) => ({
        date, code: day('weather_code', i), max: day('temperature_2m_max', i), min: day('temperature_2m_min', i),
        sunrise: day('sunrise', i, ''), sunset: day('sunset', i, ''),
        rain: day('precipitation_probability_max', i), wind: day('wind_speed_10m_max', i), uv: day('uv_index_max', i),
      })),
    };
  },
};

module.exports = { FEEDS, TTL: { weather: 15 } };
