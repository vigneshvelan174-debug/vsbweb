const CONFIG = {
    latitude: 10.9601,
    longitude: 78.0766,
    timezone: 'Asia/Kolkata',
    location: 'KARUR, TN',
    updateInterval: 60000,
    enableAlerts: true,
    cacheEnabled: true,
    cacheTimeout: 300000
};

const OUTLOOK_DAYS = 7;

let hourlyData = [];
let currentWeatherData = null;
let updateCountdown = 60;
let updateTimer = null;
let countdownTimer = null;
let isCelsius = true;
let rawWeatherData = {};

function convertTemp(celsius) {
    return isCelsius ? Math.round(celsius) : Math.round((celsius * 9 / 5) + 32);
}
function convertWindSpeed(kmh) {
    return isCelsius ? `${Math.round(kmh)} km/h` : `${Math.round(kmh * 0.621371)} mph`;
}

function setTempUnit(unit) {
    isCelsius = (unit === 'C');
    document.getElementById('tempUnit').textContent = isCelsius ? '°C' : '°F';

    if (currentWeatherData) updateCurrentWeather({ current: currentWeatherData }, false);
    if (rawWeatherData.hourly) updateHourlyForecast(rawWeatherData.hourly);
    if (rawWeatherData.daily) updateDailyForecast(rawWeatherData.daily);
}

function getWeatherIcon(code, isDay = true) {
    const weatherIcons = {
        0: isDay ? 'fa-sun' : 'fa-moon',
        1: isDay ? 'fa-sun' : 'fa-moon',
        2: isDay ? 'fa-cloud-sun' : 'fa-cloud-moon',
        3: 'fa-cloud',
        45: 'fa-smog', 48: 'fa-smog',
        51: 'fa-cloud-rain', 53: 'fa-cloud-rain', 55: 'fa-cloud-rain',
        56: 'fa-cloud-rain', 57: 'fa-cloud-rain',
        61: 'fa-cloud-showers-heavy', 63: 'fa-cloud-showers-heavy', 65: 'fa-cloud-showers-heavy',
        66: 'fa-cloud-rain', 67: 'fa-cloud-rain',
        71: 'fa-snowflake', 73: 'fa-snowflake', 75: 'fa-snowflake', 77: 'fa-snowflake',
        80: 'fa-cloud-rain', 81: 'fa-cloud-showers-heavy', 82: 'fa-cloud-showers-heavy',
        85: 'fa-snowflake', 86: 'fa-snowflake',
        95: 'fa-bolt', 96: 'fa-bolt', 99: 'fa-bolt'
    };
    return weatherIcons[code] || (isDay ? 'fa-sun' : 'fa-moon');
}

function getWeatherCondition(code) {
    const conditions = {
        0: 'Clear Sky', 1: 'Mainly Clear', 2: 'Partly Cloudy', 3: 'Overcast',
        45: 'Foggy', 48: 'Rime Fog',
        51: 'Light Drizzle', 53: 'Drizzle', 55: 'Heavy Drizzle',
        56: 'Freezing Drizzle', 57: 'Freezing Drizzle',
        61: 'Light Rain', 63: 'Rain', 65: 'Heavy Rain',
        66: 'Freezing Rain', 67: 'Freezing Rain',
        71: 'Light Snow', 73: 'Snow', 75: 'Heavy Snow', 77: 'Snow Grains',
        80: 'Light Showers', 81: 'Showers', 82: 'Heavy Showers',
        85: 'Snow Showers', 86: 'Heavy Snow Showers',
        95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Severe Thunderstorm'
    };
    return conditions[code] || 'Clear';
}

function getUVIndexLevel(uv) {
    if (uv <= 2) return 'Low';
    if (uv <= 5) return 'Moderate';
    if (uv <= 7) return 'High';
    if (uv <= 10) return 'Very High';
    return 'Extreme';
}

function getWeatherClass(icon) {
    if (icon.includes('sun') && icon.includes('cloud')) return 'weather-cloud-sun';
    if (icon.includes('sun')) return 'weather-sun';
    if (icon.includes('rain') || icon.includes('showers')) return 'weather-cloud-rain';
    if (icon.includes('bolt')) return 'weather-bolt';
    if (icon.includes('cloud') || icon.includes('smog')) return 'weather-cloud';
    if (icon.includes('moon')) return 'weather-moon';
    if (icon.includes('snowflake')) return 'weather-cloud';
    return 'weather-sun';
}

function updateTime() {
    document.getElementById('liveClock').innerText = new Date().toLocaleTimeString('en-IN');
}

function cacheData(key, data) {
    if (!CONFIG.cacheEnabled) return;
    localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), data }));
}

function getCachedData(key) {
    if (!CONFIG.cacheEnabled) return null;
    const cached = localStorage.getItem(key);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (Date.now() - parsed.timestamp > CONFIG.cacheTimeout) {
        localStorage.removeItem(key);
        return null;
    }
    return parsed.data;
}

function checkWeatherAlerts(data) {
    if (!CONFIG.enableAlerts) return;

    const alerts = [];
    const tempC = data.temperature_2m;
    const wind = data.wind_speed_10m;
    const uv = data.uv_index;

    const displayTemp = convertTemp(tempC);
    const unit = isCelsius ? '°C' : '°F';

    if (tempC > 40) alerts.push({ type: 'danger', icon: 'fa-temperature-high', message: `Extreme Heat Warning: ${displayTemp}${unit}` });
    else if (tempC > 35) alerts.push({ type: 'warning', icon: 'fa-temperature-high', message: `Heat Advisory: ${displayTemp}${unit}` });

    if (wind > 50) alerts.push({ type: 'danger', icon: 'fa-wind', message: `High Wind Warning: ${convertWindSpeed(wind)}` });

    const container = document.getElementById('alertsContainer');
    container.innerHTML = '';
    alerts.forEach(a => {
        const div = document.createElement('div');
        div.className = `weather-alert alert-${a.type}`;
        div.innerHTML = `<i class="fas ${a.icon}"></i><span>${a.message}</span>`;
        container.appendChild(div);
    });
}

async function fetchWeatherData() {
    try {
        const cachedCurrent = getCachedData('weather_current');
        if (cachedCurrent) updateCurrentWeather(cachedCurrent);

        // use cached hourly/daily immediately if available to avoid flicker/removal on refresh
        const cachedHourly = getCachedData('weather_hourly');
        if (cachedHourly) {
            rawWeatherData.hourly = cachedHourly;
            updateHourlyForecast(cachedHourly);
        }
        const cachedDaily = getCachedData('weather_daily');
        if (cachedDaily) {
            rawWeatherData.daily = cachedDaily;
            updateDailyForecast(cachedDaily);
        }

        const currentUrl =
            `https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.latitude}&longitude=${CONFIG.longitude}` +
            `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,surface_pressure,visibility,uv_index` +
            `&timezone=${CONFIG.timezone}`;

        const hourlyUrl =
            `https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.latitude}&longitude=${CONFIG.longitude}` +
            `&hourly=temperature_2m,weather_code,is_day&forecast_days=2&timezone=${CONFIG.timezone}`;

        const dailyUrl =
            `https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.latitude}&longitude=${CONFIG.longitude}` +
            `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=${OUTLOOK_DAYS}` +
            `&timezone=${CONFIG.timezone}`;

        const [currentRes, hourlyRes, dailyRes] = await Promise.all([fetch(currentUrl), fetch(hourlyUrl), fetch(dailyUrl)]);
        if (!currentRes.ok || !hourlyRes.ok || !dailyRes.ok) throw new Error('Fetch failed');

        const currentData = await currentRes.json();
        const hourlyDataRes = await hourlyRes.json();
        const dailyDataRes = await dailyRes.json();

        rawWeatherData = { current: currentData, hourly: hourlyDataRes, daily: dailyDataRes };

        cacheData('weather_current', currentData);
        cacheData('weather_hourly', hourlyDataRes);
        cacheData('weather_daily', dailyDataRes);

        updateCurrentWeather(currentData);
        updateHourlyForecast(hourlyDataRes);
        updateDailyForecast(dailyDataRes);

        updateLastUpdateTime();
        checkWeatherAlerts(currentData.current);
    } catch (err) {
        console.error(err);
    }
}

function updateCurrentWeather(data, store = true) {
    const current = data.current;
    const now = new Date();
    const isDay = now.getHours() >= 6 && now.getHours() < 18;

    if (store) currentWeatherData = current;

    document.getElementById('mainTemp').textContent = convertTemp(current.temperature_2m);
    document.getElementById('tempUnit').textContent = isCelsius ? '°C' : '°F';
    document.getElementById('conditionText').textContent = getWeatherCondition(current.weather_code);

    updateHeroIcon(current.weather_code, isDay);

    document.getElementById('feelsLike').textContent = `${convertTemp(current.apparent_temperature)}°`;
    document.getElementById('windSpeed').textContent = convertWindSpeed(current.wind_speed_10m);
    document.getElementById('humidity').textContent = `${current.relative_humidity_2m}%`;
    document.getElementById('pressure').textContent = `${Math.round(current.surface_pressure)}`;
    document.getElementById('visibility').textContent = `${Math.round(current.visibility / 1000)} km`;
    document.getElementById('uvIndex').textContent = getUVIndexLevel(current.uv_index);
    document.getElementById('aqi').textContent = `${Math.round(current.uv_index * 10)}`;
    document.getElementById('rain').textContent = `${Math.round(current.precipitation)}%`;
}

function updateHeroIcon(code, isDay) {
    const heroIcon = document.getElementById('heroIcon');
    let iconSvg = '';

    if (code === 0 || code === 1) {
        iconSvg = isDay
            ? `<svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="22" stroke="white" stroke-width="3" fill="transparent" />
          <line x1="50" y1="10" x2="50" y2="20" stroke="white" stroke-width="3" stroke-linecap="round" />
          <line x1="50" y1="80" x2="50" y2="90" stroke="white" stroke-width="3" stroke-linecap="round" />
          <line x1="10" y1="50" x2="20" y2="50" stroke="white" stroke-width="3" stroke-linecap="round" />
          <line x1="80" y1="50" x2="90" y2="50" stroke="white" stroke-width="3" stroke-linecap="round" />
        </svg>`
            : `<svg viewBox="0 0 100 100">
          <path d="M50 20 A30 30 0 1 0 80 50 A22 22 0 1 1 50 20" stroke="white" stroke-width="3" fill="transparent" />
        </svg>`;
    } else if (code === 2 || code === 3) {
        iconSvg = `<svg viewBox="0 0 100 100">
        <ellipse cx="55" cy="55" rx="30" ry="20" stroke="white" stroke-width="3" fill="transparent" />
        <ellipse cx="40" cy="50" rx="20" ry="15" stroke="white" stroke-width="3" fill="rgba(16,24,45,0.8)" />
      </svg>`;
    } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
        iconSvg = `<svg viewBox="0 0 100 100">
        <ellipse cx="50" cy="35" rx="28" ry="18" stroke="white" stroke-width="3" fill="transparent" />
        <line x1="35" y1="60" x2="30" y2="75" stroke="#00f2ff" stroke-width="3" stroke-linecap="round" />
        <line x1="50" y1="58" x2="45" y2="78" stroke="#00f2ff" stroke-width="3" stroke-linecap="round" />
        <line x1="65" y1="60" x2="60" y2="75" stroke="#00f2ff" stroke-width="3" stroke-linecap="round" />
      </svg>`;
    } else if (code >= 95) {
        iconSvg = `<svg viewBox="0 0 100 100">
        <ellipse cx="50" cy="30" rx="28" ry="18" stroke="white" stroke-width="3" fill="transparent" />
        <polygon points="50,45 40,65 48,65 42,85 58,58 50,58 55,45" stroke="#ffd700" stroke-width="2" fill="#ffd700" />
      </svg>`;
    } else {
        iconSvg = `<svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="22" stroke="white" stroke-width="3" fill="transparent" />
      </svg>`;
    }

    heroIcon.innerHTML = iconSvg;
}

function updateHourlyForecast(data) {
    const now = new Date();
    const currentHour = now.getHours();
    hourlyData = [];

    const times = data.hourly.time;
    let startIndex = 0;

    for (let i = 0; i < times.length; i++) {
        const hourDate = new Date(times[i]);
        if (hourDate.getHours() >= currentHour && hourDate.getDate() >= now.getDate()) {
            startIndex = i;
            break;
        }
    }

    for (let i = startIndex; i < startIndex + 24 && i < times.length; i++) {
        const hourDate = new Date(times[i]);
        const hour = hourDate.getHours();
        const isDay = data.hourly.is_day[i] === 1;

        hourlyData.push({
            time: `${hour.toString().padStart(2, '0')}:00`,
            temp: data.hourly.temperature_2m[i],
            icon: getWeatherIcon(data.hourly.weather_code[i], isDay)
        });
    }

    // Draw chart and run SVG/label animation after render so the graph animates on update
    requestAnimationFrame(() => {
        drawChart();
        // slight delay ensures DOM insertion before animating
        setTimeout(animateChartSVG, 80);
    });
}

function updateDailyForecast(data) {
    const dailyContainer = document.getElementById('dailyList');
    dailyContainer.innerHTML = '';

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    if (data.daily.sunrise && data.daily.sunset) {
        const sunrise = new Date(data.daily.sunrise[0]);
        const sunset = new Date(data.daily.sunset[0]);
        document.getElementById('sunriseTime').textContent =
            sunrise.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
        document.getElementById('sunsetTime').textContent =
            sunset.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }

    const count = Math.min(OUTLOOK_DAYS, data.daily.time.length);

    for (let index = 0; index < count; index++) {
        const d = new Date(data.daily.time[index]);
        let dayName = dayNames[d.getDay()];
        if (index === 0) dayName = 'Today';
        if (index === 1) dayName = 'Tomorrow';

        const icon = getWeatherIcon(data.daily.weather_code[index], true);
        const high = convertTemp(data.daily.temperature_2m_max[index]);
        const low = convertTemp(data.daily.temperature_2m_min[index]);

        dailyContainer.innerHTML += `
      <div class="daily-row" style="animation-delay: ${index * 0.1}s">
        <div style="flex:1">${dayName}</div>
        <i class="fas ${icon}"></i>
        <div>${high}° / <span style="opacity:0.6">${low}°</span></div>
      </div>
    `;
    }
}

function drawChart() {
    if (!hourlyData.length) return;

    const container = document.getElementById('chartContainer');

    // ensure chart scales to the container width (no forced min-width to avoid clipping/hide)
    container.style.minWidth = '';
    container.style.width = '100%';

    // ensure container has positioning context for absolute labels
    container.style.position = container.style.position || 'relative';

    // use client dimensions (more reliable) and enforce sensible minimums
    const containerWidth = Math.max(container.clientWidth || 0, 360);
    const containerHeight = Math.max(container.clientHeight || 0, 220);
    const itemWidth = containerWidth / Math.max(hourlyData.length, 1);

    const padding = 28;
    const chartHeight = Math.max(containerHeight - 48, 120);

    const temps = hourlyData.map(d => d.temp);
    const maxTemp = Math.max(...temps) + 1;
    const minTemp = Math.min(...temps) - 1;
    const range = maxTemp - minTemp || 1;

    const points = hourlyData.map((d, i) => {
        let x = (i * itemWidth) + (itemWidth / 2);
        // clamp x inside visible chart bounds
        x = Math.max(padding, Math.min(x, containerWidth - padding));
        const y = padding + (chartHeight - padding * 2) * (1 - (d.temp - minTemp) / range);
        return { x, y, temp: convertTemp(d.temp) };
    });

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const cp1x = (p0.x + p1.x) / 2;
        const cp1y = p0.y;
        const cp2x = (p0.x + p1.x) / 2;
        const cp2y = p1.y;
        pathD += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y}`;
    }

        // Use chartHeight for SVG height so drawn points align with visible area
        const svgHTML = `
        <svg class="chart-svg" viewBox="0 0 ${containerWidth} ${chartHeight}" preserveAspectRatio="none" width="100%" height="${chartHeight}px">
      <defs>
        <linearGradient id="lineGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffa500" stop-opacity="0.6" />
          <stop offset="100%" stop-color="#ffa500" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="${pathD}" fill="none" stroke="#ffa500" stroke-width="3" />
    <path d="${pathD} L ${points[points.length - 1].x} ${chartHeight} L ${points[0].x} ${chartHeight} Z"
        fill="url(#lineGradient)" opacity="0.3" />
      ${points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#fff" stroke="#ffa500" stroke-width="2" />`).join('')}
    </svg>
  `;

    const labelsHTML = points.map((p, idx) => {
        // clamp label positions so they stay inside the container
        const left = Math.max(8, Math.min(Math.round(p.x), Math.round(containerWidth - 48)));
        const top = Math.max(6, Math.round(p.y - 30));
        return `<div class="temp-label" data-temp="${p.temp}" style="left:${left}px; top:${top}px; font-size: 1.8vh; opacity:0;">0°</div>`;
    }).join('');

    let colsHTML = `<div class="chart-columns">`;
    hourlyData.forEach(d => {
        const weatherClass = getWeatherClass(d.icon);
        colsHTML += `
      <div class="chart-col ${weatherClass}">
        <i class="fas ${d.icon} col-icon"></i>
        <span class="col-time">${d.time}</span>
      </div>
    `;
    });
    colsHTML += `</div>`;

    container.innerHTML = svgHTML + labelsHTML + colsHTML;

    // animate SVG and labels
    animateChartSVG();
}

function updateLastUpdateTime() {
}

function startUpdateCountdown() {
}

function init() {
    setInterval(updateTime, 1000);
    updateTime();

    fetchWeatherData();

    updateTimer = setInterval(fetchWeatherData, CONFIG.updateInterval);
    window.addEventListener('resize', () => hourlyData.length && requestAnimationFrame(drawChart));
}

init();

/**
 * Render a small set of hourly temps into the chart with a slight staggered rise animation.
 * Call: renderHourlyTempsAnimated(['26°','25°','25°','24°','24°','24°']);
 */
function renderHourlyTempsAnimated(temps = []) {
    const container = document.getElementById('chartContainer');
    if (!container) return;

    // Clear existing chart content
    container.innerHTML = '';

    // wrapper for columns
    const cols = document.createElement('div');
    cols.className = 'chart-columns';
    container.appendChild(cols);

    // compute numeric max for relative heights
    const numeric = temps.map(t => parseInt(String(t).replace(/[^\d-]/g, ''), 10) || 0);
    const maxVal = Math.max(...numeric, 1);

    temps.forEach((t, i) => {
        const value = numeric[i];

        const col = document.createElement('div');
        col.className = 'chart-col';

        const tempLabel = document.createElement('div');
        tempLabel.className = 'temp-label';
        tempLabel.textContent = t;
        col.appendChild(tempLabel);

        const barWrap = document.createElement('div');
        barWrap.className = 'bar-wrap';

        const bar = document.createElement('div');
        bar.className = 'chart-bar';
        // set visual height relative to max (min 6% so tiny bars remain visible)
        const pct = Math.max(6, Math.round((value / maxVal) * 100));
        bar.style.height = pct + '%';
        bar.style.transformOrigin = 'bottom center';
        bar.style.transform = 'scaleY(0)'; // start collapsed
        barWrap.appendChild(bar);
        col.appendChild(barWrap);

        const hourLabel = document.createElement('div');
        hourLabel.className = 'hour-label';
        hourLabel.textContent = ''; // keep empty or set hour text if needed
        col.appendChild(hourLabel);

        cols.appendChild(col);

        // staggered reveal
        setTimeout(() => {
            bar.style.transition = 'transform 700ms cubic-bezier(.22,.9,.34,1), opacity 400ms';
            bar.style.transform = 'scaleY(1)';
            bar.style.opacity = '1';
        }, i * 120);
    });
}

// Replace the previous DOMContentLoaded example call with a sample-data fallback that
// injects the provided temps into hourlyData and animates the drawn SVG.
document.addEventListener('DOMContentLoaded', () => {
  const container = document.getElementById('chartContainer');
  if (!container) return;

  if (hourlyData && hourlyData.length) {
    requestAnimationFrame(() => {
      drawChart();
      animateChartSVG();
    });
    return;
  }

  // User-provided sample temps (will be cycled to fill 24 hours)
  const sampleTemps = [26, 25, 25, 24, 24, 24, 24];

  // Build 24-hour sample hourlyData with proper time labels
  const now = new Date();
  hourlyData = Array.from({ length: 24 }, (_, i) => {
    const hourDate = new Date(now.getTime() + i * 3600 * 1000);
    const hr = hourDate.getHours().toString().padStart(2, '0') + ':00';
    const temp = sampleTemps[i % sampleTemps.length];
    return { time: hr, temp: temp, icon: getWeatherIcon(0, true) };
  });

  drawChart();
  animateChartSVG();
});

/**
 * Simple SVG/label animation after drawChart() has injected the SVG + labels.
 */
function animateChartSVG() {
  const container = document.getElementById('chartContainer');
  if (!container) return;

  const svg = container.querySelector('svg.chart-svg');
  if (svg) {
    // animate main path drawing
    const path = svg.querySelector('path[stroke="#ffa500"]');
    if (path && typeof path.getTotalLength === 'function') {
      const len = path.getTotalLength();
      path.style.strokeDasharray = len;
      path.style.strokeDashoffset = len;
      path.style.transition = 'stroke-dashoffset 1100ms ease-out';
      requestAnimationFrame(() => (path.style.strokeDashoffset = '0'));
    }
    // animate circles
    const circles = svg.querySelectorAll('circle');
    circles.forEach((c, i) => {
      c.style.opacity = '0';
      c.style.transform = 'scale(0.8)';
      c.style.transition = `opacity 420ms ${i * 40}ms ease-out, transform 420ms ${i * 40}ms ease-out`;
      requestAnimationFrame(() => {
        c.style.opacity = '1';
        c.style.transform = 'scale(1)';
      });
    });
  }

  // animate temp labels (DOM elements created by drawChart)
  const tempLabels = container.querySelectorAll('.temp-label');
  tempLabels.forEach((lbl, i) => {
    lbl.style.opacity = '0';
    lbl.style.transition = `opacity 420ms ${i * 40}ms ease-out`;
    requestAnimationFrame(() => (lbl.style.opacity = '1'));
  });
}

/* animate chart path, points and temp values */
function animateChartSVG() {
    const container = document.getElementById('chartContainer');
    if (!container) return;

    const svg = container.querySelector('.chart-svg');
    if (svg) {
        const path = svg.querySelector('path');
        if (path && typeof path.getTotalLength === 'function') {
            const len = path.getTotalLength();
            path.style.strokeDasharray = len;
            path.style.strokeDashoffset = len;
            path.style.transition = 'stroke-dashoffset 900ms cubic-bezier(.22,.9,.34,1)';
            requestAnimationFrame(() => { path.style.strokeDashoffset = '0'; });
        }

        const circles = svg.querySelectorAll('circle');
        circles.forEach((c, i) => {
            c.style.transform = 'scale(0.6)';
            c.style.opacity = '0';
            c.style.transition = `transform 420ms ${i * 40}ms ease-out, opacity 420ms ${i * 40}ms ease-out`;
            requestAnimationFrame(() => {
                c.style.transform = 'scale(1)';
                c.style.opacity = '1';
            });
        });
    }

    // animate temp labels: fade in + count up to target
    const labels = Array.from(container.querySelectorAll('.temp-label'));
    labels.forEach((lbl, i) => {
        const target = parseInt(lbl.dataset.temp, 10) || 0;
        const delay = i * 60;
        // fade in
        lbl.style.transition = `opacity 320ms ${delay}ms ease-out, transform 320ms ${delay}ms ease-out`;
        lbl.style.transform = 'translateY(6px)';
        setTimeout(() => {
            lbl.style.opacity = '1';
            lbl.style.transform = 'translateY(0)';
        }, delay);

        // numeric count animation
        setTimeout(() => {
            const duration = 700;
            const start = performance.now();
            function tick(now) {
                const t = Math.min(1, (now - start) / duration);
                const value = Math.round(t * target);
                lbl.textContent = `${value}°`;
                if (t < 1) requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        }, delay + 50);
    });

    // bottom columns (icons/time) subtle entrance
    const cols = Array.from(container.querySelectorAll('.chart-col'));
    cols.forEach((col, i) => {
        col.style.opacity = '0';
        col.style.transform = 'translateY(8px)';
        col.style.transition = `opacity 360ms ${i * 30}ms ease-out, transform 360ms ${i * 30}ms ease-out`;
        setTimeout(() => {
            col.style.opacity = '1';
            col.style.transform = 'translateY(0)';
        }, i * 30);
    });
}