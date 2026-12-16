export type ModelCategory = 'Atmosphérique' | 'Vagues' | 'Courant' | 'Wind' | 'Wave' | 'Current';

export type CoordinateFormat = 'DD' | 'DM.2' | 'DM.3' | 'DMS' | 'DMS_dec';

export type WindUnit = 'kt' | 'km/h' | 'm/s' | 'Bft';

export type SquidTheme = 'Dark' | 'Light' | 'Night';

export interface SquidBoundingBox {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

export type ModelType = 'Mondial' | 'Régional' | 'IA' | 'Probabiliste';

export type ApiKeyType = 'none' | 'meteofrance' | 'copernicus';

export interface SquidModel {
  id: string;
  name: string;
  provider: string; // 'Météo-France' | 'NOAA' | 'ECMWF' | 'DWD' | 'Copernicus Marine' | 'IFREMER / MARC' | 'LaMMA' | 'HIRLAM/ALADIN' | 'WAM' | 'Google DeepMind' | 'NVIDIA' | 'Huawei'
  family: string;
  category: ModelCategory;
  modelType?: ModelType;
  resolution: string;
  resolutionKm: number;
  resolutionDeg: number;
  maxDays: number;
  defaultDays: number;
  timeSteps: number[]; // e.g. [1, 2, 3] or [3, 6, 12]
  defaultStep: number;
  color: string;
  variables: string[];
  description: string;
  isFree?: boolean;
  requiresApiKey?: boolean;
  apiKeyType?: ApiKeyType;
  bounds?: SquidBoundingBox;
}

export interface RequestItem {
  id: string;
  model: SquidModel;
  bbox: SquidBoundingBox;
  timeFrameDays: number;
  timeStepHours: number;
  selectedVariables: string[];
  status: 'basket' | 'downloading' | 'downloaded' | 'outdated';
  downloadProgress?: number;
  estimatedSizeBytes: number;
  timestamp: string;
  visible: boolean;
  activeLayers: {
    windHeatmap: boolean;
    windStreamlines: boolean;
    windGust: boolean;
    pressureIsobars: boolean;
    temperature: boolean;
    cloudCover: boolean;
    rain: boolean;
  };
}

export interface WeatherPointData {
  lat: number;
  lon: number;
  windSpeedKt: number;
  windDirectionDeg: number;
  windGustKt: number;
  pressureHpa: number;
  temperatureC: number;
  cloudCoverPct: number;
  waveHeightM?: number;
  currentKt?: number;
}

export interface LoadedGribDataset {
  id: string;
  fileName: string;
  modelName: string;
  source: 'download' | 'import';
  bbox: SquidBoundingBox;
  timeStepsHours: number[];
  variables: string[];
  fileSizeBytes: number;
  minWindKt: number;
  maxWindKt: number;
  refDate: string;
  samplePoint: (lat: number, lon: number, timeOffsetHours: number) => WeatherPointData;
}

