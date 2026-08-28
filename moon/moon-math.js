/* =========================================================
   Общий алгоритм расчёта положения Луны, фазы, а также времени
   восхода/захода и верхней кульминации (P. Schlyter / Meeus,
   низкая точность). Используется в moon.html и moon_rise.html.
   Работает полностью локально, без внешних сервисов и библиотек.
   ========================================================= */
(function (global) {
  "use strict";

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  const sind = d => Math.sin(d * D2R);
  const cosd = d => Math.cos(d * D2R);
  const atan2d = (y, x) => Math.atan2(y, x) * R2D;
  const asind = x => Math.asin(Math.max(-1, Math.min(1, x))) * R2D;
  const mod = (a, n) => ((a % n) + n) % n;
  const mod360 = a => mod(a, 360);

  const EARTH_RADIUS_KM = 6378.14;
  const SYNODIC_MONTH = 29.530588853;

  // Юлианская дата. Y/M/D/H/Mi/S — календарная дата и время в UTC.
  function julianDay(Y, M, D, H, Mi, S) {
    H = H || 0; Mi = Mi || 0; S = S || 0;
    const dayFraction = (H + Mi / 60 + S / 3600) / 24;
    let y = Y, m = M;
    if (m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + D + dayFraction + B - 1524.5;
  }

  // Дней от эпохи 1999-12-31 00:00 UT (JD 2451543.5) — опорная точка алгоритма.
  function daysSinceEpoch(JD) {
    return JD - 2451543.5;
  }

  // Геоцентрическая эклиптическая долгота Солнца (град.), низкая точность.
  function sunEclipticLongitude(d) {
    const w = mod360(282.9404 + 4.70935e-5 * d);
    const M = mod360(356.0470 + 0.9856002585 * d);
    const e = 0.016709 - 1.151e-9 * d;
    const E = M + R2D * e * sind(M) * (1 + e * cosd(M));
    const xv = cosd(E) - e;
    const yv = Math.sqrt(1 - e * e) * sind(E);
    const v = atan2d(yv, xv);
    return mod360(v + w);
  }

  // Геоцентрическое эклиптическое положение Луны: долгота/широта (град.), расстояние (км).
  function geoMoonPosition(JD) {
    const d = daysSinceEpoch(JD);

    const N = mod360(125.1228 - 0.0529538083 * d);
    const i = 5.1454;
    const w = mod360(318.0634 + 0.1643573223 * d);
    const a = 60.2666; // земных радиусов
    const e = 0.054900;
    const M = mod360(115.3654 + 13.0649929509 * d);

    let E = M + R2D * e * sind(M) * (1 + e * cosd(M));
    for (let k = 0; k < 3; k++) {
      const dE = (E - R2D * e * sind(E) - M) / (1 - e * cosd(E));
      E -= dE;
    }

    const xv = a * (cosd(E) - e);
    const yv = a * (Math.sqrt(1 - e * e) * sind(E));
    const v = atan2d(yv, xv);
    let r = Math.sqrt(xv * xv + yv * yv);

    const vw = v + w;
    const xh = r * (cosd(N) * cosd(vw) - sind(N) * sind(vw) * cosd(i));
    const yh = r * (sind(N) * cosd(vw) + cosd(N) * sind(vw) * cosd(i));
    const zh = r * (sind(vw) * sind(i));

    let lon = atan2d(yh, xh);
    let lat = atan2d(zh, Math.sqrt(xh * xh + yh * yh));

    const Ls = sunEclipticLongitude(d);
    const Ms = mod360(356.0470 + 0.9856002585 * d);
    const Lm = mod360(N + w + M);
    const Dm = mod360(Lm - Ls);
    const F = mod360(Lm - N);

    // Основные возмущения от притяжения Солнца (Schlyter).
    lon +=
      -1.274 * sind(M - 2 * Dm)
      + 0.658 * sind(2 * Dm)
      - 0.186 * sind(Ms)
      - 0.059 * sind(2 * M - 2 * Dm)
      - 0.057 * sind(M - 2 * Dm + Ms)
      + 0.053 * sind(M + 2 * Dm)
      + 0.046 * sind(2 * Dm - Ms)
      + 0.041 * sind(M - Ms)
      - 0.035 * sind(Dm)
      - 0.031 * sind(M + Ms)
      - 0.015 * sind(2 * F - 2 * Dm)
      + 0.011 * sind(M - 4 * Dm);

    lat +=
      -0.173 * sind(F - 2 * Dm)
      - 0.055 * sind(M - F - 2 * Dm)
      - 0.046 * sind(M + F - 2 * Dm)
      + 0.033 * sind(F + 2 * Dm)
      + 0.017 * sind(2 * M + F);

    r +=
      -0.58 * cosd(M - 2 * Dm)
      - 0.46 * cosd(2 * Dm);

    return { lon: mod360(lon), lat, dist: r * EARTH_RADIUS_KM, sunLon: Ls };
  }

  // Экваториальные координаты Луны (прямое восхождение, склонение, град.) и геоцентрическое расстояние (км).
  function moonEquatorial(JD) {
    const d = daysSinceEpoch(JD);
    const pos = geoMoonPosition(JD);
    const oblecl = 23.4393 - 3.563e-7 * d;

    const xg = pos.dist * cosd(pos.lon) * cosd(pos.lat);
    const yg = pos.dist * sind(pos.lon) * cosd(pos.lat);
    const zg = pos.dist * sind(pos.lat);

    const xe = xg;
    const ye = yg * cosd(oblecl) - zg * sind(oblecl);
    const ze = yg * sind(oblecl) + zg * cosd(oblecl);

    const ra = mod360(atan2d(ye, xe));
    const dec = atan2d(ze, Math.sqrt(xe * xe + ye * ye));
    const dist = Math.sqrt(xe * xe + ye * ye + ze * ze);

    return { ra, dec, dist, lon: pos.lon, sunLon: pos.sunLon };
  }

  // Топоцентрические высота/азимут Луны (с поправкой на суточный параллакс).
  // lat, lon — градусы (lon: восток положительный). JD — юлианская дата (UTC).
  // utcMinutes — минуты от полуночи UTC этой же даты.
  function moonPosition(lat, lon, JD, utcMinutes) {
    const eq = moonEquatorial(JD);

    const GMST0 = mod360(eq.sunLon + 180) / 15; // часы
    const UT = utcMinutes / 60;
    const sidTime = GMST0 + UT + lon / 15; // часы, местное звёздное время
    const ha = mod360(sidTime * 15 - eq.ra);

    const x = cosd(ha) * cosd(eq.dec);
    const y = sind(ha) * cosd(eq.dec);
    const z = sind(eq.dec);

    const xhor = x * sind(lat) - z * cosd(lat);
    const yhor = y;
    const zhor = x * cosd(lat) + z * sind(lat);

    const azimuth = mod360(atan2d(yhor, xhor) + 180);
    const elevation = atan2d(zhor, Math.sqrt(xhor * xhor + yhor * yhor));

    const parallax = asind(EARTH_RADIUS_KM / eq.dist);
    const topoElevation = elevation - parallax * cosd(elevation);

    return { elevation: topoElevation, azimuth, distance: eq.dist, parallax };
  }

  // Освещённость (0..1), название и иконка фазы, возраст Луны в сутках.
  function moonPhase(JD) {
    const pos = geoMoonPosition(JD);
    const elong = mod360(pos.lon - pos.sunLon);
    const illumination = (1 - cosd(elong)) / 2;
    const age = (elong / 360) * SYNODIC_MONTH;
    const waxing = elong < 180;

    const names = [
      'Новолуние', 'Растущий серп', 'Первая четверть', 'Растущая луна',
      'Полнолуние', 'Убывающая луна', 'Последняя четверть', 'Убывающий серп'
    ];
    const icons = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
    const bucket = Math.round(elong / 45) % 8;

    return { illumination, elongation: elong, age, waxing, name: names[bucket], icon: icons[bucket] };
  }

  // Восход, заход и верхняя кульминация Луны для календарных суток (в минутах от полуночи UTC).
  // В отличие от Солнца Луна за сутки смещается заметно, поэтому события ищутся
  // сканированием суток с шагом STEP_MIN, а не замкнутой формулой.
  function moonEvents(lat, lon, JD) {
    const STEP_MIN = 2;
    const dayStartJD = Math.floor(JD - 0.5) + 0.5; // полночь UTC текущих суток

    let prevAlt = null, prevMin = null;
    let rise = null, set = null;
    let transit = null, maxAlt = -90;

    for (let t = 0; t <= 1440; t += STEP_MIN) {
      const sampleJD = dayStartJD + t / 1440;
      const pos = moonPosition(lat, lon, sampleJD, t);
      const threshold = 0.7275 * pos.parallax - 0.5667; // высота горизонта с учётом параллакса
      const alt = pos.elevation - threshold;

      if (alt > maxAlt) { maxAlt = alt; transit = t; }

      if (prevAlt !== null) {
        if (prevAlt < 0 && alt >= 0 && rise === null) {
          rise = prevMin + (t - prevMin) * (0 - prevAlt) / (alt - prevAlt);
        }
        if (prevAlt >= 0 && alt < 0 && set === null) {
          set = prevMin + (t - prevMin) * (0 - prevAlt) / (alt - prevAlt);
        }
      }
      prevAlt = alt; prevMin = t;
    }

    const alwaysUp = rise === null && set === null && maxAlt >= 0;
    const alwaysDown = rise === null && set === null && maxAlt < 0;

    return { rise, set, transit, alwaysUp, alwaysDown };
  }

  global.MoonMath = {
    julianDay, geoMoonPosition, moonEquatorial, moonPosition, moonPhase, moonEvents
  };
})(window);
