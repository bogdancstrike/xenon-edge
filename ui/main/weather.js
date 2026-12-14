// Xenon-Edge main process: the weather the dashboard's weather tile shows.
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { ipcMain } = require('electron');

// Needs nothing from main.js: it only has to be started once.
module.exports = function register() {
  // ---- Weather for the dashboard's weather widget (Open-Meteo, no account).
  // Fetched here because the panel window's content policy allows no network.
  // Only the city name the user typed into the widget leaves the machine.
  const weatherMemo = new Map();
  async function fetchJson(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`weather service answered ${r.status}`);
    return r.json();
  }
  ipcMain.handle('weather', async (_e, q) => {
    const city = String((q && q.city) || '').trim().slice(0, 80);
    const units = q && q.units === 'f' ? 'f' : 'c';
    if (!city) return { ok: false, error: 'set a city in the tile’s settings' };
    const key = `${city.toLowerCase()}|${units}`;
    const hit = weatherMemo.get(key);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.value;
    try {
      const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(city)}`);
      const place = geo.results && geo.results[0];
      if (!place) return { ok: false, error: `no place called “${city}”` };
      const f = await fetchJson('https://api.open-meteo.com/v1/forecast'
        + `?latitude=${place.latitude}&longitude=${place.longitude}&timezone=auto&forecast_days=10`
        + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max,uv_index_max'
        + (units === 'f' ? '&temperature_unit=fahrenheit' : ''));
      const value = {
        ok: true,
        place: [place.name, place.country_code].filter(Boolean).join(', '),
        temp: f.current.temperature_2m, feels: f.current.apparent_temperature,
        code: f.current.weather_code, wind: f.current.wind_speed_10m,
        daily: (f.daily.time || []).map((date, i) => ({
          date, code: f.daily.weather_code[i], max: f.daily.temperature_2m_max[i], min: f.daily.temperature_2m_min[i],
          sunrise: (f.daily.sunrise || [])[i] || '', sunset: (f.daily.sunset || [])[i] || '',
          rain: (f.daily.precipitation_probability_max || [])[i], wind: (f.daily.wind_speed_10m_max || [])[i], uv: (f.daily.uv_index_max || [])[i],
        })),
      };
      weatherMemo.set(key, { at: Date.now(), value });
      return value;
    } catch (err) {
      return { ok: false, error: err.name === 'TimeoutError' ? 'the weather service did not answer' : err.message };
    }
  });

};
