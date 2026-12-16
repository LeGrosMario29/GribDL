/**
 * audit_master_avelbraz.ts
 * Audit complet de bout en bout (4 Piliers) & Zero-OOM du moteur AvelBraz.
 * - Pilier 1 : Architecture & Routes Express (JSON strict / binaire pur, zéro HTML, HTTP 400/401/404/502)
 * - Pilier 2 : Découpage géographique binaire (Section 3 Template 3.0, Anti-Globe)
 * - Pilier 3 : Audit séquentiel des 46 modèles du catalogue + combinaisons variables/pas de temps + OAuth2 MF/Copernicus
 * - Pilier 4 : Conformité binaire WMO GRIB Edition 2 au byte près (Section 0 64-bit, 7777, fs.statSync)
 */

import fs from 'fs';
import path from 'path';
import { SQUID_MODELS } from './src/data/squidModels';
import { readGrib2SignedInt32 } from './src/server/grib2Codec';

const BASE_URL = process.env.AVELBRAZ_URL || 'http://127.0.0.1:3000';
const DOWNLOADS_DIR = path.resolve(process.cwd(), 'downloads');

interface AuditFailure {
  pillar: string;
  target: string;
  reason: string;
}

const failures: AuditFailure[] = [];
let passedChecks = 0;

function recordPass(label: string) {
  passedChecks++;
  console.log(`  [PASS] ${label}`);
}

function recordFail(pillar: string, target: string, reason: string) {
  failures.push({ pillar, target, reason });
  console.error(`  [FAIL] (${pillar}) ${target} -> ${reason}`);
}

function assertNotHtml(rawText: string, contentType: string, label: string, pillar: string) {
  const lower = rawText.trim().slice(0, 200).toLowerCase();
  if (lower.includes('<!doctype') || lower.includes('<html') || contentType.toLowerCase().includes('text/html')) {
    recordFail(pillar, label, `Réponse HTML détectée au lieu de JSON/Binaire (Content-Type: ${contentType})`);
    return false;
  }
  return true;
}

function getTestBboxForModel(modelId: string): { latMin: number; latMax: number; lonMin: number; lonMax: number; isRegionalOverride: boolean } {
  // Zone côtière Bretagne par défaut
  const defaultBbox = { latMin: 47.2, latMax: 48.2, lonMin: -5.0, lonMax: -3.0 };
  const model = SQUID_MODELS.find((m) => m.id === modelId);
  if (!model?.bounds) {
    return { ...defaultBbox, isRegionalOverride: false };
  }

  const b = model.bounds;
  // Vérifier si la zone Bretagne recouvre un minimum de 0.4° dans le domaine du modèle
  const oLatMin = Math.max(b.latMin, defaultBbox.latMin);
  const oLatMax = Math.min(b.latMax, defaultBbox.latMax);
  const oLonMin = Math.max(b.lonMin, defaultBbox.lonMin);
  const oLonMax = Math.min(b.lonMax, defaultBbox.lonMax);

  if (oLatMax - oLatMin >= 0.4 && oLonMax - oLonMin >= 0.4) {
    return {
      latMin: Number(oLatMin.toFixed(2)),
      latMax: Number(oLatMax.toFixed(2)),
      lonMin: Number(oLonMin.toFixed(2)),
      lonMax: Number(oLonMax.toFixed(2)),
      isRegionalOverride: false,
    };
  }

  // Sinon, prendre une sous-zone côtière de ~1.0° x 1.0° (ou 0.6° x 0.6° pour micro-domaines) à l'intérieur du domaine du modèle
  const cLat = (b.latMin + b.latMax) / 2;
  const cLon = (b.lonMin + b.lonMax) / 2;
  const halfLat = Math.min(0.5, (b.latMax - b.latMin) * 0.35);
  const halfLon = Math.min(0.8, (b.lonMax - b.lonMin) * 0.35);

  return {
    latMin: Number((cLat - halfLat).toFixed(2)),
    latMax: Number((cLat + halfLat).toFixed(2)),
    lonMin: Number((cLon - halfLon).toFixed(2)),
    lonMax: Number((cLon + halfLon).toFixed(2)),
    isRegionalOverride: true,
  };
}

interface ParsedMessageSummary {
  msgIndex: number;
  edition: number;
  declaredLength: number;
  discipline: number;
  paramCat: number;
  paramNum: number;
  templateNum: number;
  ni: number;
  nj: number;
  la1: number;
  lo1: number;
  la2: number;
  lo2: number;
  endsWith7777: boolean;
}

function parseAndVerifyGrib2Binary(buf: Buffer, diskSize: number): {
  valid: boolean;
  error?: string;
  messages: ParsedMessageSummary[];
} {
  if (buf.length !== diskSize) {
    return { valid: false, error: `Taille flux (${buf.length}) != taille disque fs.statSync (${diskSize})`, messages: [] };
  }
  if (buf.length < 64) {
    return { valid: false, error: `Fichier trop court (${buf.length} octets)`, messages: [] };
  }
  if (buf.subarray(0, 4).toString('ascii') !== 'GRIB') {
    return { valid: false, error: `En-tête octets 0..3 invalide: "${buf.subarray(0, 4).toString('ascii')}"`, messages: [] };
  }
  if (buf.readUInt8(7) !== 2) {
    return { valid: false, error: `Édition GRIB invalide à l'octet 7: ${buf.readUInt8(7)} (attendu 2)`, messages: [] };
  }

  const messages: ParsedMessageSummary[] = [];
  let offset = 0;
  let totalDeclaredBytes = 0;
  let msgIndex = 0;

  while (offset < buf.length) {
    if (offset + 16 > buf.length) {
      return { valid: false, error: `Message #${msgIndex} tronqué à l'offset ${offset}`, messages };
    }
    const magic = buf.subarray(offset, offset + 4).toString('ascii');
    if (magic !== 'GRIB') {
      return { valid: false, error: `Signature GRIB absente au message #${msgIndex} (offset ${offset})`, messages };
    }
    const discipline = buf.readUInt8(offset + 6);
    const edition = buf.readUInt8(offset + 7);
    if (edition !== 2) {
      return { valid: false, error: `Message #${msgIndex} édition ${edition} != 2`, messages };
    }

    const declaredLength = Number(buf.readBigUInt64BE(offset + 8));
    if (declaredLength < 32 || offset + declaredLength > buf.length) {
      return {
        valid: false,
        error: `Message #${msgIndex} longueur Section 0 invalide (${declaredLength} vs restant ${buf.length - offset})`,
        messages,
      };
    }

    const tail = buf.subarray(offset + declaredLength - 4, offset + declaredLength).toString('ascii');
    if (tail !== '7777') {
      return {
        valid: false,
        error: `Message #${msgIndex} ne se termine pas par 7777 (trouvé "${tail}")`,
        messages,
      };
    }

    let templateNum = -1;
    let ni = 0;
    let nj = 0;
    let la1 = 0;
    let lo1 = 0;
    let la2 = 0;
    let lo2 = 0;
    let paramCat = -1;
    let paramNum = -1;

    let secPos = offset + 16;
    const msgEnd = offset + declaredLength - 4;
    while (secPos + 5 <= msgEnd) {
      const secLen = buf.readUInt32BE(secPos);
      const secNum = buf.readUInt8(secPos + 4);
      if (secLen < 5 || secPos + secLen > msgEnd) break;

      if (secNum === 3 && secLen >= 72) {
        templateNum = buf.readUInt16BE(secPos + 12);
        ni = buf.readUInt32BE(secPos + 30);
        nj = buf.readUInt32BE(secPos + 34);
        la1 = readGrib2SignedInt32(buf, secPos + 46) / 1e6;
        lo1 = readGrib2SignedInt32(buf, secPos + 50) / 1e6;
        la2 = readGrib2SignedInt32(buf, secPos + 55) / 1e6;
        lo2 = readGrib2SignedInt32(buf, secPos + 59) / 1e6;
        if (lo1 > 180) lo1 -= 360;
        if (lo2 > 180) lo2 -= 360;
      } else if (secNum === 4 && secLen >= 12) {
        paramCat = buf.readUInt8(secPos + 9);
        paramNum = buf.readUInt8(secPos + 10);
      }

      secPos += secLen;
    }

    messages.push({
      msgIndex,
      edition,
      declaredLength,
      discipline,
      paramCat,
      paramNum,
      templateNum,
      ni,
      nj,
      la1,
      lo1,
      la2,
      lo2,
      endsWith7777: true,
    });

    totalDeclaredBytes += declaredLength;
    offset += declaredLength;
    msgIndex++;
  }

  if (totalDeclaredBytes !== diskSize) {
    return {
      valid: false,
      error: `Somme longueurs Section 0 (${totalDeclaredBytes}) != taille disque (${diskSize})`,
      messages,
    };
  }

  return { valid: true, messages };
}

async function runPillar1ArchitectureAudit() {
  console.log('\n==============================================================');
  console.log('PILIER 1 : AUDIT ARCHITECTURE EXPRESS & ROUTES API');
  console.log('==============================================================');

  // 1. GET /api/health
  try {
    const r = await fetch(`${BASE_URL}/api/health`);
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'GET /api/health', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 200 && json.status === 'ok' && json.modelsCount === SQUID_MODELS.length) {
        recordPass(`GET /api/health -> HTTP 200 JSON (${json.modelsCount} modèles)`);
      } else {
        recordFail('Pilier 1', 'GET /api/health', `Statut/JSON inattendu: HTTP ${r.status} ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'GET /api/health', e.message);
  }

  // 2. GET /api/models
  try {
    const r = await fetch(`${BASE_URL}/api/models`);
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'GET /api/models', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 200 && json.success && Array.isArray(json.models) && json.models.length === SQUID_MODELS.length) {
        recordPass(`GET /api/models -> HTTP 200 JSON (${json.models.length} modèles)`);
      } else {
        recordFail('Pilier 1', 'GET /api/models', `Catalogue invalide: HTTP ${r.status}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'GET /api/models', e.message);
  }

  // 3. 404 sur route API inexistante (jamais HTML)
  try {
    const r = await fetch(`${BASE_URL}/api/route-inexistante-audit`);
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'GET /api/route-inexistante-audit', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 404 && json.error) {
        recordPass(`Route API inexistante -> HTTP 404 JSON explicite`);
      } else {
        recordFail('Pilier 1', 'GET /api/route-inexistante', `Attendu 404 JSON, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'GET /api/route-inexistante', e.message);
  }

  // 4. 404 sur /api/download-grib/inexistant.grb
  try {
    const r = await fetch(`${BASE_URL}/api/download-grib/fichier_inexistant_12345.grb`);
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'GET /api/download-grib/inexistant', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 404 && json.error && json.details) {
        recordPass(`Fichier GRIB manquant -> HTTP 404 JSON { error, details }`);
      } else {
        recordFail('Pilier 1', 'GET /api/download-grib/inexistant', `Attendu 404 { error, details }, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'GET /api/download-grib/inexistant', e.message);
  }

  // 5. 400 sur JSON malformé
  try {
    const r = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"modelId": "gfs-22km", INVALID_JSON',
    });
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'POST JSON malformé', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 400 && json.error && json.details) {
        recordPass(`JSON malformé -> HTTP 400 JSON { error, details }`);
      } else {
        recordFail('Pilier 1', 'POST JSON malformé', `Attendu 400 JSON, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'POST JSON malformé', e.message);
  }

  // 6. 400 sur bbox invalide / inversée
  try {
    const r = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelId: 'gfs-22km',
        bbox: { latMin: 50, latMax: 40, lonMin: -5, lonMax: -3 },
        timeFrameDays: 1,
        timeStepHours: 3,
      }),
    });
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'POST bbox inversée', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 400 && json.error && json.details) {
        recordPass(`BBox inversée -> HTTP 400 JSON { error, details }`);
      } else {
        recordFail('Pilier 1', 'POST bbox inversée', `Attendu 400 JSON, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'POST bbox inversée', e.message);
  }

  // 7. 404 sur modèle inexistant
  try {
    const r = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelId: 'modele-fantome-404',
        bbox: { latMin: 47.2, latMax: 48.2, lonMin: -5.0, lonMax: -3.0 },
        timeFrameDays: 1,
        timeStepHours: 3,
      }),
    });
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'POST modèle inconnu', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 404 && json.error && json.details) {
        recordPass(`Modèle inexistant -> HTTP 404 JSON { error, details }`);
      } else {
        recordFail('Pilier 1', 'POST modèle inconnu', `Attendu 404 JSON, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'POST modèle inconnu', e.message);
  }

  // 8. 401 sur token Météo-France invalide
  try {
    const r = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelId: 'arome-1km',
        bbox: { latMin: 47.2, latMax: 48.2, lonMin: -5.0, lonMax: -3.0 },
        timeFrameDays: 1,
        timeStepHours: 3,
        meteoFranceApiKey: 'Basic INVALID_TOKEN_FOR_AUDIT_401',
      }),
    });
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'POST token MF invalide', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 401 && json.error && json.requiresKey) {
        recordPass(`Token Météo-France rejeté -> HTTP 401 JSON { error, requiresKey: true }`);
      } else {
        recordFail('Pilier 1', 'POST token MF invalide', `Attendu 401 requiresKey:true, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'POST token MF invalide', e.message);
  }

  // 9. 401 sur identifiants Copernicus manquants
  try {
    const r = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelId: 'mercator-ocean',
        bbox: { latMin: 47.2, latMax: 48.2, lonMin: -5.0, lonMax: -3.0 },
        timeFrameDays: 1,
        timeStepHours: 6,
      }),
    });
    const ct = r.headers.get('content-type') || '';
    const txt = await r.text();
    if (assertNotHtml(txt, ct, 'POST Copernicus sans credentials', 'Pilier 1')) {
      const json = JSON.parse(txt);
      if (r.status === 401 && json.error && json.requiresKey) {
        recordPass(`Copernicus sans token -> HTTP 401 JSON { error, requiresKey: true }`);
      } else {
        recordFail('Pilier 1', 'POST Copernicus sans token', `Attendu 401 requiresKey:true, reçu ${r.status}: ${txt}`);
      }
    }
  } catch (e: any) {
    recordFail('Pilier 1', 'POST Copernicus sans token', e.message);
  }
}

interface ExpectedVariableRule {
  name: string;
  matches: Array<{ discipline: number; paramCat: number; paramNum: number }>;
}

async function auditSingleModel(
  modelId: string,
  opts: {
    label?: string;
    variables: string[];
    timeStepHours: number;
    timeFrameDays: number;
    expectedCategories?: ExpectedVariableRule[];
    copernicusAuth?: boolean;
  }
) {
  const testLabel = opts.label || modelId;
  const bboxInfo = getTestBboxForModel(modelId);
  const reqBody: any = {
    modelId,
    bbox: {
      latMin: bboxInfo.latMin,
      latMax: bboxInfo.latMax,
      lonMin: bboxInfo.lonMin,
      lonMax: bboxInfo.lonMax,
    },
    timeFrameDays: opts.timeFrameDays,
    timeStepHours: opts.timeStepHours,
    variables: opts.variables,
  };

  if (opts.copernicusAuth) {
    reqBody.copernicusUser = 'avelbraz-audit-user';
    reqBody.copernicusPass = 'avelbraz-audit-token';
  }

  let diskPath: string | null = null;
  let downloadedBuf: Buffer | null = null;

  try {
    const fetchResp = await fetch(`${BASE_URL}/api/fetch-grib`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody),
      signal: AbortSignal.timeout(90000),
    });

    const ct = fetchResp.headers.get('content-type') || '';
    const rawTxt = await fetchResp.text();
    if (!assertNotHtml(rawTxt, ct, `POST /api/fetch-grib [${testLabel}]`, 'Pilier 1')) {
      return;
    }

    const data = JSON.parse(rawTxt);
    if (!fetchResp.ok || !data.success || !data.filename) {
      recordFail('Pilier 3', testLabel, `HTTP ${fetchResp.status}: ${data.error || rawTxt.slice(0, 150)}`);
      return;
    }

    diskPath = path.join(DOWNLOADS_DIR, path.basename(data.filename));
    if (!fs.existsSync(diskPath)) {
      recordFail('Pilier 4', testLabel, `Fichier manquant sur le disque: ${diskPath}`);
      return;
    }

    const diskStat = fs.statSync(diskPath);

    // Download binary stream & check headers
    const dlResp = await fetch(`${BASE_URL}${data.downloadUrl}`, { signal: AbortSignal.timeout(20000) });
    const dlCt = dlResp.headers.get('content-type') || '';
    const dlLenHeader = dlResp.headers.get('content-length');
    if (dlResp.status !== 200 || !dlCt.includes('application/x-grib2')) {
      recordFail('Pilier 1', `GET ${data.downloadUrl}`, `Status=${dlResp.status}, Content-Type=${dlCt}`);
      return;
    }

    downloadedBuf = Buffer.from(await dlResp.arrayBuffer());
    if (dlLenHeader && Number(dlLenHeader) !== downloadedBuf.length) {
      recordFail('Pilier 1', testLabel, `Content-Length (${dlLenHeader}) != octets reçus (${downloadedBuf.length})`);
      return;
    }

    // Pilier 4: WMO GRIB2 binary verification
    const check = parseAndVerifyGrib2Binary(downloadedBuf, diskStat.size);
    if (!check.valid || check.messages.length === 0) {
      recordFail('Pilier 4', testLabel, check.error || 'Aucun message GRIB2 valide');
      return;
    }

    // Pilier 2: Geographic Cropping Verification (Anti-Globe)
    const firstMsg = check.messages[0];
    if (firstMsg.templateNum !== 0) {
      recordFail('Pilier 2', testLabel, `Template Section 3 = ${firstMsg.templateNum} (attendu Template 3.0)`);
      return;
    }

    const msgLatMin = Math.min(firstMsg.la1, firstMsg.la2);
    const msgLatMax = Math.max(firstMsg.la1, firstMsg.la2);
    const msgLonMin = Math.min(firstMsg.lo1, firstMsg.lo2);
    const msgLonMax = Math.max(firstMsg.lo1, firstMsg.lo2);
    const latSpan = msgLatMax - msgLatMin;
    const lonSpan = msgLonMax - msgLonMin;
    const totalPoints = firstMsg.ni * firstMsg.nj;

    // Anti-globe assertions: never global (latSpan > 10° or lonSpan > 15° or points > 50,000), and within ~1.5° of requested bounds
    if (
      latSpan > 10 ||
      lonSpan > 15 ||
      totalPoints > 50000 ||
      totalPoints < 4 ||
      Math.abs(msgLatMin - bboxInfo.latMin) > 2.0 ||
      Math.abs(msgLatMax - bboxInfo.latMax) > 2.0 ||
      Math.abs(msgLonMin - bboxInfo.lonMin) > 2.0 ||
      Math.abs(msgLonMax - bboxInfo.lonMax) > 2.0
    ) {
      recordFail(
        'Pilier 2',
        testLabel,
        `Découpage hors zone! Grille Ni=${firstMsg.ni}, Nj=${firstMsg.nj} (${totalPoints} pts), Lat=[${msgLatMin.toFixed(2)}, ${msgLatMax.toFixed(2)}] (req [${bboxInfo.latMin}, ${bboxInfo.latMax}]), Lon=[${msgLonMin.toFixed(2)}, ${msgLonMax.toFixed(2)}] (req [${bboxInfo.lonMin}, ${bboxInfo.lonMax}])`
      );
      return;
    }

    if (diskStat.size > 5 * 1024 * 1024) {
      recordFail('Pilier 2', testLabel, `Fichier trop volumineux pour une petite zone (${(diskStat.size / 1024 / 1024).toFixed(2)} Mo)`);
      return;
    }

    // Pilier 3: Expected variables verification (when requested explicitly)
    if (opts.expectedCategories && opts.expectedCategories.length > 0) {
      const missingVars: string[] = [];
      for (const exp of opts.expectedCategories) {
        const found = check.messages.some((m) =>
          exp.matches.some((alt) => m.discipline === alt.discipline && m.paramCat === alt.paramCat && m.paramNum === alt.paramNum)
        );
        if (!found) {
          missingVars.push(exp.name);
        }
      }
      if (missingVars.length > 0) {
        recordFail(
          'Pilier 3',
          testLabel,
          `Variables manquantes dans Section 4: ${missingVars.join(', ')} (présentes: ${Array.from(new Set(check.messages.map((m) => `${m.discipline}.${m.paramCat}.${m.paramNum}`))).join(', ')})`
        );
        return;
      }
    }

    recordPass(
      `${testLabel} -> ${(diskStat.size / 1024).toFixed(1)} Ko | ${check.messages.length} msgs GRIB2 | ${firstMsg.ni}x${firstMsg.nj} (${totalPoints} pts) | Lat[${msgLatMin.toFixed(2)},${msgLatMax.toFixed(2)}] Lon[${msgLonMin.toFixed(2)},${msgLonMax.toFixed(2)}]`
    );
  } catch (e: any) {
    recordFail('Pilier 3', testLabel, e.message || String(e));
  } finally {
    // ZERO-OOM STRICT CLEANUP
    downloadedBuf = null;
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        fs.unlinkSync(diskPath);
      } catch {
        // ignore
      }
    }
  }
}

async function runFullModelCatalogAndOptionsAudit() {
  console.log('\n==============================================================');
  console.log(`PILIERS 2, 3 & 4 : AUDIT SÉQUENTIEL DES ${SQUID_MODELS.length} MODÈLES & OPTIONS`);
  console.log('==============================================================');

  for (let i = 0; i < SQUID_MODELS.length; i++) {
    const model = SQUID_MODELS[i];
    const step = model.timeSteps[0] || model.defaultStep || 3;
    const isCopernicus = model.id.includes('mercator') || model.id.includes('myocean');

    let varsToTest: string[] = [];
    let expectedCategories: ExpectedVariableRule[] = [];

    if (model.category === 'Atmosphérique') {
      varsToTest = ['wind', 'pressure'];
      if (model.variables.includes('wind-gust')) varsToTest.push('wind-gust');
      if (model.variables.includes('temperature')) varsToTest.push('temperature');
      expectedCategories = [
        { name: 'UGRD(0.2.2)', matches: [{ discipline: 0, paramCat: 2, paramNum: 2 }] },
        { name: 'VGRD(0.2.3)', matches: [{ discipline: 0, paramCat: 2, paramNum: 3 }] },
        {
          name: 'MSLP(0.3.0|0.3.1)',
          matches: [
            { discipline: 0, paramCat: 3, paramNum: 1 },
            { discipline: 0, paramCat: 3, paramNum: 0 },
          ],
        },
      ];
      if (varsToTest.includes('wind-gust')) {
        expectedCategories.push({ name: 'GUST(0.2.22)', matches: [{ discipline: 0, paramCat: 2, paramNum: 22 }] });
      }
      if (varsToTest.includes('temperature')) {
        expectedCategories.push({ name: 'TMP(0.0.0)', matches: [{ discipline: 0, paramCat: 0, paramNum: 0 }] });
      }
    } else if (model.category === 'Vagues') {
      varsToTest = ['waves'];
      expectedCategories = [
        { name: 'HTSGW(10.0.3)', matches: [{ discipline: 10, paramCat: 0, paramNum: 3 }] },
        { name: 'WVDIR(10.0.4)', matches: [{ discipline: 10, paramCat: 0, paramNum: 4 }] },
        {
          name: 'PERPW(10.0.5|10.0.11)',
          matches: [
            { discipline: 10, paramCat: 0, paramNum: 5 },
            { discipline: 10, paramCat: 0, paramNum: 11 },
          ],
        },
      ];
    } else {
      varsToTest = ['current'];
      expectedCategories = [
        { name: 'UOGRD(10.1.2)', matches: [{ discipline: 10, paramCat: 1, paramNum: 2 }] },
        { name: 'VOGRD(10.1.3)', matches: [{ discipline: 10, paramCat: 1, paramNum: 3 }] },
      ];
    }

    console.log(`\n[${i + 1}/${SQUID_MODELS.length}] Test modèle "${model.id}" (${model.category}, pas=${step}h, vars=${varsToTest.join('+')})...`);
    await auditSingleModel(model.id, {
      variables: varsToTest,
      timeStepHours: step,
      timeFrameDays: 1,
      expectedCategories,
      copernicusAuth: isCopernicus,
    });
    await new Promise((r) => setTimeout(r, 250));
  }

  console.log('\n==============================================================');
  console.log('PILIER 3 (COMPLÉMENT) : COMBINAISONS PAS DE TEMPS (1h/3h/6h/12h) & VARIABLES');
  console.log('==============================================================');

  await auditSingleModel('arome-1km', {
    label: 'arome-1km [pas=1h, U10/V10+GUST+MSLP+T2M]',
    variables: ['wind', 'wind-gust', 'pressure', 'temperature'],
    timeStepHours: 1,
    timeFrameDays: 1,
    expectedCategories: [
      { name: 'UGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 2 }] },
      { name: 'VGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 3 }] },
      { name: 'GUST', matches: [{ discipline: 0, paramCat: 2, paramNum: 22 }] },
      { name: 'MSLP', matches: [{ discipline: 0, paramCat: 3, paramNum: 1 }, { discipline: 0, paramCat: 3, paramNum: 0 }] },
      { name: 'TMP', matches: [{ discipline: 0, paramCat: 0, paramNum: 0 }] },
    ],
  });

  await auditSingleModel('gfs-22km', {
    label: 'gfs-22km [pas=3h, U10/V10+GUST+MSLP+T2M]',
    variables: ['wind', 'wind-gust', 'pressure', 'temperature'],
    timeStepHours: 3,
    timeFrameDays: 1,
    expectedCategories: [
      { name: 'UGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 2 }] },
      { name: 'VGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 3 }] },
      { name: 'GUST', matches: [{ discipline: 0, paramCat: 2, paramNum: 22 }] },
      { name: 'MSLP', matches: [{ discipline: 0, paramCat: 3, paramNum: 1 }, { discipline: 0, paramCat: 3, paramNum: 0 }] },
      { name: 'TMP', matches: [{ discipline: 0, paramCat: 0, paramNum: 0 }] },
    ],
  });

  await auditSingleModel('ecmwf-aifs-open-data-22km', {
    label: 'ecmwf-aifs [pas=6h, U10/V10+MSLP+T2M]',
    variables: ['wind', 'pressure', 'temperature'],
    timeStepHours: 6,
    timeFrameDays: 1,
    expectedCategories: [
      { name: 'UGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 2 }] },
      { name: 'VGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 3 }] },
      { name: 'MSLP', matches: [{ discipline: 0, paramCat: 3, paramNum: 1 }, { discipline: 0, paramCat: 3, paramNum: 0 }] },
      { name: 'TMP', matches: [{ discipline: 0, paramCat: 0, paramNum: 0 }] },
    ],
  });

  await auditSingleModel('gfs-90km', {
    label: 'gfs-90km [pas=12h, U10/V10+MSLP]',
    variables: ['wind', 'pressure'],
    timeStepHours: 12,
    timeFrameDays: 2,
    expectedCategories: [
      { name: 'UGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 2 }] },
      { name: 'VGRD', matches: [{ discipline: 0, paramCat: 2, paramNum: 3 }] },
      { name: 'MSLP', matches: [{ discipline: 0, paramCat: 3, paramNum: 1 }, { discipline: 0, paramCat: 3, paramNum: 0 }] },
    ],
  });
}

async function main() {
  const startMs = Date.now();
  console.log('Démarrage Audit Master AvelBraz (Full-Stack & Zero-OOM)...');
  console.log(`Cible serveur : ${BASE_URL}`);

  await runPillar1ArchitectureAudit();
  await runFullModelCatalogAndOptionsAudit();

  // Vérifier qu'aucun fichier temporaire .grb ne reste dans downloads/
  if (fs.existsSync(DOWNLOADS_DIR)) {
    const leftovers = fs.readdirSync(DOWNLOADS_DIR).filter((f) => f.endsWith('.grb') || f.endsWith('.grib2'));
    for (const f of leftovers) {
      try {
        fs.unlinkSync(path.join(DOWNLOADS_DIR, f));
      } catch {
        // ignore
      }
    }
  }

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log('\n==============================================================');
  console.log(`RÉSUMÉ AUDIT AVELBRAZ (${elapsedSec}s)`);
  console.log(`  Tests réussis : ${passedChecks}`);
  console.log(`  Tests échoués : ${failures.length}`);
  if (failures.length > 0) {
    console.log('\nDÉTAIL DES ÉCHECS :');
    for (const f of failures) {
      console.error(`  - [${f.pillar}] ${f.target}: ${f.reason}`);
    }
    process.exit(1);
  }
  console.log('  STATUT GLOBAL : 100% CONFORME (4 PILIERS VALIDÉS)');
  console.log('==============================================================\n');
}

main().catch((err) => {
  console.error('Erreur fatale audit:', err);
  process.exit(1);
});
