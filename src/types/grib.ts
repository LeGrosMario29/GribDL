export type ModelFamily = 'local' | 'global';

export interface BoundingBox {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

export interface WeatherModel {
  id: string;
  name: string;
  provider: 'Météo-France' | 'NOAA' | 'ECMWF';
  family: ModelFamily;
  subfamily?: string;
  resolutionDeg: number;
  resolutionKm: number;
  timeSteps: number[]; // in hours, e.g. [1, 2, 3] or [3, 6, 12]
  defaultTimeStep: number;
  maxForecastDays: number;
  defaultForecastDays: number;
  runsPerDay: number;
  runHours: number[]; // e.g. [0, 6, 12, 18]
  bounds?: BoundingBox; // Geographic coverage boundary
  description: string;
  recommendedFor: string;
}

export type GribVariableId = 'wind' | 'wind-gust' | 'pressure' | 'cloud-cover' | 'waves' | 'precip';

export interface GribVariable {
  id: GribVariableId;
  name: string;
  shortName: string;
  unit: string;
  description: string;
  isCore: boolean;
  bytesPerPointPerStep: number;
}

export interface GribCalculation {
  tuilesLat: number;
  tuilesLon: number;
  totalTuiles: number;
  pointsLat: number;
  pointsLon: number;
  totalGridPoints: number;
  timeStepsCount: number;
  totalTimestamps: number;
  variablesCount: number;
  estimatedSizeKo: number;
  estimatedSizeMo: number;
  isOutOfBounds: boolean;
}

export interface LogMessage {
  id: string;
  timestamp: string;
  level: 'info' | 'meteo' | 'net' | 'success' | 'warn' | 'error';
  text: string;
}

export interface MaritimePreset {
  id: string;
  name: string;
  region: string;
  recommendedModelId: string;
  bbox: BoundingBox;
}
