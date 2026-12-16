import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const DIST_DIR = path.resolve(ROOT, 'dist');
const EXE_STAGE = path.resolve(ROOT, 'dist-exe');
const PUBLIC_BIN = path.resolve(ROOT, 'public', 'bin');
const PDF_PATH = path.resolve(ROOT, 'public', 'docs', 'AvelBraz_Manuel_Utilisateur.pdf');

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js' || ext === '.mjs') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.woff2') return 'font/woff2';
  return 'application/octet-stream';
}

function collectFiles(dir: string, urlPrefix = ''): Array<{ urlPath: string; diskPath: string }> {
  const out: Array<{ urlPath: string; diskPath: string }> = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir)) {
    // Only bundle web UI files (index.html + assets/*) — never old bin or dev attachments
    if (urlPrefix === '' && (entry === 'bin' || entry === 'exports' || entry === 'docs' || entry === 'assets')) {
      if (entry === 'assets') {
        const sub = path.join(dir, entry);
        for (const aEntry of fs.readdirSync(sub)) {
          if (aEntry === 'aistudio') continue;
          const aFull = path.join(sub, aEntry);
          if (fs.statSync(aFull).isFile()) {
            out.push({ urlPath: `/assets/${aEntry}`, diskPath: aFull });
          }
        }
      }
      continue;
    }
    const full = path.join(dir, entry);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectFiles(full, `${urlPrefix}/${entry}`));
    } else if (stat.isFile()) {
      out.push({ urlPath: `${urlPrefix}/${entry}`, diskPath: full });
    }
  }
  return out;
}

async function main() {
  const testLinux = process.argv.includes('--test-linux');

  console.log('[EXE] 1/4 Building React frontend (vite build)...');
  execSync('npx vite build', { cwd: ROOT, stdio: 'inherit' });

  if (!fs.existsSync(PDF_PATH)) {
    throw new Error(`Manuel PDF introuvable : ${PDF_PATH}. Executez generate_user_manual.ts d'abord.`);
  }

  fs.rmSync(EXE_STAGE, { recursive: true, force: true });
  fs.mkdirSync(EXE_STAGE, { recursive: true });
  fs.mkdirSync(PUBLIC_BIN, { recursive: true });

  console.log('[EXE] 2/4 Embedding frontend assets + PDF manual into standalone bundle...');
  const webFiles = collectFiles(DIST_DIR);
  const assetsLines: string[] = [
    'export interface EmbeddedAsset { mime: string; data: string; }',
    'export const EMBEDDED_ASSETS: Record<string, EmbeddedAsset> = {',
  ];

  for (const wf of webFiles) {
    const b64 = fs.readFileSync(wf.diskPath).toString('base64');
    const mime = getMimeType(wf.diskPath);
    assetsLines.push(`  ${JSON.stringify(wf.urlPath)}: { mime: ${JSON.stringify(mime)}, data: ${JSON.stringify(b64)} },`);
  }

  // Embed User Manual PDF
  const pdfB64 = fs.readFileSync(PDF_PATH).toString('base64');
  assetsLines.push(
    `  "/docs/AvelBraz_Manuel_Utilisateur.pdf": { mime: "application/pdf", data: ${JSON.stringify(pdfB64)} },`
  );
  assetsLines.push('};');
  fs.writeFileSync(path.join(EXE_STAGE, 'embeddedAssets.ts'), assetsLines.join('\n'), 'utf8');

  console.log(`[EXE]    Embedded ${webFiles.length + 1} files (${webFiles.map((w) => w.urlPath).join(', ')}, PDF)`);

  // Write standalone Express server entry importing project GRIB engine directly
  const entryCode = `import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { exec } from 'child_process';
import {
  BoundingBox,
  fetchDirectNoaaGfs,
  fetchDirectEcmwf,
  fetchDirectNoaaWaves,
  fetchDirectMeteoFrance,
  fetchDirectCopernicus,
  fetchDirectRegionalModel,
} from '../src/server/directSourceFetcher';
import { inspectGrib2Buffer } from '../src/server/gribInspector';
import { cropGrib2BufferToBbox } from '../src/server/gribCropper';
import { SQUID_MODELS } from '../src/data/squidModels';
import { EMBEDDED_ASSETS } from './embeddedAssets';

const app = express();
const BASE_PORT = Number(process.env.PORT) || 3000;
const NO_BROWSER = process.env.AVELBRAZ_NO_BROWSER === '1';

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});

app.use(express.json());
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Corps JSON invalide', details: err.message });
  }
  return next(err);
});

const gribsOutputDir = path.join(os.tmpdir(), 'avelbraz-gribs');
if (!fs.existsSync(gribsOutputDir)) {
  fs.mkdirSync(gribsOutputDir, { recursive: true });
}

const KNOWN_MODEL_ALIASES = new Set(['gfs-0p25', 'gfs-0p50', 'gfs-1p00', 'ecmwf', 'arome', 'arpege', 'ww3']);
function isKnownModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return SQUID_MODELS.some((m) => m.id.toLowerCase() === lower) || KNOWN_MODEL_ALIASES.has(lower);
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'avelbraz-grib-engine-standalone',
    modelsCount: SQUID_MODELS.length,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/models', (_req, res) => {
  res.json({ success: true, count: SQUID_MODELS.length, models: SQUID_MODELS });
});

function serveEmbedded(urlPath: string, res: express.Response, asAttachment = false, filename = ''): boolean {
  const asset = EMBEDDED_ASSETS[urlPath];
  if (!asset) return false;
  const buf = Buffer.from(asset.data, 'base64');
  res.setHeader('Content-Type', asset.mime);
  res.setHeader('Content-Length', buf.length.toString());
  if (asAttachment && filename) {
    res.setHeader('Content-Disposition', \`attachment; filename="\${filename}"\`);
    res.setHeader('Cache-Control', 'no-store');
  }
  res.end(buf);
  return true;
}

app.get('/docs/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (serveEmbedded(\`/docs/\${filename}\`, res, req.query.inline !== '1', filename)) return;
  res.status(404).json({ success: false, error: 'Document introuvable' });
});

app.get('/api/download-manual', (_req, res) => {
  if (serveEmbedded('/docs/AvelBraz_Manuel_Utilisateur.pdf', res, true, 'AvelBraz_Manuel_Utilisateur.pdf')) return;
  res.status(404).json({ success: false, error: 'Manuel PDF introuvable' });
});

app.get('/api/download-grib/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(gribsOutputDir, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, error: 'Fichier GRIB introuvable' });
  }
  const stat = fs.statSync(filePath);
  res.setHeader('Content-Type', 'application/x-grib2');
  res.setHeader('Content-Length', stat.size.toString());
  res.setHeader('Content-Disposition', \`attachment; filename="\${filename}"\`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache');
  fs.createReadStream(filePath).pipe(res);
});

function validateGribFile(filePath: string): { valid: boolean; error?: string } {
  if (!fs.existsSync(filePath)) return { valid: false, error: 'Fichier inexistant' };
  const stats = fs.statSync(filePath);
  if (stats.size < 64) return { valid: false, error: 'Fichier trop petit' };
  const fd = fs.openSync(filePath, 'r');
  const head = Buffer.alloc(8);
  fs.readSync(fd, head, 0, 8, 0);
  const tail = Buffer.alloc(4);
  fs.readSync(fd, tail, 0, 4, stats.size - 4);
  fs.closeSync(fd);
  if (head.subarray(0, 4).toString('ascii') !== 'GRIB') return { valid: false, error: 'Signature GRIB manquante' };
  if (head.readUInt8(7) !== 2) return { valid: false, error: 'Edition GRIB != 2' };
  if (tail.toString('ascii') !== '7777') return { valid: false, error: 'Section finale 7777 manquante' };
  return { valid: true };
}

async function handleDirectFetch(req: express.Request, res: express.Response) {
  try {
    if (!fs.existsSync(gribsOutputDir)) fs.mkdirSync(gribsOutputDir, { recursive: true });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const {
      model, modelId, latMin, latMax, lonMin, lonMax, bbox,
      step, timeStepHours, days, timeFrameDays, forecastHours,
      components = ['wind', 'pressure'], variables,
      token = '', meteoFranceApiKey = '', copernicusUser = '', copernicusPass = '',
    } = body;

    const rawModelId = (modelId ?? model ?? '').toString().trim();
    if (!rawModelId) return res.status(400).json({ success: false, error: 'Parametre modelId manquant.' });
    if (!isKnownModel(rawModelId)) return res.status(404).json({ success: false, error: \`Modele introuvable: \${rawModelId}\` });

    const hasBboxObj = bbox && typeof bbox === 'object';
    const parsedLatMin = Number(hasBboxObj ? bbox.latMin : latMin);
    const parsedLatMax = Number(hasBboxObj ? bbox.latMax : latMax);
    const parsedLonMin = Number(hasBboxObj ? bbox.lonMin : lonMin);
    const parsedLonMax = Number(hasBboxObj ? bbox.lonMax : lonMax);

    if (![parsedLatMin, parsedLatMax, parsedLonMin, parsedLonMax].every(Number.isFinite)) {
      return res.status(400).json({ success: false, error: 'Coordonnees geographiques invalides.' });
    }
    if (parsedLatMin < -90 || parsedLatMax > 90 || parsedLatMin >= parsedLatMax || parsedLonMin < -180 || parsedLonMax > 360 || parsedLonMin >= parsedLonMax) {
      return res.status(400).json({ success: false, error: 'Bornes geographiques (bbox) incoherentes.' });
    }

    const effectiveBbox: BoundingBox = { latMin: parsedLatMin, latMax: parsedLatMax, lonMin: parsedLonMin, lonMax: parsedLonMax };
    const effectiveDays = Number(timeFrameDays ?? days ?? 2);
    const effectiveStep = Number(timeStepHours ?? step ?? 3);
    const effectiveToken = (meteoFranceApiKey || token || '').toString();
    const requestedVars: string[] = Array.isArray(variables) && variables.length > 0
      ? variables.map(String)
      : Array.isArray(components) ? components.map(String) : ['wind', 'pressure'];

    const cleanModelName = rawModelId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const finalFilename = \`\${cleanModelName}_\${Date.now()}.grb\`;
    const finalPath = path.join(gribsOutputDir, finalFilename);
    const logs: Array<{ timestamp: string; level: string; text: string }> = [];
    const addLog = (level: string, text: string) => {
      const now = new Date();
      logs.push({ timestamp: now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0'), level, text });
    };

    const mLower = rawModelId.toLowerCase();
    const isMeteoFrance = mLower.includes('arome') || mLower.includes('arpege') || mLower.includes('mfwam');
    const isCopernicus = mLower.includes('mercator') || mLower.includes('myocean');
    let grib2Buffer: Buffer | null = null;
    let providerName = 'NOAA NOMADS';

    if (isMeteoFrance) {
      const cleanMfToken = (meteoFranceApiKey || token || '').toString().trim();
      if (!cleanMfToken) {
        return res.status(401).json({
          success: false,
          error: \`Clé API Météo-France requise pour le modèle [\${rawModelId}]. Aucun jeton n'a été renseigné dans les Réglages. Aucun téléchargement de substitution n'a été effectué afin de ne pas vous induire en erreur de navigation.\`,
          requiresKey: true,
          modelId: rawModelId,
          provider: 'Météo-France',
        });
      }
      grib2Buffer = await fetchDirectMeteoFrance(rawModelId, effectiveBbox, effectiveDays, effectiveStep, cleanMfToken, requestedVars);
      providerName = 'Météo-France REST API';
    } else if (isCopernicus) {
      const cleanCopUser = (copernicusUser || '').toString().trim();
      const cleanCopPass = (copernicusPass || '').toString().trim();
      if (!cleanCopUser || !cleanCopPass) {
        return res.status(401).json({
          success: false,
          error: \`Identifiants Copernicus Marine requis pour le modèle [\${rawModelId}]. Veuillez renseigner votre compte marine.copernicus.eu (nom d'utilisateur et mot de passe) dans les Réglages AvelBraz. Aucun téléchargement de substitution n'a été effectué afin de ne pas vous induire en erreur de navigation.\`,
          requiresKey: true,
          modelId: rawModelId,
          provider: 'Copernicus Marine',
        });
      }
      grib2Buffer = await fetchDirectCopernicus(rawModelId, effectiveBbox, effectiveDays, effectiveStep, { user: cleanCopUser, password: cleanCopPass }, requestedVars);
      providerName = 'Copernicus Marine';
    } else if (mLower.includes('ww3') || mLower.includes('wave')) {
      grib2Buffer = await fetchDirectNoaaWaves(effectiveBbox, effectiveDays, effectiveStep, forecastHours, requestedVars);
      providerName = 'NOAA Waves';
    } else if (mLower.includes('marc') || (mLower.includes('wam') && !mLower.includes('mfwam'))) {
      grib2Buffer = await fetchDirectRegionalModel(rawModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = mLower.includes('marc') ? 'IFREMER MARC' : 'WAM Group';
    } else if (mLower.includes('rtofs')) {
      grib2Buffer = await fetchDirectRegionalModel(rawModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = 'NOAA RTOFS';
    } else if (mLower.includes('ecmwf') || mLower.includes('aifs') || mLower.includes('graphcast') || mLower.includes('fourcastnet') || mLower.includes('pangu') || mLower.includes('gefs-ai')) {
      grib2Buffer = await fetchDirectEcmwf(effectiveBbox, effectiveDays, effectiveStep, forecastHours, requestedVars, rawModelId);
      providerName = mLower.includes('gefs-ai') ? 'NOAA GEFS-AI' : 'ECMWF Open Data';
    } else if (mLower.startsWith('gfs') || mLower.includes('gefs')) {
      const resStr = mLower.includes('45km') || mLower.includes('050') ? '0p50' : mLower.includes('90km') || mLower.includes('100') ? '1p00' : '0p25';
      grib2Buffer = await fetchDirectNoaaGfs(effectiveBbox, effectiveDays, effectiveStep, resStr, forecastHours, requestedVars);
      providerName = 'NOAA NOMADS';
    } else {
      grib2Buffer = await fetchDirectRegionalModel(rawModelId, effectiveBbox, effectiveDays, effectiveStep, requestedVars);
      providerName = mLower.includes('icon') ? 'DWD ICON' : mLower.includes('harmonie') ? 'KNMI HARMONIE' : mLower.includes('lamma') ? 'LaMMA' : 'NOAA Regional';
    }

    if (!grib2Buffer || grib2Buffer.length < 32) {
      return res.status(502).json({ success: false, error: \`Aucune donnee GRIB recuperee pour [\${rawModelId}].\` });
    }

    const croppedBuffer = cropGrib2BufferToBbox(grib2Buffer, effectiveBbox);
    grib2Buffer = null;

    let inspection = null;
    try { inspection = inspectGrib2Buffer(croppedBuffer, finalFilename, rawModelId, providerName); } catch {}
    fs.writeFileSync(finalPath, croppedBuffer);
    const val = validateGribFile(finalPath);
    if (!val.valid) {
      try { fs.unlinkSync(finalPath); } catch {}
      return res.status(502).json({ success: false, error: \`Validation GRIB2 echouee: \${val.error}\` });
    }
    const stats = fs.statSync(finalPath);
    addLog('success', \`Fichier GRIB2 decoupe (\${(stats.size / 1024).toFixed(1)} ko).\`);
    return res.json({
      success: true,
      filename: finalFilename,
      fileSize: stats.size,
      downloadUrl: \`/api/download-grib/\${finalFilename}\`,
      inspection,
      logs,
    });
  } catch (err: any) {
    const requiresKey = Boolean(err.requiresKey || (err.message && (err.message.includes('Meteo-France') || err.message.includes('Copernicus Marine'))));
    return res.status(err.statusCode || (requiresKey ? 401 : 502)).json({
      success: false,
      error: err.message || 'Erreur acquisition GRIB2',
      requiresKey,
    });
  }
}

app.all('/api/run-avelbraz', handleDirectFetch);
app.all('/api/fetch-grib', handleDirectFetch);
app.all('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: \`Route API introuvable : \${req.method} \${req.originalUrl}\` });
});

// Serve embedded SPA & static assets
app.get('*', (req, res) => {
  const reqPath = req.path === '/' ? '/index.html' : req.path;
  if (serveEmbedded(reqPath, res)) return;
  serveEmbedded('/index.html', res);
});

function openBrowser(url: string) {
  if (NO_BROWSER) return;
  if (process.platform === 'win32') {
    exec(\`cmd /c start "" "\${url}"\`);
  } else if (process.platform === 'darwin') {
    exec(\`open "\${url}"\`);
  } else {
    exec(\`xdg-open "\${url}" >/dev/null 2>&1 &\`);
  }
}

function listenWithFallback(port: number, maxPort: number) {
  const server = http.createServer(app);
  server.once('error', (err: any) => {
    if (err && err.code === 'EADDRINUSE' && port < maxPort) {
      listenWithFallback(port + 1, maxPort);
    } else {
      console.error('Impossible de demarrer AvelBraz:', err);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const url = \`http://127.0.0.1:\${port}\`;
    console.log('');
    console.log('==================================================================');
    console.log('  AvelBraz v2.0 - Acquisition GRIB Edition 2 (Application Autonome)');
    console.log('==================================================================');
    console.log(\`  Interface active sur : \${url}\`);
    console.log('  Ouverture automatique dans votre navigateur...');
    console.log('  Laissez cette fenetre ouverte pendant la navigation.');
    console.log('  Appuyez sur Ctrl+C ou fermez la fenetre pour quitter.');
    console.log('==================================================================');
    console.log('');
    openBrowser(url);
  });
}

listenWithFallback(BASE_PORT, BASE_PORT + 20);
`;

  const entryFile = path.join(EXE_STAGE, 'avelbraz-win-entry.ts');
  fs.writeFileSync(entryFile, entryCode, 'utf8');

  if (testLinux) {
    console.log('[EXE] 3/4 Compiling Linux test binary for runtime verification...');
    execSync(`bun build --compile "${entryFile}" --outfile /tmp/avelbraz-linux-test`, {
      cwd: ROOT,
      stdio: 'inherit',
    });
  }

  console.log('[EXE] 4/4 Cross-compiling standalone Windows executable (AvelBraz.exe)...');
  const winExeOut = path.join(PUBLIC_BIN, 'AvelBraz.exe');
  execSync(`bun build --compile --target=bun-windows-x64 "${entryFile}" --outfile "${winExeOut}"`, {
    cwd: ROOT,
    stdio: 'inherit',
  });

  // Write Windows Start Menu shortcut installer script
  const batPath = path.join(PUBLIC_BIN, 'Installer_Menu_Demarrer.bat');
  const batContent = `@echo off
title Installation d AvelBraz dans le Menu Demarrer
echo ========================================================
echo   Installation du raccourci AvelBraz dans le Menu Demarrer
echo ========================================================
set "TARGET=%~dp0AvelBraz.exe"
set "SHORTCUT=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\AvelBraz.lnk"
powershell -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%SHORTCUT%'); $s.TargetPath = '%TARGET%'; $s.WorkingDirectory = '%~dp0'; $s.Description = 'AvelBraz - Moteur d Acquisition et de Decoupage GRIB2'; $s.Save()"
echo.
echo [SUCCES] AvelBraz a ete ajoute au Menu Demarrer avec succes !
echo Vous pouvez desormais lancer AvelBraz directement depuis votre Menu Demarrer Windows.
echo.
pause
`;
  fs.writeFileSync(batPath, batContent, 'utf8');

  // Clean up old unrelated files in public/bin if present
  for (const old of ['grib2sail-cli.exe', 'windows.zip', 'CHANGELOG.md', 'LICENSE', 'README.md']) {
    const p = path.join(PUBLIC_BIN, old);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  // Keep workspace tidy
  fs.rmSync(EXE_STAGE, { recursive: true, force: true });

  const stat = fs.statSync(winExeOut);
  console.log(`[EXE] Built successfully: ${winExeOut} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`[EXE] Start menu installer created: ${batPath}`);
}

main().catch((err) => {
  console.error('[EXE] Build failed:', err);
  process.exit(1);
});
