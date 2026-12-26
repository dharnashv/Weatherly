const WEATHER_CODES = [
  [0, "Clear sky", "☀️"], [1, "Mainly clear", "🌤️"], [2, "Partly cloudy", "⛅"],
  [3, "Overcast", "☁️"], [45, "Fog", "🌫️"], [48, "Rime fog", "🌫️"],
  [51, "Light drizzle", "🌦️"], [53, "Moderate drizzle", "🌦️"], [55, "Dense drizzle", "🌧️"],
  [61, "Slight rain", "🌧️"], [63, "Moderate rain", "🌧️"], [65, "Heavy rain", "🌧️"],
  [71, "Slight snow", "🌨️"], [73, "Moderate snow", "🌨️"], [75, "Heavy snow", "❄️"],
  [80, "Rain showers", "🌦️"], [81, "Rain showers", "🌦️"], [82, "Heavy showers", "🌧️"],
  [95, "Thunderstorm", "⛈️"], [96, "Thunderstorm", "⛈️"], [99, "Thunderstorm", "⛈️"]
];

class WeatherModel {
  constructor(data, place) {
    this.place = place;
    this.current = data.current;
    this.daily = data.daily;
    this.currentUnits = data.current_units || {};
  }
}

const elements = {
  form: document.querySelector("#searchForm"),
  input: document.querySelector("#cityInput"),
  locationButton: document.querySelector("#locationButton"),
  homeButton: document.querySelector("#homeButton"),
  loading: document.querySelector("#loadingState"),
  weather: document.querySelector("#weatherContent"),
  banner: document.querySelector("#statusBanner"),
  statusText: document.querySelector("#statusText"),
  retry: document.querySelector("#retryButton"),
  picker: document.querySelector("#cityPicker"),
  options: document.querySelector("#cityOptions")
};

let lastAction = null;

function weatherForCode(code) {
  return WEATHER_CODES.find(([knownCode]) => knownCode === code) || [code, "Unknown conditions", "🌤️"];
}

function setLoading(isLoading) {
  elements.loading.hidden = !isLoading;
  elements.weather.hidden = isLoading;
  elements.picker.hidden = true;
}

function showError(message, retryAction = null) {
  elements.statusText.textContent = message;
  elements.banner.hidden = false;
  elements.retry.hidden = !retryAction;
  lastAction = retryAction;
  setLoading(false);
}

elements.retry.addEventListener("click", () => {
  if (lastAction) lastAction();
});

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
  return response.json();
}

async function searchCity(query) {
  const city = query.trim();
  if (!city) {
    showError("Enter a city name to search.");
    return;
  }

  setLoading(true);
  elements.banner.hidden = true;
  try {
    const data = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=en&format=json`);
    if (!data.results || data.results.length === 0) {
      showError(`We couldn't find "${city}". Try another city name.`);
      return;
    }
    if (data.results.length === 1) {
      await loadForecast(data.results[0]);
      return;
    }
    setLoading(false);
    renderCityPicker(data.results);
  } catch (error) {
    showOfflineError(error, () => searchCity(city));
  }
}

function renderCityPicker(results) {
  elements.options.replaceChildren();
  elements.picker.hidden = false;
  results.forEach((place) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${place.name}, ${place.admin1 || ""} ${place.country || ""}`.replace(/\s+/g, " ").trim();
    button.addEventListener("click", () => loadForecast(place));
    elements.options.appendChild(button);
  });
}

async function loadForecast(place) {
  setLoading(true);
  elements.banner.hidden = true;
  try {
    const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`);
    const model = new WeatherModel(data, place);
    renderWeather(model);
    localStorage.setItem("weatherly:lastResult", JSON.stringify({ data, place }));
  } catch (error) {
    showOfflineError(error, () => loadForecast(place));
  }
}

function formatDay(dateString, index) {
  if (index === 0) return "Today";
  return new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(`${dateString}T12:00:00`));
}

function renderWeather(model) {
  setLoading(false);
  elements.banner.hidden = true;
  elements.picker.hidden = true;

  const [, condition, icon] = weatherForCode(model.current.weather_code);
  document.querySelector("#cityName").textContent = model.place.name;
  document.querySelector("#regionName").textContent = [model.place.admin1, model.place.country].filter(Boolean).join(", ");
  document.querySelector("#weatherIcon").textContent = icon;
  document.querySelector("#temperature").textContent = `${Math.round(model.current.temperature_2m)}°`;
  document.querySelector("#condition").textContent = condition;
  document.querySelector("#feelsLike").textContent = `Feels like ${Math.round(model.current.temperature_2m)}°`;
  document.querySelector("#windSpeed").textContent = `${model.current.wind_speed_10m} ${model.currentUnits.wind_speed_10m || "km/h"}`;

  const updated = model.current.time ? new Date(model.current.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Just now";
  document.querySelector("#updatedTime").textContent = updated;

  const forecastList = document.querySelector("#forecastList");
  forecastList.replaceChildren();
  model.daily.time.forEach((date, index) => {
    const [, forecastCondition, forecastIcon] = weatherForCode(model.daily.weather_code[index]);
    const card = document.createElement("article");
    card.className = "forecast-day";
    card.innerHTML = `
      <span class="day-name">${formatDay(date, index)}</span>
      <span class="forecast-icon" title="${forecastCondition}" aria-label="${forecastCondition}">${forecastIcon}</span>
      <span class="forecast-condition">${forecastCondition}</span>
      <span class="forecast-temp">
        <strong>${Math.round(model.daily.temperature_2m_max[index])}°</strong>
        <span>${Math.round(model.daily.temperature_2m_min[index])}°</span>
      </span>
    `;
    forecastList.appendChild(card);
  });
  elements.weather.classList.remove("offline-fade");
}

function showOfflineError(error, retryAction) {
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem("weatherly:lastResult"));
  } catch (_) {}

  if (cached?.data && cached?.place) {
    renderWeather(new WeatherModel(cached.data, cached.place));
    elements.weather.classList.add("offline-fade");
  }

  const isOffline = !navigator.onLine;
  const message = isOffline
    ? "You’re offline. Showing the last saved weather."
    : `Unable to load weather. ${error.message || "Please try again."}`;
  showError(message, retryAction);
  if (cached?.data && cached?.place) elements.weather.hidden = false;
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  searchCity(elements.input.value);
});

elements.locationButton.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showError("Location is not supported by this browser.");
    return;
  }
  setLoading(true);
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${position.coords.latitude}&longitude=${position.coords.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`);
        const model = new WeatherModel(data, { name: "My location", country: "", admin1: "" });
        renderWeather(model);
        localStorage.setItem("weatherly:lastResult", JSON.stringify({ data, place: model.place }));
      } catch (error) {
        showOfflineError(error, () => elements.locationButton.click());
      }
    },
    (error) => {
      const message = error.code === 1
        ? "Location permission was denied. You can still search for a city."
        : "We couldn’t determine your location. Try searching for a city.";
      showError(message);
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
  );
});

elements.homeButton.addEventListener("click", () => {
  elements.input.value = "";
  elements.banner.hidden = true;
  elements.picker.hidden = true;
});

window.addEventListener("offline", () => showError("You’re offline. Showing saved weather when available."));

function loadInitialResult() {
  try {
    const saved = JSON.parse(localStorage.getItem("weatherly:lastResult"));
    if (saved?.data && saved?.place) {
      renderWeather(new WeatherModel(saved.data, saved.place));
      if (saved.place.latitude != null && saved.place.longitude != null) {
        loadForecast(saved.place);
        return;
      }
    }
  } catch (_) {}

  searchCity("Pune");
}

loadInitialResult();
