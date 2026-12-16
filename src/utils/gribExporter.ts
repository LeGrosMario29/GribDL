import { SquidBoundingBox, SquidModel } from '../types/squid';
import { GribInspectionReport } from '../server/gribInspector';

export interface AcquiredGribRecord {
  id: string;
  fileName: string;
  model: SquidModel;
  bbox: SquidBoundingBox;
  timeFrameDays: number;
  timeStepHours: number;
  variables: string[];
  fileSizeBytes: number;
  downloadDate: string;
  gridPoints: number;
  dimensionsNM: {
    widthNM: number;
    heightNM: number;
  };
  inspection?: GribInspectionReport | null;
}

// Calculate dimensions in Nautical Miles
export function calculateDimensionsNM(bbox: SquidBoundingBox): { widthNM: number; heightNM: number } {
  const dLat = Math.abs(bbox.latMax - bbox.latMin);
  const dLon = Math.abs(bbox.lonMax - bbox.lonMin);
  const midLatRad = (((bbox.latMin + bbox.latMax) / 2) * Math.PI) / 180;

  const heightNM = Math.round(dLat * 60);
  const widthNM = Math.round(dLon * 60 * Math.cos(midLatRad));

  return { widthNM, heightNM };
}

// Format coordinates into clean string
export function formatBboxString(bbox: SquidBoundingBox): string {
  const latMinStr = `${bbox.latMin >= 0 ? bbox.latMin.toFixed(2) + '°N' : Math.abs(bbox.latMin).toFixed(2) + '°S'}`;
  const latMaxStr = `${bbox.latMax >= 0 ? bbox.latMax.toFixed(2) + '°N' : Math.abs(bbox.latMax).toFixed(2) + '°S'}`;
  const lonMinStr = `${bbox.lonMin >= 0 ? bbox.lonMin.toFixed(2) + '°E' : Math.abs(bbox.lonMin).toFixed(2) + '°W'}`;
  const lonMaxStr = `${bbox.lonMax >= 0 ? bbox.lonMax.toFixed(2) + '°E' : Math.abs(bbox.lonMax).toFixed(2) + '°W'}`;

  return `${latMinStr} à ${latMaxStr} / ${lonMinStr} à ${lonMaxStr}`;
}

// Fetch genuine GRIB Edition 2 file from backend server
export async function fetchRealGrib2File(
  model: SquidModel,
  bbox: SquidBoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  variables: string[],
  settingsKeys?: { meteoFranceApiKey?: string; copernicusUser?: string; copernicusPass?: string }
): Promise<AcquiredGribRecord> {
  const response = await fetch('/api/fetch-grib', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      modelId: model.id,
      bbox,
      timeFrameDays,
      timeStepHours,
      variables,
      meteoFranceApiKey: settingsKeys?.meteoFranceApiKey || '',
      copernicusUser: settingsKeys?.copernicusUser || '',
      copernicusPass: settingsKeys?.copernicusPass || '',
    }),
  });

  let rawText = '';
  let data: any = null;
  try {
    rawText = await response.text();
    data = JSON.parse(rawText);
  } catch (_e) {
    if (!response.ok) {
      if (response.status === 504 || response.status === 502) {
        throw new Error(`Délai d'attente serveur dépassé (HTTP ${response.status}). Veuillez réduire l'échéance ou choisir un pas de temps plus large.`);
      }
      throw new Error(`Erreur réseau du serveur distant (HTTP ${response.status} ${response.statusText})`);
    }
    if (rawText.toLowerCase().includes('<!doctype') || rawText.toLowerCase().includes('<html')) {
      throw new Error(`Le serveur d'acquisition est en cours d'initialisation. Veuillez relancer la requête.`);
    }
    throw new Error(`Le serveur d'acquisition a retourné une réponse non valide : ${rawText.slice(0, 80)}...`);
  }

  if (!response.ok || !data || !data.success) {
    const errorObj = new Error(data?.error || `Échec de l'acquisition auprès des serveurs officiels (${response.status})`);
    (errorObj as any).requiresKey = data?.requiresKey || false;
    throw errorObj;
  }

  // Fetch full binary file into a local Blob to guarantee 100% complete download in Chrome/Edge
  const downloadUrl = data.downloadUrl;
  const fileResp = await fetch(downloadUrl);
  if (!fileResp.ok) {
    throw new Error(`Erreur lors de la récupération du flux binaire (HTTP ${fileResp.status})`);
  }
  const contentType = fileResp.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Le serveur a renvoyé un document HTML au lieu du flux binaire GRIB2.');
  }

  const blob = await fileResp.blob();
  const serverSize = Number(data.fileSize);
  console.log(`[STREAM PIPELINE OK] Octets reçus dans le Blob client: ${blob.size} (Attendu du serveur: ${serverSize})`);

  if (serverSize > 0 && blob.size !== serverSize) {
    console.warn(`[WARN STREAM PIPELINE] Différence constatée: Blob size ${blob.size} vs Server size ${serverSize}`);
  }

  const blobUrl = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = data.filename || `${model.id}.grb`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();

  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(blobUrl);
  }, 2000);

  const dims = calculateDimensionsNM(bbox);
  const now = new Date();

  return {
    id: `grib-acq-${Date.now()}`,
    fileName: data.filename || `${model.id}.grb`,
    model,
    bbox: { ...bbox },
    timeFrameDays,
    timeStepHours,
    variables: [...variables],
    fileSizeBytes: Number(data.fileSize),
    downloadDate: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    gridPoints: Math.round(
      (Math.abs(bbox.latMax - bbox.latMin) / model.resolutionDeg) *
        (Math.abs(bbox.lonMax - bbox.lonMin) / model.resolutionDeg)
    ),
    dimensionsNM: dims,
    inspection: data.inspection || null,
  };
}


