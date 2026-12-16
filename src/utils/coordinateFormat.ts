import { CoordinateFormat } from '../types/squid';

export function formatLatitude(lat: number, format: CoordinateFormat): string {
  const dir = lat >= 0 ? 'N' : 'S';
  const abs = Math.abs(lat);

  switch (format) {
    case 'DD':
      return `${abs.toFixed(5)}° ${dir}`;
    case 'DM.2': {
      const deg = Math.floor(abs);
      const min = (abs - deg) * 60;
      return `${deg}° ${min.toFixed(2)}' ${dir}`;
    }
    case 'DM.3': {
      const deg = Math.floor(abs);
      const min = (abs - deg) * 60;
      return `${deg}° ${min.toFixed(3)}' ${dir}`;
    }
    case 'DMS': {
      const deg = Math.floor(abs);
      const totalMin = (abs - deg) * 60;
      const min = Math.floor(totalMin);
      const sec = Math.round((totalMin - min) * 60);
      return `${deg}° ${min}' ${sec}" ${dir}`;
    }
    case 'DMS_dec': {
      const deg = Math.floor(abs);
      const totalMin = (abs - deg) * 60;
      const min = Math.floor(totalMin);
      const sec = (totalMin - min) * 60;
      return `${deg}° ${min}' ${sec.toFixed(2)}" ${dir}`;
    }
    default:
      return `${abs.toFixed(4)}° ${dir}`;
  }
}

export function formatLongitude(lon: number, format: CoordinateFormat): string {
  const dir = lon >= 0 ? 'E' : 'W';
  const abs = Math.abs(lon);

  switch (format) {
    case 'DD':
      return `${abs.toFixed(5)}° ${dir}`;
    case 'DM.2': {
      const deg = Math.floor(abs);
      const min = (abs - deg) * 60;
      return `${deg}° ${min.toFixed(2)}' ${dir}`;
    }
    case 'DM.3': {
      const deg = Math.floor(abs);
      const min = (abs - deg) * 60;
      return `${deg}° ${min.toFixed(3)}' ${dir}`;
    }
    case 'DMS': {
      const deg = Math.floor(abs);
      const totalMin = (abs - deg) * 60;
      const min = Math.floor(totalMin);
      const sec = Math.round((totalMin - min) * 60);
      return `${deg}° ${min}' ${sec}" ${dir}`;
    }
    case 'DMS_dec': {
      const deg = Math.floor(abs);
      const totalMin = (abs - deg) * 60;
      const min = Math.floor(totalMin);
      const sec = (totalMin - min) * 60;
      return `${deg}° ${min}' ${sec.toFixed(2)}" ${dir}`;
    }
    default:
      return `${abs.toFixed(4)}° ${dir}`;
  }
}

export function formatCoordinates(lat: number, lon: number, format: CoordinateFormat = 'DM.3'): string {
  return `${formatLatitude(lat, format)}, ${formatLongitude(lon, format)}`;
}

export function convertWindSpeed(speedKt: number, unit: 'kt' | 'km/h' | 'm/s' | 'Bft'): { value: string; unit: string } {
  switch (unit) {
    case 'kt':
      return { value: speedKt.toFixed(1), unit: 'kt' };
    case 'km/h':
      return { value: (speedKt * 1.852).toFixed(1), unit: 'km/h' };
    case 'm/s':
      return { value: (speedKt * 0.514444).toFixed(1), unit: 'm/s' };
    case 'Bft': {
      // Beaufort scale approximation
      let bft = 0;
      if (speedKt >= 1) bft = 1;
      if (speedKt >= 4) bft = 2;
      if (speedKt >= 7) bft = 3;
      if (speedKt >= 11) bft = 4;
      if (speedKt >= 17) bft = 5;
      if (speedKt >= 22) bft = 6;
      if (speedKt >= 28) bft = 7;
      if (speedKt >= 34) bft = 8;
      if (speedKt >= 41) bft = 9;
      if (speedKt >= 48) bft = 10;
      if (speedKt >= 56) bft = 11;
      if (speedKt >= 64) bft = 12;
      return { value: String(bft), unit: 'Bft' };
    }
  }
}
