# Live Weather Dashboard

Search for a city and see live weather and a five-day forecast. Built with HTML, CSS and vanilla JavaScript using `fetch` with `async/await` and the free [Open-Meteo](https://open-meteo.com/) Geocoding and Forecast APIs (no API key needed).

## Features
- City search with input validation (empty, too short, invalid characters)
- Current temperature, condition, feels-like, humidity and wind
- Five-day forecast with high and low temperatures and weather icons (drawn as SVG, no emoji)
- Loading, empty, validation, "City not found" and "Network problem" states; the button is disabled while loading
- Remembers the last searched city with localStorage
- Responsive layout, keyboard accessible, user and API text shown with `textContent`

## Files
- `index.html` - page structure
- `style.css` - styles
- `app.js` - API calls, state handling and rendering

## Run locally
Use the VS Code Live Server extension (the page needs an internet connection to load weather).

## Live site
Add your GitHub Pages link here.
