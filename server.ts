import express from 'express';
import path from 'path';
import fs from 'fs';
import {
  BoundingBox,
  fetchDirectNoaaGfs,
  fetchDirectEcmwf,
  fetchDirectNoaaWaves,
  fetchDirectMeteoFrance,
  fetchDirectCopernicus,
  fetchDirectRegionalModel,
} from './src/server/directSourceFetcher';
import { inspectGrib2Buffer } from './src/server/gribInspector';
import { cropGrib2BufferToBbox } from './src/server/gribCropper';
import { SQUID_MODELS } from './src/data/squidModels';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json());

// Catch malformed JSON bodies so /api/* never returns HTML
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Corps JSON invalide dans la requête API.',
      details: err.message,
    });
  }
  return next(err);
});

const publicBinDir = path.resolve(process.cwd(), 'public', 'bin');
const gribsOutputDir = path.resolve(process.cwd(), 'downloads');
if (!fs.existsSync(gribsOutputDir)) {
  fs.mkdirSync(gribsOutputDir, { recursive: true });
}

const KNOWN_MODEL_ALIASES = new Set([
  'gfs-0p25',
  'gfs-0p50',
  'gfs-1p00',
  'ecmwf',
  'arome',
  'arpege',
  'ww3',
]);

function isKnownModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return SQUID_MODELS.some((m) => m.id.toLowerCase() === lower) || KNOWN_MODEL_ALIASES.has(lower);
}

// Health check endpoint (always JSON)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'avelbraz-grib-engine',
    modelsCount: SQUID_MODELS.length,
    timestamp: new Date().toISOString(),
  });
});

// Model catalog endpoint (always JSON)
app.get('/api/models', (_req, res) => {
  res.json({
    success: true,
    count: SQUID_MODELS.length,
    models: SQUID_MODELS,
  });
});

// Windows standalone executable metadata & HTTP Range download (chunk-safe behind proxies)
function resolveExePath(): string | null {
  const candidates = [
    path.join(publicBinDir, 'AvelBraz.exe'),
    path.resolve(process.cwd(), 'dist', 'bin', 'AvelBraz.exe'),
    path.join(publicBinDir, 'avelbraz-cli.exe'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

app.get('/api/download-exe/meta', (_req, res) => {
  const exePath = resolveExePath();
  if (!exePath) {
    return res.status(404).json({
      success: false,
      error: 'Exécutable Windows AvelBraz.exe introuvable sur le serveur.',
    });
  }
  const stat = fs.statSync(exePath);
  return res.json({
    success: true,
    filename: 'AvelBraz.exe',
    size: stat.size,
  });
});

app.get('/api/download-exe', (req, res) => {
  const exePath = resolveExePath();
  if (!exePath) {
    return res.status(404).json({
      success: false,
      error: 'Fichier AvelBraz.exe introuvable',
      details: 'Exécutez le générateur pour compiler public/bin/AvelBraz.exe.',
    });
  }

  const stat = fs.statSync(exePath);
  const fileSize = stat.size;
  const filename = path.basename(exePath);

  res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (!match) {
      return res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      return res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', chunkSize.toString());
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return fs.createReadStream(exePath, { start, end }).pipe(res);
  }

  res.setHeader('Content-Length', fileSize.toString());
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return fs.createReadStream(exePath).pipe(res);
});

// Download User Manual PDF (dev & prod, strictly verified binary headers)
function sendPdfFile(docPath: string, filename: string, inline: boolean, res: express.Response) {
  const stat = fs.statSync(docPath);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', stat.size.toString());
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(docPath).pipe(res);
}

app.get('/api/download-manual', (req, res) => {
  const filename = 'AvelBraz_Manuel_Utilisateur.pdf';
  const publicDoc = path.resolve(process.cwd(), 'public', 'docs', filename);
  const distDoc = path.resolve(process.cwd(), 'dist', 'docs', filename);
  const docPath = fs.existsSync(publicDoc) ? publicDoc : distDoc;
  if (fs.existsSync(docPath)) {
    return sendPdfFile(docPath, filename, req.query.inline === '1', res);
  }
  return res.status(404).json({
    success: false,
    error: 'Manuel PDF introuvable',
  });
});

app.get('/docs/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const publicDoc = path.resolve(process.cwd(), 'public', 'docs', filename);
  const distDoc = path.resolve(process.cwd(), 'dist', 'docs', filename);
  const docPath = fs.existsSync(publicDoc) ? publicDoc : distDoc;
  if (fs.existsSync(docPath)) {
    return sendPdfFile(docPath, filename, req.query.inline === '1', res);
  }
  return res.status(404).json({
    success: false,
    error: 'Document introuvable',
    details: `Le fichier ${filename} n'existe pas dans public/docs.`,
  });
});

// Download GRIB files (100% Dynamic File Size via fs.statSync & Stream)
app.get('/api/download-grib/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(gribsOutputDir, filename);
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    res.setHeader('Content-Type', 'application/x-grib2');
    res.setHeader('Content-Length', stat.size.toString());
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');

    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      console.error('Erreur de lecture du fichier GRIB:', err);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          error: 'Erreur de streaming binaire',
          details: err.message,
        });
      }
    });

    stream.pipe(res);
  } else {
    res.status(404).json({
      success: false,
      error: 'Fichier GRIB introuvable',
      details: `Aucun fichier nommé "${filename}" dans le répertoire de téléchargement.`,
    });
  }
});

// --- Validation Helpers ---
function validateGribFile(filePath: string): { valid: boolean; error?: string } {
  if (!fs.existsSync(filePath)) return { valid: false, error: 'Fichier inexistant' };
  const stats = fs.statSync(filePath);
  if (stats.size < 64) return { valid: false, error: 'Fichier trop petit (potentiellement corrompu ou vide)' };

  const fd = fs.openSync(filePath, 'r');
  const head = Buffer.alloc(8);
  fs.readSync(fd, head, 0, 8, 0);

  const tail = Buffer.alloc(4);
  fs.readSync(fd, tail, 0, 4, stats.size - 4);
  fs.closeSync(fd);

  if (head.subarray(0, 4).toString('ascii') !== 'GRIB') {
    return { valid: false, error: 'Format invalide (pas de signature GRIB)' };
  }
  if (head.readUInt8(7) !== 2) {
    return { valid: false, error: `Édition GRIB non supportée (${head.readUInt8(7)} au lieu de 2)` };
  }
  if (tail.toString('ascii') !== '7777') {
    return { valid: false, error: 'Format invalide (section finale 7777 manquante)' };
  }

  return { valid: true };
}

// Unified Direct Source Handler (100% Direct Official Acquisition, True Geographic Cropping)
async function handleDirectFetch(req: express.Request, res: express.Response) {
  try {
    if (!fs.existsSync(gribsOutputDir)) {
      fs.mkdirSync(gribsOutputDir, { recursive: true });
    }

    const body = (req.body && typeof req.body === 'object') ? req.body : {};
    const {
      model,
      modelId,
      latMin,
      latMax,
      lonMin,
      lonMax,
      bbox,
      step,
      timeStepHours,
      days,
      timeFrameDays,
      forecastHours,
      components = ['wind', 'pressure'],
      variables,
      token = '',
      meteoFranceApiKey = '',
      copernicusUser = '',
      copernicusPass = '',
    } = body;

    const rawModelId = (modelId ?? model ?? '').toString().trim();
    if (!rawModelId) {
      return res.status(400).json({
        success: false,
        error: 'Paramètre modelId ou model manquant.',
        details: 'Veuillez spécifier un identifiant de modèle valide issu de GET /api/models.',
      });
    }

    if (!isKnownModel(rawModelId)) {
      return res.status(404).json({
        success: false,
        error: `Modèle introuvable dans le catalogue : [${rawModelId}]`,
        details: `Le modèle "${rawModelId}" n'existe pas dans les ${SQUID_MODELS.length} modèles du catalogue AvelBraz.`,
      });
    }

    const targetModelId = rawModelId;

    // Extract & strictly validate BoundingBox
    const hasBboxObj = bbox && typeof bbox === 'object';
    const hasFlatCoords =
      latMin !== undefined || latMax !== undefined || lonMin !== undefined || lonMax !== undefined;

    if (!hasBboxObj && !hasFlatCoords) {
      return res.status(400).json({
        success: false,
        error: 'Zone géographique (bbox) manquante.',
        details: 'Fournissez bbox: { latMin, latMax, lonMin, lonMax } ou les champs latMin, latMax, lonMin, lonMax.',
      });
    }

    const parsedLatMin = Number(hasBboxObj ? bbox.latMin : latMin);
    const parsedLatMax = Number(hasBboxObj ? bbox.latMax : latMax);
    const parsedLonMin = Number(hasBboxObj ? bbox.lonMin : lonMin);
    const parsedLonMax = Number(hasBboxObj ? bbox.lonMax : lonMax);

    if (
      !Number.isFinite(parsedLatMin) ||
      !Number.isFinite(parsedLatMax) ||
      !Number.isFinite(parsedLonMin) ||
      !Number.isFinite(parsedLonMax)
    ) {
      return res.status(400).json({
        success: false,
        error: 'Coordonnées géographiques invalides (NaN).',
        details: 'latMin, latMax, lonMin et lonMax doivent être des nombres finis.',
      });
    }

    if (
      parsedLatMin < -90 ||
      parsedLatMax > 90 ||
      parsedLatMin >= parsedLatMax ||
      parsedLonMin < -180 ||
      parsedLonMax > 360 ||
      parsedLonMin >= parsedLonMax
    ) {
      return res.status(400).json({
        success: false,
        error: 'Bornes géographiques (bbox) incohérentes.',
        details: `Attendu latMin < latMax ([-90, 90]) et lonMin < lonMax ([-180, 360]). Reçu lat=[${parsedLatMin}, ${parsedLatMax}], lon=[${parsedLonMin}, ${parsedLonMax}].`,
      });
    }

    const effectiveBbox: BoundingBox = {
      latMin: parsedLatMin,
      latMax: parsedLatMax,
      lonMin: parsedLonMin,
      lonMax: parsedLonMax,
    };

    const rawDays = timeFrameDays ?? days ?? 2;
    const rawStep = timeStepHours ?? step ?? 3;
    const effectiveDays = Number(rawDays);
    const effectiveStep = Number(rawStep);

    if (!Number.isFinite(effectiveDays) || effectiveDays <= 0 || effectiveDays > 30) {
      return res.status(400).json({
        success: false,
        error: 'Durée de prévision (timeFrameDays/days) invalide.',
        details: `Valeur reçue: ${rawDays}. Doit être comprise entre 0.1 et 30 jours.`,
      });
    }

    if (!Number.isFinite(effectiveStep) || effectiveStep <= 0 || effectiveStep > 48) {
      return res.status(400).json({
        success: false,
        error: 'Pas de temps (timeStepHours/step) invalide.',
        details: `Valeur reçue: ${rawStep}. Doit être compris entre 1 et 48 heures.`,
      });
    }

    const effectiveToken = (meteoFranceApiKey || token || '').toString();
    const requestedVars: string[] =
      Array.isArray(variables) && variables.length > 0
        ? variables.map(String)
        : Array.isArray(components)
          ? components.map(String)
          : ['wind', 'pressure'];

    console.log(
      `[ACQUISITION DÉCOUPAGE GRIB] Modèle: ${targetModelId} | Zone: [${effectiveBbox.latMin}°, ${effectiveBbox.latMax}°] x [${effectiveBbox.lonMin}°, ${effectiveBbox.lonMax}°] | Jours: ${effectiveDays} | Pas: ${effectiveStep}h | Variables: ${requestedVars.join(', ')}`
    );

    const cleanModelName = targetModelId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const finalFilename = `${cleanModelName}_${Date.now()}.grb`;
    const finalPath = path.join(gribsOutputDir, finalFilename);

    const logs: Array<{ timestamp: string; level: string; text: string }> = [];
    const addLog = (level: string, text: string) => {
      const now = new Date();
      const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
      logs.push({ timestamp: timeStr, level, text });
    };

    addLog('info', `Démarrage de l'acquisition découpée pour le modèle [${targetModelId}]...`);
    addLog(
      'info',
      `Zone sélectionnée : Lat [${effectiveBbox.latMin}°, ${effectiveBbox.latMax}°], Lon [${effectiveBbox.lonMin}°, ${effectiveBbox.lonMax}°]`
    );

    const mLower = targetModelId.toLowerCase();
    const targetModelDef = SQUID_MODELS.find((m) => m.id === targetModelId);
    const isMeteoFrance = targetModelDef
      ? targetModelDef.provider === 'Météo-France'
      : (mLower.includes('arome') || mLower.includes('arpege') || mLower.includes('mfwam'));
    const isCopernicus = targetModelDef
      ? targetModelDef.provider === 'Copernicus Marine'
      : (mLower.includes('mercator') || mLower.includes('myocean'));

    // 2. Acquisition binaire directe depuis les sources officielles
    let grib2Buffer: Buffer | null = null;
    let providerName = 'NOAA NOMADS';

    if (isMeteoFrance) {
      const cleanMfToken = (meteoFranceApiKey || token || '').toString().trim();
      if (!cleanMfToken) {
        return res.status(401).json({
          success: false,
          error: `Clé API Météo-France requise pour le modèle [${targetModelDef?.name || targetModelId}]. Aucun jeton n'a été renseigné dans les Réglages AvelBraz. Aucun téléchargement de substitution n'a été effectué afin de ne pas vous induire en erreur de navigation.`,
          requiresKey: true,
          modelId: targetModelId,
          provider: 'Météo-France',
        });
      }
      addLog('net', `Interrogation de l'API officielle Météo-France pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectMeteoFrance(
        targetModelId,
        effectiveBbox,
        effectiveDays,
        effectiveStep,
        cleanMfToken,
        requestedVars
      );
      providerName = 'Météo-France REST API';

    } else if (isCopernicus) {
      const cleanCopUser = (copernicusUser || '').toString().trim();
      const cleanCopPass = (copernicusPass || '').toString().trim();
      if (!cleanCopUser || !cleanCopPass) {
        return res.status(401).json({
          success: false,
          error: `Identifiants Copernicus Marine requis pour le modèle [${targetModelDef?.name || targetModelId}]. Veuillez renseigner votre compte marine.copernicus.eu (nom d'utilisateur et mot de passe) dans les Réglages AvelBraz. Aucun téléchargement de substitution n'a été effectué afin de ne pas vous induire en erreur de navigation.`,
          requiresKey: true,
          modelId: targetModelId,
          provider: 'Copernicus Marine',
        });
      }
      addLog('net', `Interrogation de Copernicus Marine pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectCopernicus(
        targetModelId,
        effectiveBbox,
        effectiveDays,
        effectiveStep,
        { user: cleanCopUser, password: cleanCopPass },
        requestedVars
      );
      providerName = 'Copernicus Marine';

    } else if (mLower.includes('ww3') || mLower.includes('wave')) {
      addLog('net', `Téléchargement direct Vagues sous-région NOAA NOMADS Waves pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectNoaaWaves(effectiveBbox, effectiveDays, effectiveStep, forecastHours, requestedVars);
      providerName = 'NOAA Waves';

    } else if (mLower.includes('marc') || (mLower.includes('wam') && !mLower.includes('mfwam'))) {
      addLog('net', `Acquisition grille vagues haute résolution pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectRegionalModel(targetModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = mLower.includes('marc') ? 'IFREMER MARC' : 'WAM Group';

    } else if (mLower.includes('rtofs')) {
      addLog('net', `Acquisition courants océaniques pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectRegionalModel(targetModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = 'NOAA RTOFS';

    } else if (
      mLower.includes('ecmwf') ||
      mLower.includes('aifs') ||
      mLower.includes('graphcast') ||
      mLower.includes('fourcastnet') ||
      mLower.includes('pangu') ||
      mLower.includes('gefs-ai')
    ) {
      addLog('net', `Téléchargement direct depuis ECMWF Open Data pour ${targetModelId}...`);
      grib2Buffer = await fetchDirectEcmwf(
        effectiveBbox,
        effectiveDays,
        effectiveStep,
        forecastHours,
        requestedVars,
        targetModelId
      );
      providerName = mLower.includes('gefs-ai') ? 'NOAA GEFS-AI' : 'ECMWF Open Data';

    } else if (mLower.startsWith('gfs') || mLower.includes('gefs')) {
      const resStr =
        mLower.includes('45km') || mLower.includes('050')
          ? '0p50'
          : mLower.includes('90km') || mLower.includes('100')
            ? '1p00'
            : '0p25';
      addLog('net', `Téléchargement direct sous-région NOAA NOMADS (${resStr})...`);
      grib2Buffer = await fetchDirectNoaaGfs(effectiveBbox, effectiveDays, effectiveStep, resStr, forecastHours, requestedVars);
      providerName = 'NOAA NOMADS';

    } else {
      addLog('net', `Téléchargement grille régionale directe pour [${targetModelId}]...`);
      grib2Buffer = await fetchDirectRegionalModel(targetModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = mLower.includes('icon')
        ? 'DWD ICON'
        : mLower.includes('harmonie')
          ? 'KNMI HARMONIE'
          : mLower.includes('lamma')
            ? 'LaMMA'
            : 'NOAA Regional';
    }

    if (!grib2Buffer || grib2Buffer.length < 32) {
      const err: any = new Error(`Aucune donnée GRIB réelle n'a pu être récupérée pour [${targetModelId}].`);
      err.statusCode = 502;
      throw err;
    }

    // 3. Découpage géographique binaire systématique (Subregion BoundingBox Cropping)
    addLog('info', `Application du découpage binaire géographique sur la zone exacte...`);
    const croppedBuffer = cropGrib2BufferToBbox(grib2Buffer, effectiveBbox);
    grib2Buffer = null;

    // 4. Inspection binaire complète du fichier GRIB2 produit
    let inspection = null;
    try {
      inspection = inspectGrib2Buffer(croppedBuffer, finalFilename, targetModelId, providerName);
    } catch (inspErr: any) {
      console.warn(`[INSPECTION WARN] ${inspErr.message}`);
    }

    // Sauvegarde physique du fichier GRIB2 découpé
    fs.writeFileSync(finalPath, croppedBuffer);

    const validation = validateGribFile(finalPath);
    if (!validation.valid) {
      try {
        fs.unlinkSync(finalPath);
      } catch {
        // ignore
      }
      const err: any = new Error(`Validation GRIB2 du fichier échouée : ${validation.error}`);
      err.statusCode = 502;
      throw err;
    }

    const stats = fs.statSync(finalPath);
    addLog('success', `Fichier GRIB2 découpé avec succès (${(stats.size / 1024).toFixed(1)} ko, format WMO valide).`);

    return res.json({
      success: true,
      filename: finalFilename,
      fileSize: stats.size,
      downloadUrl: `/api/download-grib/${finalFilename}`,
      inspection,
      logs,
    });
  } catch (err: any) {
    console.error(`[ERREUR CRITIQUE ACQUISITION DIRECTE]:`, err);
    const requiresKey = Boolean(
      err.requiresKey ||
        (err.message && (err.message.includes('Clé API Météo-France') || err.message.includes('Copernicus Marine')))
    );
    const statusCode =
      typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : requiresKey
          ? 401
          : 502;

    return res.status(statusCode).json({
      success: false,
      error: err.message || `Erreur d'acquisition à la source officielle`,
      requiresKey,
      details: err.details || err.message || String(err),
    });
  }
}

app.all('/api/run-avelbraz', handleDirectFetch);
app.all('/api/fetch-grib', handleDirectFetch);

// Explicit 404 JSON for ANY /api/* route so it NEVER falls through to vite.middlewares (which returns index.html)
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `Route API introuvable : ${req.method} ${req.originalUrl}`,
    details: 'Vérifiez le chemin ou la méthode HTTP de la requête API.',
  });
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AvelBraz server listening on port ${PORT} (mode: ${process.env.NODE_ENV || 'development'})`);
  });
}

start();

