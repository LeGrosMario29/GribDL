import { WeatherModel, BoundingBox, GribVariableId, GribCalculation } from '../types/grib';
import { GRIB_VARIABLES } from '../data/models';

export function calculateGribMetrics(
  model: WeatherModel,
  bbox: BoundingBox,
  forecastDays: number,
  timeStepHours: number,
  selectedVariables: GribVariableId[]
): GribCalculation {
  const dLat = Math.max(0.001, Math.abs(bbox.latMax - bbox.latMin));
  const dLon = Math.max(0.001, Math.abs(bbox.lonMax - bbox.lonMin));

  // Nombre de tuiles (cellules de grille = ΔCoord / résolution)
  const tuilesLat = Math.max(1, Math.round(dLat / model.resolutionDeg));
  const tuilesLon = Math.max(1, Math.round(dLon / model.resolutionDeg));
  const totalTuiles = tuilesLat * tuilesLon;

  // Nombre de points d'intersection (nœuds de grille GRIB2 = (tuiles + 1))
  const pointsLat = tuilesLat + 1;
  const pointsLon = tuilesLon + 1;
  const totalGridPoints = pointsLat * pointsLon;

  const totalForecastHours = Math.round(forecastDays * 24);
  const timeStepsCount = Math.max(1, Math.floor(totalForecastHours / timeStepHours) + 1);

  // Estimation de la taille du fichier GRIB (.grib2)
  // Calculée en fonction des tuiles/points, de la durée, du pas de temps et du nombre de variables sélectionnées
  const selectedVarsObj = GRIB_VARIABLES.filter((v) => selectedVariables.includes(v.id));
  let bytesPerTimestamp = 0;
  for (const v of selectedVarsObj) {
    bytesPerTimestamp += v.bytesPerPointPerStep * totalGridPoints + 380; // WMO GRIB2 section headers
  }

  // Base GRIB file container header/footer
  const totalBytes = Math.max(2048, 1024 + bytesPerTimestamp * timeStepsCount);
  const estimatedSizeKo = Math.round((totalBytes / 1024) * 10) / 10;
  const estimatedSizeMo = Math.round((estimatedSizeKo / 1024) * 100) / 100;

  // Out of bounds check if model is local
  let isOutOfBounds = false;
  if (model.bounds) {
    const latOverlap = !(bbox.latMax < model.bounds.latMin || bbox.latMin > model.bounds.latMax);
    const lonOverlap = !(bbox.lonMax < model.bounds.lonMin || bbox.lonMin > model.bounds.lonMax);
    isOutOfBounds = !latOverlap || !lonOverlap;
  }

  return {
    tuilesLat,
    tuilesLon,
    totalTuiles,
    pointsLat,
    pointsLon,
    totalGridPoints,
    timeStepsCount,
    totalTimestamps: timeStepsCount,
    variablesCount: selectedVariables.length,
    estimatedSizeKo,
    estimatedSizeMo,
    isOutOfBounds,
  };
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const mins = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  if (mins < 60) {
    return `${mins} min ${remainingSecs > 0 ? remainingSecs + ' s' : ''}`.trim();
  }
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return `${hours} h ${remainingMins} min`;
}

export function formatFileSize(ko: number): string {
  if (ko < 1000) {
    return `${ko.toFixed(1)} Ko`;
  }
  return `${(ko / 1024).toFixed(2)} Mo`;
}
