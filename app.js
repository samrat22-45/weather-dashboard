"use strict";

/* ---------- Settings: all API addresses and messages live here ---------- */
var API = {
  geocoding: "https://geocoding-api.open-meteo.com/v1/search",
  forecast: "https://api.open-meteo.com/v1/forecast"
};
var STORAGE_KEY = "lastCity";
var TIMEOUT_MS = 10000;

var MESSAGES = {
  empty: "Type a city name.",
  tooShort: "Enter at least 2 letters.",
  badChars: "City names can only contain letters, spaces, hyphens and apostrophes.",
  notFound: "City not found. Check the spelling and try again.",
  searchDown: "The search service is not responding.",
  forecastDown: "Could not load the forecast.",
  forecastBad: "The forecast came back in a format we could not read.",
  network: "Network problem. Check your internet connection and try again.",
  unknown: "Something went wrong. Please try again."
};

/* ---------- Weather codes (WMO) turned into text labels and icon names ---------- */
var WEATHER_CODES = {
  0: { label: "Clear sky", icon: "clear" },
  1: { label: "Mainly clear", icon: "clear" },
  2: { label: "Partly cloudy", icon: "partly" },
  3: { label: "Overcast", icon: "cloud" },
  45: { label: "Fog", icon: "fog" },
  48: { label: "Freezing fog", icon: "fog" },
  51: { label: "Light drizzle", icon: "rain" },
  53: { label: "Drizzle", icon: "rain" },
  55: { label: "Heavy drizzle", icon: "rain" },
  56: { label: "Freezing drizzle", icon: "rain" },
  57: { label: "Heavy freezing drizzle", icon: "rain" },
  61: { label: "Light rain", icon: "rain" },
  63: { label: "Rain", icon: "rain" },
  65: { label: "Heavy rain", icon: "rain" },
  66: { label: "Freezing rain", icon: "rain" },
  67: { label: "Heavy freezing rain", icon: "rain" },
  71: { label: "Light snow", icon: "snow" },
  73: { label: "Snow", icon: "snow" },
  75: { label: "Heavy snow", icon: "snow" },
  77: { label: "Snow grains", icon: "snow" },
  80: { label: "Light rain showers", icon: "rain" },
  81: { label: "Rain showers", icon: "rain" },
  82: { label: "Heavy rain showers", icon: "rain" },
  85: { label: "Light snow showers", icon: "snow" },
  86: { label: "Heavy snow showers", icon: "snow" },
  95: { label: "Thunderstorm", icon: "storm" },
  96: { label: "Thunderstorm with hail", icon: "storm" },
  99: { label: "Severe thunderstorm with hail", icon: "storm" }
};

function describeCode(code) {
  return WEATHER_CODES[code] || { label: "Unknown", icon: "cloud" };
}

/* ---------- Page elements ---------- */
var formEl = document.getElementById("form");
var cityInput = document.getElementById("city");
var searchBtn = document.getElementById("search-btn");
var statusEl = document.getElementById("status");
var currentEl = document.getElementById("current");
var forecastSection = document.getElementById("forecast-section");
var forecastList = document.getElementById("forecast");

/* An error whose message is safe and friendly to show to the user */
class AppError extends Error {}

/* ---------- SVG icons built with the DOM (no innerHTML, no emoji) ---------- */
var SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs) {
  var el = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, attrs[key]); });
  return el;
}

function cloudShape() {
  var g = svgEl("g", { "class": "i-cloud" });
  g.appendChild(svgEl("circle", { cx: 26, cy: 38, r: 9 }));
  g.appendChild(svgEl("circle", { cx: 37, cy: 32, r: 12 }));
  g.appendChild(svgEl("circle", { cx: 47, cy: 40, r: 8 }));
  g.appendChild(svgEl("rect", { x: 17, y: 38, width: 38, height: 11, rx: 5.5 }));
  return g;
}

function sunShape(cx, cy, r) {
  var g = svgEl("g");
  g.appendChild(svgEl("circle", { "class": "i-sun", cx: cx, cy: cy, r: r }));
  for (var i = 0; i < 8; i++) {
    var angle = (i * Math.PI) / 4;
    g.appendChild(svgEl("line", {
      "class": "i-ray",
      x1: cx + Math.cos(angle) * (r + 4), y1: cy + Math.sin(angle) * (r + 4),
      x2: cx + Math.cos(angle) * (r + 9), y2: cy + Math.sin(angle) * (r + 9)
    }));
  }
  return g;
}

function liftedCloud(dy) {
  var g = svgEl("g", { transform: "translate(0," + dy + ")" });
  g.appendChild(cloudShape());
  return g;
}

function makeIcon(kind) {
  var svg = svgEl("svg", { viewBox: "0 0 64 64", "aria-hidden": "true", focusable: "false" });

  if (kind === "clear") {
    svg.appendChild(sunShape(32, 32, 11));
  } else if (kind === "partly") {
    svg.appendChild(sunShape(24, 24, 8));
    svg.appendChild(cloudShape());
  } else if (kind === "fog") {
    svg.appendChild(liftedCloud(-6));
    [46, 52, 58].forEach(function (y) {
      svg.appendChild(svgEl("line", { "class": "i-fog", x1: 18, y1: y, x2: 52, y2: y }));
    });
  } else if (kind === "rain") {
    svg.appendChild(liftedCloud(-6));
    [24, 34, 44].forEach(function (x) {
      svg.appendChild(svgEl("line", { "class": "i-rain", x1: x, y1: 48, x2: x - 3, y2: 57 }));
    });
  } else if (kind === "snow") {
    svg.appendChild(liftedCloud(-6));
    [24, 34, 44].forEach(function (x, i) {
      svg.appendChild(svgEl("circle", { "class": "i-snow", cx: x, cy: i === 1 ? 56 : 51, r: 3 }));
    });
  } else if (kind === "storm") {
    svg.appendChild(liftedCloud(-8));
    svg.appendChild(svgEl("polygon", { "class": "i-bolt", points: "35,42 27,54 33,54 30,63 42,49 35,49 39,42" }));
  } else {
    svg.appendChild(cloudShape());
  }
  return svg;
}

/* ---------- Data layer ---------- */
// One helper for every request: handles timeout, network failure and bad responses.
async function fetchJson(url, failMessage) {
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
  var res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } catch (err) {
    throw new AppError(MESSAGES.network);   // offline, blocked or timed out
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new AppError(failMessage);   // always check res.ok before reading JSON
  try {
    return await res.json();
  } catch (err) {
    throw new AppError(failMessage);
  }
}

async function findCity(name) {
  var url = API.geocoding + "?count=1&language=en&format=json&name=" + encodeURIComponent(name);
  var data = await fetchJson(url, MESSAGES.searchDown);
  if (!data.results || !data.results.length) throw new AppError(MESSAGES.notFound);
  var c = data.results[0];
  return { name: c.name, region: c.admin1 || "", country: c.country || "", lat: c.latitude, lon: c.longitude };
}

async function getWeather(lat, lon) {
  var url = API.forecast +
    "?latitude=" + encodeURIComponent(lat) +
    "&longitude=" + encodeURIComponent(lon) +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min" +
    "&forecast_days=5&timezone=auto";
  var data = await fetchJson(url, MESSAGES.forecastDown);
  if (!data.current || !data.daily || !Array.isArray(data.daily.time)) {
    throw new AppError(MESSAGES.forecastBad);
  }
  return data;
}

/* ---------- Validation ---------- */
function validate(query) {
  if (!query) return MESSAGES.empty;
  if (query.length < 2) return MESSAGES.tooShort;
  if (!/^[\p{L}\s.,'\u2019-]+$/u.test(query)) return MESSAGES.badChars;
  return "";
}

/* ---------- Showing results (textContent only) ---------- */
function setStatus(message, state) {
  statusEl.textContent = message;
  statusEl.dataset.state = state || "";
}

function setLoading(isLoading) {
  searchBtn.disabled = isLoading;
  searchBtn.textContent = isLoading ? "Searching..." : "Search";
}

function hideResults() {
  currentEl.hidden = true;
  forecastSection.hidden = true;
}

function round(value) {
  return Math.round(Number(value));
}

// "2026-11-28" -> a Date in local time (new Date("2026-11-28") would be read as UTC)
function parseDay(text) {
  var parts = text.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function renderCurrent(city, weather) {
  var cur = weather.current;
  var units = weather.current_units || {};
  var deg = units.temperature_2m || "\u00B0C";
  var info = describeCode(cur.weather_code);

  setText("place", city.name);
  setText("region", [city.region, city.country].filter(Boolean).join(", "));
  setText("temp", round(cur.temperature_2m));
  setText("temp-unit", deg);
  setText("condition", info.label);
  setText("feels", round(cur.apparent_temperature) + deg);
  setText("humidity", round(cur.relative_humidity_2m) + (units.relative_humidity_2m || "%"));
  setText("wind", round(cur.wind_speed_10m) + " " + (units.wind_speed_10m || "km/h"));

  var iconBox = document.getElementById("current-icon");
  iconBox.textContent = "";
  iconBox.appendChild(makeIcon(info.icon));
  currentEl.hidden = false;
}

function renderForecast(weather) {
  var daily = weather.daily;
  forecastList.textContent = "";

  daily.time.slice(0, 5).forEach(function (dateText, i) {
    var info = describeCode(daily.weather_code ? daily.weather_code[i] : null);
    var date = parseDay(dateText);

    var li = document.createElement("li");
    li.className = "day-card";

    var text = document.createElement("div");
    text.className = "day-text";
    var name = document.createElement("span");
    name.className = "day-name";
    name.textContent = i === 0 ? "Today" : date.toLocaleDateString("en-IN", { weekday: "short" });
    var when = document.createElement("span");
    when.className = "day-date";
    when.textContent = date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    text.append(name, when);

    var label = document.createElement("span");
    label.className = "day-label";
    label.textContent = info.label;

    var range = document.createElement("span");
    range.className = "day-range";
    var hi = document.createElement("span");
    hi.className = "hi";
    hi.append(hiddenText("High "), round(daily.temperature_2m_max[i]) + "\u00B0");
    var lo = document.createElement("span");
    lo.className = "lo";
    lo.append(hiddenText("Low "), round(daily.temperature_2m_min[i]) + "\u00B0");
    range.append(hi, lo);

    li.append(text, makeIcon(info.icon), label, range);
    forecastList.appendChild(li);
  });
  forecastSection.hidden = false;
}

function hiddenText(text) {
  var span = document.createElement("span");
  span.className = "visually-hidden";
  span.textContent = text;
  return span;
}

/* ---------- Remember the last city ---------- */
function saveLastCity(name) {
  try { localStorage.setItem(STORAGE_KEY, name); } catch (err) { /* storage unavailable: ignore */ }
}

function loadLastCity() {
  try { return localStorage.getItem(STORAGE_KEY) || ""; } catch (err) { return ""; }
}

/* ---------- Search flow ---------- */
async function search(rawQuery) {
  var query = rawQuery.trim().replace(/\s+/g, " ");
  var problem = validate(query);
  if (problem) {
    setStatus(problem, "error");
    cityInput.focus();
    return;
  }

  setLoading(true);
  hideResults();
  setStatus("Loading weather...", "loading");

  try {
    var city = await findCity(query);
    var weather = await getWeather(city.lat, city.lon);
    renderCurrent(city, weather);
    renderForecast(weather);
    saveLastCity(query);
    setStatus("Showing weather for " + city.name + ".", "success");
  } catch (err) {
    setStatus(err instanceof AppError ? err.message : MESSAGES.unknown, "error");
  } finally {
    setLoading(false);
  }
}

// The API is called only when the form is submitted (button or Enter), never on every key press.
formEl.addEventListener("submit", function (e) {
  e.preventDefault();
  search(cityInput.value);
});

cityInput.addEventListener("input", function () {
  if (statusEl.dataset.state === "error") setStatus("", "");
});

var lastCity = loadLastCity();
if (lastCity) {
  cityInput.value = lastCity;
  search(lastCity);
}
