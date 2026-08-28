/* =========================================================
   Общий алгоритм расчёта положения Солнца, а также времени
   восхода/захода и солнечного полдня (NOAA / Jean Meeus).
   Используется в sun.html и sun_rise.html.
   Работает полностью локально, без внешних сервисов и библиотек.
   ========================================================= */
(function (global) {
  "use strict";

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  const sind = d => Math.sin(d * D2R);
  const cosd = d => Math.cos(d * D2R);
  const tand = d => Math.tan(d * D2R);
  const asind = x => Math.asin(Math.max(-1, Math.min(1, x))) * R2D;
  const acosd = x => Math.acos(Math.max(-1, Math.min(1, x))) * R2D;
  const mod = (a, n) => ((a % n) + n) % n;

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

  // Склонение Солнца (град.) и уравнение времени (мин.) для юлианской даты JD.
  function sunDeclinationAndEqTime(JD) {
    const T = (JD - 2451545.0) / 36525.0;

    const L0 = mod(280.46646 + T * (36000.76983 + T * 0.0003032), 360);
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

    const C = sind(M) * (1.914602 - T * (0.004817 + 0.000014 * T))
      + sind(2 * M) * (0.019993 - 0.000101 * T)
      + sind(3 * M) * 0.000289;

    const trueLong = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const appLong = trueLong - 0.00569 - 0.00478 * sind(omega);

    const meanObliq = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const obliqCorr = meanObliq + 0.00256 * cosd(omega);

    const decl = asind(sind(obliqCorr) * sind(appLong));

    const y = tand(obliqCorr / 2) * tand(obliqCorr / 2);
    let eqTime = y * sind(2 * L0) - 2 * e * sind(M) + 4 * e * y * sind(M) * cosd(2 * L0)
      - 0.5 * y * y * sind(4 * L0) - 1.25 * e * e * sind(2 * M);
    eqTime = 4 * eqTime * R2D; // минуты

    return { decl, eqTime };
  }

  // Приближённая атмосферная рефракция (град.) для видимой высоты elevDeg.
  function refraction(elevDeg) {
    if (elevDeg > 85) return 0;
    const te = tand(elevDeg);
    let corrArcmin;
    if (elevDeg > 5) {
      corrArcmin = 58.1 / te - 0.07 / (te * te * te) + 0.000086 / (te * te * te * te * te);
    } else if (elevDeg > -0.575) {
      corrArcmin = 1735 + elevDeg * (-518.2 + elevDeg * (103.4 + elevDeg * (-12.79 + elevDeg * 0.711)));
    } else {
      corrArcmin = -20.772 / te;
    }
    return corrArcmin / 3600;
  }

  // Высота и азимут Солнца в конкретный момент времени.
  // lat, lon — градусы (lon: восток положительный).
  // JD — юлианская дата с учётом времени суток (в UTC).
  // utcMinutes — минуты от полуночи UTC этой же даты.
  function sunPosition(lat, lon, JD, utcMinutes) {
    const { decl, eqTime } = sunDeclinationAndEqTime(JD);

    let trueSolarTime = mod(utcMinutes + 4 * lon + eqTime, 1440);
    let ha = trueSolarTime / 4 - 180;
    if (trueSolarTime / 4 < 0) ha = trueSolarTime / 4 + 180;

    const zenith = acosd(sind(lat) * sind(decl) + cosd(lat) * cosd(decl) * cosd(ha));
    let elevation = 90 - zenith;
    elevation += refraction(elevation);

    let azimuth;
    const denom = cosd(lat) * sind(zenith);
    if (Math.abs(denom) < 1e-6) {
      azimuth = (lat > 0) ? 180 : 0;
    } else {
      const arg = (sind(lat) * cosd(zenith) - sind(decl)) / denom;
      azimuth = (ha > 0) ? mod(acosd(arg) + 180, 360) : mod(540 - acosd(arg), 360);
    }

    return { elevation, azimuth, declination: decl };
  }

  // Восход, заход и солнечный полдень для календарной даты (в минутах от полуночи UTC).
  // Значения не приводятся по модулю 1440 — это позволяет вызывающему коду корректно
  // определить, к каким суткам (предыдущим/текущим/следующим) относится момент.
  function sunEvents(lat, lon, JD) {
    const { decl, eqTime } = sunDeclinationAndEqTime(JD);

    const noon = 720 - 4 * lon - eqTime;

    const ZENITH = 90.833;
    const cosHA = (cosd(ZENITH) / (cosd(lat) * cosd(decl))) - tand(lat) * tand(decl);

    if (cosHA > 1) return { noon, rise: null, set: null, polarNight: true, polarDay: false };
    if (cosHA < -1) return { noon, rise: null, set: null, polarNight: false, polarDay: true };

    const ha0 = acosd(cosHA);
    const rise = 720 - 4 * (lon + ha0) - eqTime;
    const set = 720 - 4 * (lon - ha0) - eqTime;

    return { noon, rise, set, polarNight: false, polarDay: false };
  }

  global.SunMath = { julianDay, sunDeclinationAndEqTime, refraction, sunPosition, sunEvents };
})(window);
