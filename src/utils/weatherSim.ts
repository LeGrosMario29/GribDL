import { SquidBoundingBox, WeatherPointData } from '../types/squid';

// Marine wind color scale: 0, 4, 12, 19, 27, 39, 52, 68+ kt
export function getWindColor(speedKt: number, opacity: number = 0.85): string {
  if (speedKt < 4) {
    // 0 - 4 kt: Deep Blue to Royal Blue
    const t = Math.max(0, speedKt / 4);
    const r = Math.round(20 + t * 20);
    const g = Math.round(40 + t * 70);
    const b = Math.round(140 + t * 80);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else if (speedKt < 12) {
    // 4 - 12 kt: Cyan to Aqua
    const t = (speedKt - 4) / 8;
    const r = Math.round(40 - t * 20);
    const g = Math.round(110 + t * 90);
    const b = Math.round(220 - t * 40);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else if (speedKt < 19) {
    // 12 - 19 kt: Aqua to Bright Emerald / Green
    const t = (speedKt - 12) / 7;
    const r = Math.round(20 + t * 100);
    const g = Math.round(200 + t * 25);
    const b = Math.round(180 - t * 130);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else if (speedKt < 27) {
    // 19 - 27 kt: Yellow / Gold (Fresh breeze)
    const t = (speedKt - 19) / 8;
    const r = Math.round(120 + t * 115);
    const g = Math.round(225 - t * 15);
    const b = Math.round(50 - t * 30);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else if (speedKt < 39) {
    // 27 - 39 kt: Orange to Deep Red (Near gale / Gale)
    const t = (speedKt - 27) / 12;
    const r = Math.round(235 + t * 15);
    const g = Math.round(210 - t * 160);
    const b = Math.round(20 - t * 10);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else if (speedKt < 52) {
    // 39 - 52 kt: Red to Crimson / Magenta (Severe gale / Storm)
    const t = (speedKt - 39) / 13;
    const r = Math.round(250 - t * 50);
    const g = Math.round(50 - t * 30);
    const b = Math.round(10 + t * 90);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  } else {
    // 52 - 68+ kt: Deep Magenta / Purple (Violent storm / Hurricane)
    const t = Math.min(1, (speedKt - 52) / 16);
    const r = Math.round(200 - t * 80);
    const g = Math.round(20 - t * 10);
    const b = Math.round(100 + t * 60);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }
}

// Generates interpolated meteorological sample at any point
export function sampleWeatherPoint(
  lat: number,
  lon: number,
  bbox: SquidBoundingBox,
  timeOffsetHours: number = 0
): WeatherPointData {
  // Center of depression simulated around NW Atlantic
  const lowLat = 53.0 + Math.sin(timeOffsetHours * 0.08) * 1.5;
  const lowLon = -12.0 + (timeOffsetHours * 0.4);

  const dLat = lat - lowLat;
  const dLon = lon - lowLon;
  const dist = Math.sqrt(dLat * dLat + dLon * dLon);

  // Pressure field (Depression core ~988 hPa, rising towards 1024 hPa in south-east)
  const basePres = 1013;
  const depressionFactor = Math.max(-28, -32 / (1 + dist * 0.28));
  const gradientSE = (52 - lat) * 0.7 + (lon + 10) * 0.5;
  const pressureHpa = Math.round(basePres + depressionFactor + gradientSE);

  // Cyclonic wind around the low (Counter-clockwise in Northern Hemisphere)
  // Angle perpendicular to radius + slight inward cross-isobar flow (~15 deg)
  const angleRad = Math.atan2(dLat, dLon);
  const cyclonicAngle = (angleRad * 180 / Math.PI + 90 + 15 + 360) % 360;

  // Wind speed inversely proportional to isobar spacing (strongest near the gradient)
  const gradientMagnitude = Math.abs(dLat * 1.8 - dLon * 1.2) + 2;
  const distFactor = Math.sin(Math.min(Math.PI, dist * 0.25));
  let windSpeedKt = Math.max(3, Math.min(54, (26 * distFactor) + (gradientMagnitude * 0.8) + (Math.sin(lat * 0.5 + timeOffsetHours * 0.2) * 4)));

  // Wind gust typically 30% to 55% above average
  const windGustKt = Math.round(windSpeedKt * (1.35 + Math.abs(Math.sin(lon)) * 0.2));

  // Temperature (Warmer south, colder north behind cold front)
  const temperatureC = Math.round((14 + (48 - lat) * 0.8 + Math.cos(lon * 0.2) * 2) * 10) / 10;

  // Cloud cover
  const cloudCoverPct = Math.min(100, Math.max(5, Math.round(50 + Math.sin(dist * 0.5 - timeOffsetHours * 0.1) * 45)));

  return {
    lat,
    lon,
    windSpeedKt: Math.round(windSpeedKt * 10) / 10,
    windDirectionDeg: Math.round(cyclonicAngle),
    windGustKt,
    pressureHpa,
    temperatureC,
    cloudCoverPct,
    waveHeightM: Math.round((1.0 + (windSpeedKt / 10) * 0.9) * 10) / 10,
    currentKt: Math.round((0.2 + Math.abs(Math.sin(lat * 0.3)) * 0.8) * 10) / 10,
  };
}

// Compute Isobar Contours for the Bounding Box
export interface IsobarLine {
  pressureHpa: number;
  points: Array<[number, number]>; // [lat, lon]
  labelPos: [number, number];
}

export function computeIsobars(bbox: SquidBoundingBox, timeOffsetHours: number = 0): IsobarLine[] {
  const isobars: IsobarLine[] = [];
  const targetPressures = [1000, 1004, 1008, 1012, 1014, 1016, 1018, 1020, 1024];

  const minLat = Math.min(bbox.latMin, bbox.latMax);
  const maxLat = Math.max(bbox.latMin, bbox.latMax);
  const minLon = Math.min(bbox.lonMin, bbox.lonMax);
  const maxLon = Math.max(bbox.lonMin, bbox.lonMax);

  // Approximate smooth curved isolines across the bbox
  targetPressures.forEach((p) => {
    // Generate curved isobar trajectory matching the cyclonic gradient
    const tRel = (p - 1000) / 24; // 0 to 1
    const baseLat = minLat + (maxLat - minLat) * (1 - tRel * 0.85);

    const points: Array<[number, number]> = [];
    const steps = 30;

    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const lon = minLon + (maxLon - minLon) * frac;
      // Slight upward curvature to the right
      const wave = Math.sin(frac * Math.PI) * 0.6 + (frac * 0.8);
      const lat = baseLat + wave + Math.sin(timeOffsetHours * 0.1) * 0.2;

      if (lat >= minLat - 1 && lat <= maxLat + 1) {
        points.push([lat, lon]);
      }
    }

    if (points.length > 8) {
      const midIdx = Math.floor(points.length * 0.45);
      isobars.push({
        pressureHpa: p,
        points,
        labelPos: points[midIdx],
      });
    }
  });

  return isobars;
}
