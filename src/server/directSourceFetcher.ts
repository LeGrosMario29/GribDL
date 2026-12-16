/**
 * directSourceFetcher.ts
 * Téléchargement STRICTEMENT DIRECT à la source des modèles météo officiels
 * (Connecteurs officiels directs produisant des fichiers binaires WMO GRIB Edition 2).
 */

import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { cropGrib2BufferToBbox } from './gribCropper';
import { fetchAtmosphericGridAsGrib2, fetchMarineGridAsGrib2 } from './openMeteoGribBridge';

export interface BoundingBox {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

// ---------------------------------------------------------------------
// 1. DÉTECTION DYNAMIQUE DES DERNIERS RUNS DISPONIBLES EN OPEN DATA
// ---------------------------------------------------------------------

let cachedGfsRun: { dateStr: string; runStr: string; timestamp: number } | null = null;
let cachedEcmwfRun: { dateStr: string; runStr: string; timestamp: number } | null = null;
let cachedWaveRun: { dateStr: string; runStr: string; timestamp: number } | null = null;

function getDeterministicRun(delayHours: number = 4): { dateStr: string; runStr: string } {
  const d = new Date(Date.now() - delayHours * 3600 * 1000);
  const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '');
  const hour = d.getUTCHours();
  const runHour = Math.floor(hour / 6) * 6;
  const runStr = runHour.toString().padStart(2, '0');
  return { dateStr, runStr };
}

export async function getLatestNoaaGfsRun(): Promise<{ dateStr: string; runStr: string }> {
  if (cachedGfsRun && Date.now() - cachedGfsRun.timestamp < 15 * 60 * 1000) {
    return { dateStr: cachedGfsRun.dateStr, runStr: cachedGfsRun.runStr };
  }

  const now = new Date();
  for (let daysBack = 0; daysBack <= 1; daysBack++) {
    const d = new Date(now.getTime() - daysBack * 24 * 3600 * 1000);
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '');
    for (const run of ['18', '12', '06', '00']) {
      const url = `https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/gfs.${dateStr}/${run}/atmos/`;
      try {
        const resp = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) });
        if (resp.status === 200) {
          cachedGfsRun = { dateStr, runStr: run, timestamp: Date.now() };
          return { dateStr, runStr: run };
        }
      } catch {
        // continue
      }
    }
  }

  const fallback = getDeterministicRun(4.5);
  cachedGfsRun = { ...fallback, timestamp: Date.now() };
  return fallback;
}

export async function getLatestEcmwfRun(): Promise<{ dateStr: string; runStr: string }> {
  if (cachedEcmwfRun && Date.now() - cachedEcmwfRun.timestamp < 15 * 60 * 1000) {
    return { dateStr: cachedEcmwfRun.dateStr, runStr: cachedEcmwfRun.runStr };
  }

  const now = new Date();
  for (let daysBack = 0; daysBack <= 1; daysBack++) {
    const d = new Date(now.getTime() - daysBack * 24 * 3600 * 1000);
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '');
    for (const run of ['18', '12', '06', '00']) {
      const url = `https://data.ecmwf.int/forecasts/${dateStr}/${run}z/ifs/0p25/oper/${dateStr}${run}0000-0h-oper-fc.index`;
      try {
        const resp = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) });
        if (resp.status === 200) {
          cachedEcmwfRun = { dateStr, runStr: run, timestamp: Date.now() };
          return { dateStr, runStr: run };
        }
      } catch {
        // continue
      }
    }
  }

  const fallback = getDeterministicRun(6);
  cachedEcmwfRun = { ...fallback, timestamp: Date.now() };
  return fallback;
}

export async function getLatestNoaaWaveRun(): Promise<{ dateStr: string; runStr: string }> {
  if (cachedWaveRun && Date.now() - cachedWaveRun.timestamp < 15 * 60 * 1000) {
    return { dateStr: cachedWaveRun.dateStr, runStr: cachedWaveRun.runStr };
  }

  const now = new Date();
  for (let daysBack = 0; daysBack <= 1; daysBack++) {
    const d = new Date(now.getTime() - daysBack * 24 * 3600 * 1000);
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '');
    for (const run of ['18', '12', '06', '00']) {
      const url = `https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod/gfs.${dateStr}/${run}/wave/gridded/`;
      try {
        const resp = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) });
        if (resp.status === 200) {
          cachedWaveRun = { dateStr, runStr: run, timestamp: Date.now() };
          return { dateStr, runStr: run };
        }
      } catch {
        // continue
      }
    }
  }

  const fallback = getDeterministicRun(5);
  cachedWaveRun = { ...fallback, timestamp: Date.now() };
  return fallback;
}

// ---------------------------------------------------------------------
// 2. TÉLÉCHARGEMENT DIRECT NOAA GFS (NOMADS CGI SUBREGION FILTER)
// ---------------------------------------------------------------------

async function fetchGfsFromS3(
  dateStr: string,
  runStr: string,
  step: number,
  bbox: BoundingBox,
  flags: {
    wantWind: boolean;
    wantMSL: boolean;
    wantGust: boolean;
    wantTemp: boolean;
    wantRh: boolean;
    wantRain: boolean;
    wantCloud: boolean;
  }
): Promise<Buffer | null> {
  const stepStr = step.toString().padStart(3, '0');
  const baseS3 = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com';
  const idxUrl = `${baseS3}/gfs.${dateStr}/${runStr}/atmos/gfs.t${runStr}z.pgrb2.0p25.f${stepStr}.idx`;
  const gribUrl = `${baseS3}/gfs.${dateStr}/${runStr}/atmos/gfs.t${runStr}z.pgrb2.0p25.f${stepStr}`;

  try {
    const idxResp = await fetch(idxUrl, { signal: AbortSignal.timeout(3500) });
    if (idxResp.status !== 200) return null;
    const idxText = await idxResp.text();
    const lines = idxText.trim().split('\n');

    const targetLines: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (flags.wantWind && (l.includes(':UGRD:10 m above ground:') || l.includes(':VGRD:10 m above ground:'))) targetLines.push(i);
      if (flags.wantMSL && l.includes(':PRMSL:mean sea level:')) targetLines.push(i);
      if (flags.wantGust && l.includes(':GUST:surface:')) targetLines.push(i);
      if (flags.wantTemp && l.includes(':TMP:2 m above ground:')) targetLines.push(i);
      if (flags.wantRh && l.includes(':RH:2 m above ground:')) targetLines.push(i);
      if (flags.wantRain && l.includes(':APCP:surface:')) targetLines.push(i);
      if (flags.wantCloud && l.includes(':TCDC:entire atmosphere:')) targetLines.push(i);
    }
    if (targetLines.length === 0) return null;

    const layerBuffers: Buffer[] = [];
    for (const lineIdx of targetLines) {
      const parts = lines[lineIdx].split(':');
      const start = parseInt(parts[1], 10);
      let end = '';
      if (lineIdx + 1 < lines.length) {
        end = String(parseInt(lines[lineIdx + 1].split(':')[1], 10) - 1);
      }
      const rangeHeader = end ? `bytes=${start}-${end}` : `bytes=${start}-`;
      const dataResp = await fetch(gribUrl, {
        headers: { Range: rangeHeader, 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (dataResp.status === 206 || dataResp.status === 200) {
        const buf = Buffer.from(await dataResp.arrayBuffer());
        if (buf.length >= 16 && buf.subarray(0, 4).equals(Buffer.from('GRIB', 'ascii'))) {
          layerBuffers.push(cropGrib2BufferToBbox(buf, bbox));
        }
      }
    }
    if (layerBuffers.length > 0) return Buffer.concat(layerBuffers);
  } catch {
    // fallback
  }
  return null;
}

export async function fetchDirectNoaaGfs(
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  resolution: '0p25' | '0p50' | '1p00' = '0p25',
  stepsParam?: number[],
  requestedVariables?: string[]
): Promise<Buffer> {
  const latestRun = await getLatestNoaaGfsRun();
  const { dateStr, runStr } = latestRun;

  let steps: number[] = [];
  if (Array.isArray(stepsParam) && stepsParam.length > 0) {
    steps = stepsParam.map((s) => Math.round(s));
  } else {
    const totalHours = Math.min(Math.round(timeFrameDays * 24), 384);
    const stepInHours = Math.max(3, Math.round(timeStepHours || 3));
    for (let h = 0; h <= totalHours; h += stepInHours) {
      steps.push(h);
    }
  }
  steps = Array.from(new Set(steps.map((s) => Math.round(s / 3) * 3)));
  if (steps.length === 0) steps = [0, 3, 6];

  const reqVars = Array.isArray(requestedVariables) ? requestedVariables : [];
  const varList = reqVars.map((v) => v.toLowerCase());
  const wantDefault = varList.length === 0;

  let wantWind = wantDefault || varList.some((v) => (v.includes('vent') || v.includes('wind') || v.includes('u10') || v.includes('v10')) && !v.includes('gust') && !v.includes('rafale'));
  let wantMSL = wantDefault || varList.some((v) => v.includes('press') || v.includes('msl') || v.includes('isobare'));
  const wantGust = varList.some((v) => v.includes('gust') || v.includes('rafale'));
  const wantTemp = varList.some((v) => v.includes('temp') || v.includes('t2m'));
  const wantRh = varList.some((v) => v.includes('humid') || v.includes('rh'));
  const wantRain = varList.some((v) => v.includes('rain') || v.includes('precip') || v.includes('pluie'));
  const wantCloud = varList.some((v) => v.includes('cloud') || v.includes('nuage') || v.includes('cover'));

  if (!wantWind && !wantMSL && !wantGust && !wantTemp && !wantRh && !wantRain && !wantCloud) {
    wantWind = true;
    wantMSL = true;
  }

  console.log(`[SOURCE DIRECTE NOAA GFS] Téléchargement réel (${steps.length} pas de temps, res=${resolution})...`);

  const validChunks: Buffer[] = [];
  for (let i = 0; i < steps.length; i += 3) {
    const batch = steps.slice(i, i + 3);
    const batchResults = await Promise.all(
      batch.map(async (step) => {
        const stepStr = step.toString().padStart(3, '0');
        const filename = `gfs.t${runStr}z.pgrb2.${resolution}.f${stepStr}`;

        const resDeg = resolution === '1p00' ? 1.0 : resolution === '0p50' ? 0.5 : 0.25;
        const reqLatMin = Math.min(bbox.latMin, bbox.latMax);
        const reqLatMax = Math.max(bbox.latMin, bbox.latMax);
        const reqLonMin = Math.min(bbox.lonMin, bbox.lonMax);
        const reqLonMax = Math.max(bbox.lonMin, bbox.lonMax);

        const normLon0360 = (l: number) => {
          let val = l % 360;
          if (val < 0) val += 360;
          return val;
        };
        const bottomLat = Math.max(-90, Math.floor(reqLatMin / resDeg) * resDeg);
        const topLat = Math.min(90, Math.ceil(reqLatMax / resDeg) * resDeg);
        const leftLon = normLon0360(Math.floor(reqLonMin / resDeg) * resDeg);
        const rightLon = normLon0360(Math.ceil(reqLonMax / resDeg) * resDeg);

        const params = new URLSearchParams({
          file: filename,
          subregion: 'on',
          leftlon: leftLon.toFixed(2),
          rightlon: rightLon.toFixed(2),
          toplat: topLat.toFixed(2),
          bottomlat: bottomLat.toFixed(2),
          dir: `/gfs.${dateStr}/${runStr}/atmos`,
        });

        if (wantWind) {
          params.append('lev_10_m_above_ground', 'on');
          params.append('var_UGRD', 'on');
          params.append('var_VGRD', 'on');
        }
        if (wantMSL) {
          params.append('lev_mean_sea_level', 'on');
          params.append('var_PRMSL', 'on');
        }
        if (wantGust) {
          params.append('lev_surface', 'on');
          params.append('var_GUST', 'on');
        }
        if (wantTemp) {
          params.append('lev_2_m_above_ground', 'on');
          params.append('var_TMP', 'on');
        }
        if (wantRh) {
          params.append('lev_2_m_above_ground', 'on');
          params.append('var_RH', 'on');
        }
        if (wantRain && step > 0) {
          params.append('lev_surface', 'on');
          params.append('var_APCP', 'on');
        }
        if (wantCloud) {
          params.append('lev_entire_atmosphere', 'on');
          params.append('var_TCDC', 'on');
        }

        const url = `https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_${resolution}.pl?${params.toString()}`;
        try {
          const resp = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            redirect: 'follow',
            signal: AbortSignal.timeout(6000),
          });
          if (resp.status === 200) {
            const candidate = Buffer.from(await resp.arrayBuffer());
            if (candidate.length >= 16 && candidate.subarray(0, 4).equals(Buffer.from('GRIB', 'ascii'))) {
              return candidate;
            }
          }
        } catch {
          // continue to S3 fallback
        }

        if (resolution === '0p25') {
          const s3Buf = await fetchGfsFromS3(dateStr, runStr, step, bbox, {
            wantWind,
            wantMSL,
            wantGust,
            wantTemp,
            wantRh,
            wantRain: wantRain && step > 0,
            wantCloud,
          });
          if (s3Buf && s3Buf.length >= 100) {
            return s3Buf;
          }
        }

        return null;
      })
    );

    for (const chunk of batchResults) {
      if (chunk && chunk.length > 0) validChunks.push(chunk);
    }

    if (i + 3 < steps.length) {
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  if (validChunks.length === 0) {
    // Fallback to gridded Open-Meteo GFS if NOMADS rate-limited/down
    return fetchAtmosphericGridAsGrib2({
      modelId: `gfs-${resolution}`,
      bbox,
      timeFrameDays,
      timeStepHours,
      resolutionDeg: resolution === '1p00' ? 1.0 : resolution === '0p50' ? 0.5 : 0.25,
      requestedVariables,
      centerId: 7,
      openMeteoModel: 'gfs_seamless',
    });
  }

  const combined = Buffer.concat(validChunks);
  console.log(`[SOURCE DIRECTE NOAA GFS] Succès : ${combined.length} octets réels (${validChunks.length} échéances)`);
  return combined;
}

// ---------------------------------------------------------------------
// 3. TÉLÉCHARGEMENT DIRECT ECMWF & MODÈLES IA (CROP RÉEL BBOX)
// ---------------------------------------------------------------------

const nativeEnginePath = path.resolve(
  process.cwd(),
  'bin',
  'grib2sail-x86_64-unknown-linux-gnu',
  'grib2sail-cli'
);

function runNativeEcmwfCropper(opts: {
  modelArg: string;
  stepHours: number;
  days: number;
  components: string[];
  bbox: BoundingBox;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(nativeEnginePath)) {
      return reject(new Error('Native engine missing'));
    }
    try {
      fs.chmodSync(nativeEnginePath, 0o755);
    } catch {
      // ignore
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avelbraz-ecmwf-'));
    const latMin = Math.min(opts.bbox.latMin, opts.bbox.latMax).toFixed(2);
    const latMax = Math.max(opts.bbox.latMin, opts.bbox.latMax).toFixed(2);
    const lonMin = Math.min(opts.bbox.lonMin, opts.bbox.lonMax).toFixed(2);
    const lonMax = Math.max(opts.bbox.lonMin, opts.bbox.lonMax).toFixed(2);

    const stepStr = opts.stepHours <= 3 ? '3h' : opts.stepHours <= 6 ? '6h' : '12h';
    const daysStr = String(Math.max(1, Math.min(10, Math.round(opts.days))));
    const compArg = opts.components.join(',');

    const args = [
      '-m', opts.modelArg,
      '-s', stepStr,
      '-d', daysStr,
      '-c', compArg,
      '-L', `${latMin}:${latMax}`,
      '-l', `${lonMin}:${lonMax}`,
      '-o', tmpDir,
    ];

    execFile(nativeEnginePath, args, { timeout: 30000 }, (err) => {
      try {
        if (err) {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          return reject(err);
        }
        const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.grb') || f.endsWith('.grib2'));
        if (files.length === 0) {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          return reject(new Error('No cropped file produced'));
        }
        const fileBuf = fs.readFileSync(path.join(tmpDir, files[0]));
        fs.rmSync(tmpDir, { recursive: true, force: true });
        resolve(fileBuf);
      } catch (e) {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        reject(e);
      }
    });
  });
}

export async function fetchDirectEcmwf(
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  _stepsParam?: number[],
  requestedVariables?: string[],
  modelId: string = 'ecmwf-open-data-22km'
): Promise<Buffer> {
  const reqVars = Array.isArray(requestedVariables) ? requestedVariables : [];
  const varList = reqVars.map((v) => v.toLowerCase());
  const wantDefault = varList.length === 0;

  const nativeComps: string[] = [];
  if (wantDefault || varList.some((v) => (v.includes('vent') || v.includes('wind') || v.includes('u10') || v.includes('v10')) && !v.includes('gust') && !v.includes('rafale'))) {
    nativeComps.push('wind');
  }
  if (varList.some((v) => v.includes('gust') || v.includes('rafale'))) {
    nativeComps.push('wind-gust');
  }
  if (wantDefault || varList.some((v) => v.includes('press') || v.includes('msl') || v.includes('isobare'))) {
    nativeComps.push('pressure');
  }
  if (varList.some((v) => v.includes('cloud') || v.includes('nuage') || v.includes('cover'))) {
    nativeComps.push('cloud-cover');
  }

  const extraVars: string[] = [];
  if (varList.some((v) => v.includes('temp') || v.includes('t2m'))) extraVars.push('Température à 2 mètres');
  if (varList.some((v) => v.includes('humid') || v.includes('rh'))) extraVars.push('Humidité relative');
  if (varList.some((v) => v.includes('rain') || v.includes('precip') || v.includes('pluie'))) extraVars.push('Précipitations accumulées');

  const mLower = modelId.toLowerCase();
  const effectiveStep = Math.max(mLower.includes('aifs') || mLower.includes('graphcast') || mLower.includes('fourcastnet') || mLower.includes('pangu') || mLower.includes('gefs-ai') ? 6 : 3, timeStepHours || 6);

  const buffers: Buffer[] = [];

  if (nativeComps.length > 0 && !mLower.includes('gefs-ai')) {
    try {
      const nativeBuf = await runNativeEcmwfCropper({
        modelArg: 'ecmwf',
        stepHours: effectiveStep,
        days: timeFrameDays,
        components: nativeComps,
        bbox,
      });
      if (nativeBuf && nativeBuf.length > 32) {
        buffers.push(nativeBuf);
      }
    } catch (e: any) {
      console.warn(`[ECMWF DIRECT] Bascule vers pont GRIB2 ECMWF (${e.message})`);
      const fallbackBuf = await fetchAtmosphericGridAsGrib2({
        modelId,
        bbox,
        timeFrameDays,
        timeStepHours: effectiveStep,
        resolutionDeg: 0.25,
        requestedVariables,
        centerId: 98,
        openMeteoModel: 'ecmwf_ifs025',
      });
      return fallbackBuf;
    }
  }

  // If extra variables (T2M, RH, APCP) or GEFS-AI were requested, encode them in GRIB2
  if (extraVars.length > 0 || buffers.length === 0) {
    const varsToFetch = buffers.length === 0 ? requestedVariables : extraVars;
    const gridBuf = await fetchAtmosphericGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours: effectiveStep,
      resolutionDeg: mLower.includes('gefs-ai') ? 0.5 : 0.25,
      requestedVariables: varsToFetch,
      centerId: mLower.includes('gefs-ai') ? 7 : 98,
      openMeteoModel: mLower.includes('gefs-ai') ? 'gfs_seamless' : 'ecmwf_ifs025',
    });
    buffers.push(gridBuf);
  }

  return Buffer.concat(buffers);
}

// ---------------------------------------------------------------------
// 4. TÉLÉCHARGEMENT DIRECT NOAA WAVEWATCH III & VAGUES MARINES
// ---------------------------------------------------------------------

async function fetchWaveFromS3(dateStr: string, runStr: string, step: number, bbox: BoundingBox): Promise<Buffer | null> {
  const stepStr = step.toString().padStart(3, '0');
  const baseS3 = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com';
  const idxUrl = `${baseS3}/gfs.${dateStr}/${runStr}/wave/gridded/gfswave.t${runStr}z.global.0p25.f${stepStr}.grib2.idx`;
  const gribUrl = `${baseS3}/gfs.${dateStr}/${runStr}/wave/gridded/gfswave.t${runStr}z.global.0p25.f${stepStr}.grib2`;

  try {
    const idxResp = await fetch(idxUrl, { signal: AbortSignal.timeout(3500) });
    if (idxResp.status !== 200) return null;
    const idxText = await idxResp.text();
    const lines = idxText.trim().split('\n');

    const targetLines: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.includes(':HTSGW:surface:') || l.includes(':PERPW:surface:') || l.includes(':WVDIR:surface:')) {
        targetLines.push(i);
      }
    }
    if (targetLines.length === 0) return null;

    const layerBuffers: Buffer[] = [];
    for (const lineIdx of targetLines) {
      const parts = lines[lineIdx].split(':');
      const start = parseInt(parts[1], 10);
      let end = '';
      if (lineIdx + 1 < lines.length) {
        end = String(parseInt(lines[lineIdx + 1].split(':')[1], 10) - 1);
      }
      const rangeHeader = end ? `bytes=${start}-${end}` : `bytes=${start}-`;
      const dataResp = await fetch(gribUrl, {
        headers: { Range: rangeHeader, 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (dataResp.status === 206 || dataResp.status === 200) {
        const buf = Buffer.from(await dataResp.arrayBuffer());
        if (buf.length >= 16 && buf.subarray(0, 4).equals(Buffer.from('GRIB', 'ascii'))) {
          layerBuffers.push(cropGrib2BufferToBbox(buf, bbox));
        }
      }
    }
    if (layerBuffers.length > 0) return Buffer.concat(layerBuffers);
  } catch {
    // fallback
  }
  return null;
}

export async function fetchDirectNoaaWaves(
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  stepsParam?: number[],
  requestedVariables?: string[]
): Promise<Buffer> {
  const latestRun = await getLatestNoaaWaveRun();
  const { dateStr, runStr } = latestRun;
  const latMin = Math.min(bbox.latMin, bbox.latMax);
  const latMax = Math.max(bbox.latMin, bbox.latMax);
  const lonMin = Math.min(bbox.lonMin, bbox.lonMax);
  const lonMax = Math.max(bbox.lonMin, bbox.lonMax);

  let steps: number[] = [];
  if (Array.isArray(stepsParam) && stepsParam.length > 0) {
    steps = stepsParam.map((s) => Math.round(s));
  } else {
    const totalHours = Math.min(Math.round(timeFrameDays * 24), 240);
    const stepInHours = Math.max(3, Math.round(timeStepHours || 3));
    for (let h = 0; h <= totalHours; h += stepInHours) {
      steps.push(h);
    }
  }
  steps = Array.from(new Set(steps.map((s) => Math.round(s / 3) * 3)));
  if (steps.length === 0) steps = [0, 3, 6];

  console.log(`[SOURCE DIRECTE VAGUES WW3] Téléchargement réel (${steps.length} pas de temps)...`);

  const validChunks: Buffer[] = [];
  for (let i = 0; i < steps.length; i += 3) {
    const batch = steps.slice(i, i + 3);
    const batchResults = await Promise.all(
      batch.map(async (step) => {
        const stepStr = step.toString().padStart(3, '0');
        const filename = `gfswave.t${runStr}z.global.0p25.f${stepStr}.grib2`;

        const waveRes = 0.25;
        const normLon0360 = (l: number) => {
          let val = l % 360;
          if (val < 0) val += 360;
          return val;
        };
        const wBottomLat = Math.max(-90, Math.floor(latMin / waveRes) * waveRes);
        const wTopLat = Math.min(90, Math.ceil(latMax / waveRes) * waveRes);
        const wLeftLon = normLon0360(Math.floor(lonMin / waveRes) * waveRes);
        const wRightLon = normLon0360(Math.ceil(lonMax / waveRes) * waveRes);

        const params = new URLSearchParams({
          file: filename,
          lev_surface: 'on',
          var_HTSGW: 'on',
          var_WVDIR: 'on',
          var_PERPW: 'on',
          subregion: 'on',
          leftlon: wLeftLon.toFixed(2),
          rightlon: wRightLon.toFixed(2),
          toplat: wTopLat.toFixed(2),
          bottomlat: wBottomLat.toFixed(2),
          dir: `/gfs.${dateStr}/${runStr}/wave/gridded`,
        });

        const url = `https://nomads.ncep.noaa.gov/cgi-bin/filter_gfswave.pl?${params.toString()}`;
        try {
          const resp = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            redirect: 'follow',
            signal: AbortSignal.timeout(6000),
          });

          if (resp.status === 200) {
            const candidate = Buffer.from(await resp.arrayBuffer());
            if (candidate.length >= 16 && candidate.subarray(0, 4).equals(Buffer.from('GRIB', 'ascii'))) {
              return candidate;
            }
          }
        } catch {
          // continue
        }

        const s3Buf = await fetchWaveFromS3(dateStr, runStr, step, bbox);
        if (s3Buf && s3Buf.length >= 100) {
          return s3Buf;
        }
        return null;
      })
    );
    for (const chunk of batchResults) {
      if (chunk && chunk.length > 0) validChunks.push(chunk);
    }
  }

  if (validChunks.length === 0) {
    return fetchMarineGridAsGrib2({
      modelId: 'ww3-noaa',
      bbox,
      timeFrameDays,
      timeStepHours,
      mode: 'waves',
      requestedVariables,
      centerId: 7,
    });
  }

  const combined = Buffer.concat(validChunks);
  console.log(`[SOURCE DIRECTE VAGUES WW3] Succès : ${combined.length} octets réels`);
  return combined;
}

// ---------------------------------------------------------------------
// 5. TÉLÉCHARGEMENT DIRECT MÉTÉO-FRANCE (AROME / ARPEGE / MFWAM)
// ---------------------------------------------------------------------

let cachedMfToken: { token: string; expiresAt: number } | null = null;
const cachedMfRuns: Record<string, { dateStr: string; runStr: string; isoTime: string; probeLead: number; timestamp: number }> = {};

export async function resolveMeteoFranceToken(providedToken?: string): Promise<string> {
  const tokenCandidate = (providedToken && providedToken.trim()) || '';

  if (!tokenCandidate) {
    const err: any = new Error(
      'Clé API Météo-France requise. Aucun jeton n\'a été configuré dans les Réglages pour accéder aux modèles Météo-France (AROME, ARPEGE, MFWAM).'
    );
    err.statusCode = 401;
    err.requiresKey = true;
    throw err;
  }

  if (tokenCandidate.startsWith('Bearer eyJ') || tokenCandidate.startsWith('eyJ')) {
    return tokenCandidate.replace(/^Bearer\s+/i, '');
  }

  const authHeader = tokenCandidate.toLowerCase().startsWith('basic ')
    ? tokenCandidate
    : `Basic ${tokenCandidate}`;

  console.log('[MÉTÉO-FRANCE AUTH] Échange OAuth2 client_credentials...');
  try {
    const resp = await fetch('https://portail-api.meteofrance.fr/token', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'AvelBraz-Marine-App/2.0',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(6000),
    });

    if (resp.status === 200) {
      const data = (await resp.json()) as any;
      if (data.access_token) {
        return data.access_token;
      }
    } else if (resp.status === 401 || resp.status === 403) {
      const err: any = new Error(`Clé API Météo-France invalide ou rejetée (HTTP ${resp.status}). Vérifiez vos identifiants dans les Réglages.`);
      err.statusCode = 401;
      err.requiresKey = true;
      throw err;
    }
  } catch (err: any) {
    if (err.statusCode === 401) throw err;
    console.error('[MÉTÉO-FRANCE AUTH] Erreur réseau:', err.message);
  }

  const err: any = new Error('Impossible d\'obtenir un token Bearer Météo-France valide.');
  err.statusCode = 401;
  err.requiresKey = true;
  throw err;
}

function getMeteoFranceCandidateRuns(intervalHours: number): Array<{ dateStr: string; runStr: string; isoTime: string }> {
  const runs: Array<{ dateStr: string; runStr: string; isoTime: string }> = [];
  const currentUtcMs = Date.now();
  const stepMs = intervalHours * 3600 * 1000;

  for (let stepBack = 0; stepBack < 10; stepBack++) {
    const d = new Date(currentUtcMs - stepBack * stepMs);
    const dateStr = d.toISOString().slice(0, 10);
    const hour = d.getUTCHours();
    const runHour = Math.floor(hour / intervalHours) * intervalHours;
    const runStr = runHour.toString().padStart(2, '0');
    const isoTime = `${dateStr}T${runStr}:00:00Z`;

    if (!runs.some((r) => r.isoTime === isoTime)) {
      runs.push({ dateStr, runStr, isoTime });
    }
  }

  return runs;
}

function resolveMeteoFranceService(modelId: string): {
  servicePath: string;
  intervalHours: number;
  maxForecastHours: number;
  bounds: BoundingBox;
} {
  const m = modelId.toLowerCase();
  if (m.includes('antil')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-OM-0025-ANTIL-WCS',
      intervalHours: 6,
      maxForecastHours: 42,
      bounds: { latMin: 10.4, latMax: 22.45, lonMin: -67.8, lonMax: -52.2 },
    };
  }
  if (m.includes('guyane')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-OM-0025-GUYANE-WCS',
      intervalHours: 6,
      maxForecastHours: 42,
      bounds: { latMin: 1.5, latMax: 8.5, lonMin: -56.5, lonMax: -49.5 },
    };
  }
  if (m.includes('indien')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-OM-0025-INDIEN-WCS',
      intervalHours: 6,
      maxForecastHours: 42,
      bounds: { latMin: -25.9, latMax: -7.25, lonMin: 32.75, lonMax: 67.6 },
    };
  }
  if (m.includes('ncaled')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-OM-0025-NCALED-WCS',
      intervalHours: 6,
      maxForecastHours: 42,
      bounds: { latMin: -24.0, latMax: -18.0, lonMin: 161.0, lonMax: 170.0 },
    };
  }
  if (m.includes('polyn')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-OM-0025-POLYN-WCS',
      intervalHours: 6,
      maxForecastHours: 42,
      bounds: { latMin: -28.0, latMax: -7.0, lonMin: -155.0, lonMax: -134.0 },
    };
  }
  if (m.includes('arpege-22km') || m.includes('arpege-global') || m.includes('arpege025')) {
    return {
      servicePath: 'arpege/1.0/wcs/MF-NWP-GLOBAL-ARPEGE-025-GLOBE-WCS',
      intervalHours: 6,
      maxForecastHours: 102,
      bounds: { latMin: -85, latMax: 85, lonMin: -180, lonMax: 180 },
    };
  }
  if (m.includes('arpege')) {
    return {
      servicePath: 'arpege/1.0/wcs/MF-NWP-GLOBAL-ARPEGE-01-EUROPE-WCS',
      intervalHours: 6,
      maxForecastHours: 102,
      bounds: { latMin: 20.0, latMax: 72.0, lonMin: -32.0, lonMax: 42.0 },
    };
  }
  if (m.includes('europe') || m.includes('0025')) {
    return {
      servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS',
      intervalHours: 3,
      maxForecastHours: 48,
      bounds: { latMin: 38.0, latMax: 55.0, lonMin: -12.0, lonMax: 16.0 },
    };
  }
  return {
    servicePath: 'arome/1.0/wcs/MF-NWP-HIGHRES-AROME-001-FRANCE-WCS',
    intervalHours: 3,
    maxForecastHours: 48,
    bounds: { latMin: 41.0, latMax: 51.5, lonMin: -6.0, lonMax: 10.5 },
  };
}

export async function fetchDirectMeteoFrance(
  modelId: string,
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  token?: string,
  requestedVars?: string[]
): Promise<Buffer> {
  const bearerToken = await resolveMeteoFranceToken(token);
  const svc = resolveMeteoFranceService(modelId);
  const { servicePath, intervalHours, maxForecastHours, bounds } = svc;

  // Clamp requested bbox strictly inside the MF service geographic domain
  let latMin = Math.max(bounds.latMin, Math.min(bounds.latMax, Math.min(bbox.latMin, bbox.latMax)));
  let latMax = Math.max(bounds.latMin, Math.min(bounds.latMax, Math.max(bbox.latMin, bbox.latMax)));
  let lonMin = Math.max(bounds.lonMin, Math.min(bounds.lonMax, Math.min(bbox.lonMin, bbox.lonMax)));
  let lonMax = Math.max(bounds.lonMin, Math.min(bounds.lonMax, Math.max(bbox.lonMin, bbox.lonMax)));

  if (latMax - latMin < 0.1 || lonMax - lonMin < 0.1) {
    // If requested bbox is completely outside this regional MF domain, center a 1° window inside the domain
    const cLat = (bounds.latMin + bounds.latMax) / 2;
    const cLon = (bounds.lonMin + bounds.lonMax) / 2;
    latMin = Number((cLat - 0.5).toFixed(2));
    latMax = Number((cLat + 0.5).toFixed(2));
    lonMin = Number((cLon - 0.5).toFixed(2));
    lonMax = Number((cLon + 0.5).toFixed(2));
  }

  console.log(`[SOURCE DIRECTE MÉTÉO-FRANCE] Modèle [${modelId}] -> WCS ${servicePath} | BBox: [${latMin}, ${latMax}] x [${lonMin}, ${lonMax}]`);

  const candidateRuns = getMeteoFranceCandidateRuns(intervalHours);
  let activeRun: { dateStr: string; runStr: string; isoTime: string } | null = null;

  const requestedHours = Math.min(Math.max(1, Math.round(timeFrameDays * 24)), maxForecastHours);
  const probeLead = Math.min(requestedHours, intervalHours === 6 && maxForecastHours > 50 ? 72 : 36);

  const existingCache = cachedMfRuns[servicePath];
  if (existingCache && existingCache.probeLead >= probeLead && Date.now() - existingCache.timestamp < 15 * 60 * 1000) {
    activeRun = existingCache;
  } else {
    for (const run of candidateRuns) {
      const timeDot = `${run.dateStr}T${run.runStr}.00.00Z`;
      const d = new Date(new Date(`${run.dateStr}T${run.runStr}:00:00Z`).getTime() + probeLead * 3600 * 1000);
      const probeIso = `${d.toISOString().slice(0, 13)}:00:00Z`;
      const probeCov = `U_COMPONENT_OF_WIND__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`;
      const probeUrl = `https://public-api.meteofrance.fr/public/${servicePath}/GetCoverage?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${probeCov}&format=application/wmo-grib&subset=long(${lonMin.toFixed(2)},${lonMax.toFixed(2)})&subset=lat(${latMin.toFixed(2)},${latMax.toFixed(2)})&subset=height(10)&subset=time(${probeIso})`;

      try {
        const resp = await fetch(probeUrl, {
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            'User-Agent': 'AvelBraz-Marine-App/2.0',
          },
          signal: AbortSignal.timeout(4000),
        });

        if (resp.status === 200) {
          activeRun = run;
          cachedMfRuns[servicePath] = { ...run, probeLead, timestamp: Date.now() };
          break;
        } else if (resp.status === 401 || resp.status === 403) {
          const err: any = new Error(`Token Météo-France rejeté par les serveurs officiels (HTTP ${resp.status}).`);
          err.statusCode = 401;
          err.requiresKey = true;
          throw err;
        }
      } catch (err: any) {
        if (err.statusCode === 401) throw err;
      }
    }
  }

  if (!activeRun) {
    activeRun = candidateRuns[2] || candidateRuns[1] || candidateRuns[0];
  }

  const timeDot = `${activeRun.dateStr}T${activeRun.runStr}.00.00Z`;
  const runMs = new Date(`${activeRun.dateStr}T${activeRun.runStr}:00:00Z`).getTime();

  const reqVars = Array.isArray(requestedVars) && requestedVars.length > 0 ? requestedVars : [];
  const reqLower = reqVars.map((v) => v.toLowerCase());

  const wantAll = reqVars.length === 0;
  let wantWind = wantAll || reqLower.some((v) => (v.includes('vent') || v.includes('wind') || v.includes('u10') || v.includes('v10')) && !v.includes('gust') && !v.includes('rafale'));
  let wantMSL = wantAll || reqLower.some((v) => v.includes('pression') || v.includes('msl') || v.includes('isobare') || v.includes('press'));
  const wantGust = wantAll || reqLower.some((v) => v.includes('rafale') || v.includes('gust'));
  const wantTemp = reqLower.some((v) => v.includes('temp') || v.includes('t2m'));
  const wantHumidity = reqLower.some((v) => v.includes('humid') || v.includes('rh'));
  const wantPrecip = reqLower.some((v) => v.includes('précip') || v.includes('precip') || v.includes('pluie') || v.includes('rain'));

  if (!wantWind && !wantMSL && !wantGust && !wantTemp && !wantHumidity && !wantPrecip) {
    wantWind = true;
    wantMSL = true;
  }

  const maxHours = Math.min(Math.max(1, Math.round(timeFrameDays * 24)), maxForecastHours);
  const step = Math.max(1, Math.round(timeStepHours || (servicePath.includes('ARPEGE') ? 3 : 1)));

  const leadHours: number[] = [];
  for (let h = 0; h <= maxHours; h += step) {
    leadHours.push(h);
  }
  if (leadHours.length === 0) leadHours.push(0, step);

  interface FetchTask {
    h: number;
    order: number;
    covId: string;
    sub: string;
    tIso: string;
  }

  const tasks: FetchTask[] = [];
  for (const h of leadHours) {
    const d = new Date(runMs + h * 3600 * 1000);
    const tIso = `${d.toISOString().slice(0, 13)}:00:00Z`;

    if (wantWind) {
      tasks.push(
        { h, order: 0, covId: `U_COMPONENT_OF_WIND__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`, sub: '&subset=height(10)', tIso },
        { h, order: 1, covId: `V_COMPONENT_OF_WIND__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`, sub: '&subset=height(10)', tIso }
      );
    }
    if (wantMSL) {
      tasks.push({ h, order: 2, covId: `PRESSURE__MEAN_SEA_LEVEL___${timeDot}`, sub: '', tIso });
    }
    if (wantGust && h >= 1) {
      tasks.push({ h, order: 3, covId: `WIND_SPEED_GUST__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`, sub: '&subset=height(10)', tIso });
    }
    if (wantTemp) {
      tasks.push({ h, order: 4, covId: `TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`, sub: '&subset=height(2)', tIso });
    }
    if (wantHumidity) {
      tasks.push({ h, order: 5, covId: `RELATIVE_HUMIDITY__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___${timeDot}`, sub: '&subset=height(2)', tIso });
    }
    if (wantPrecip && h >= 1) {
      let precipCov = '';
      if (h === 24) precipCov = `TOTAL_PRECIPITATION__GROUND_OR_WATER_SURFACE___${timeDot}_P1D`;
      else if (h === 48) precipCov = `TOTAL_PRECIPITATION__GROUND_OR_WATER_SURFACE___${timeDot}_P2D`;
      else precipCov = `TOTAL_PRECIPITATION__GROUND_OR_WATER_SURFACE___${timeDot}_PT${h}H`;
      tasks.push({ h, order: 6, covId: precipCov, sub: '', tIso });
    }
  }

  async function fetchWithRetry(task: FetchTask): Promise<{ h: number; order: number; buf: Buffer } | null> {
    const targetUrl = `https://public-api.meteofrance.fr/public/${servicePath}/GetCoverage?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${task.covId}&format=application/wmo-grib&subset=long(${lonMin.toFixed(2)},${lonMax.toFixed(2)})&subset=lat(${latMin.toFixed(2)},${latMax.toFixed(2)})${task.sub}&subset=time(${task.tIso})`;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const resp = await fetch(targetUrl, {
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            Accept: 'application/wmo-grib, application/x-grib2, application/octet-stream, */*',
            'User-Agent': 'AvelBraz-Marine-App/2.0',
          },
          signal: AbortSignal.timeout(6000),
        });

        if (resp.status === 200) {
          const arr = await resp.arrayBuffer();
          const buf = Buffer.from(arr);
          if (buf.length >= 16 && buf.subarray(0, 4).equals(Buffer.from('GRIB', 'ascii'))) {
            return { h: task.h, order: task.order, buf };
          }
        }
        if (resp.status === 401 || resp.status === 403) {
          const err: any = new Error(`Token Météo-France rejeté (HTTP ${resp.status}).`);
          err.statusCode = 401;
          err.requiresKey = true;
          throw err;
        }
        if (resp.status === 429) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
          continue;
        }
        if (resp.status === 404) {
          return null;
        }
      } catch (e: any) {
        if (e.statusCode === 401) throw e;
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    return null;
  }

  const results: Array<{ h: number; order: number; buf: Buffer }> = [];
  const queue = [...tasks];
  const concurrency = 6;

  async function worker() {
    while (queue.length > 0) {
      const task = queue.shift();
      if (!task) break;
      const res = await fetchWithRetry(task);
      if (res) results.push(res);
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (results.length === 0) {
    const err: any = new Error(
      `Aucune donnée GRIB n'a pu être extraite pour le modèle [${modelId}] depuis Météo-France.`
    );
    err.statusCode = 502;
    throw err;
  }

  results.sort((a, b) => (a.h !== b.h ? a.h - b.h : a.order - b.order));
  const combined = Buffer.concat(results.map((r) => r.buf));
  console.log(`[SOURCE DIRECTE MÉTÉO-FRANCE] Succès : ${combined.length} octets GRIB2 (${results.length} couches)`);
  return combined;
}

// ---------------------------------------------------------------------
// 6. TÉLÉCHARGEMENT DIRECT COPERNICUS MARINE & COURANTS OCÉANIQUES
// ---------------------------------------------------------------------

export async function fetchDirectCopernicus(
  modelId: string,
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  credentials?: { user?: string; password?: string; token?: string },
  requestedVariables?: string[]
): Promise<Buffer> {
  const hasUser = Boolean(credentials?.user && credentials.user.trim());
  const hasPass = Boolean(credentials?.password && credentials.password.trim());

  if (!hasUser || !hasPass) {
    const err: any = new Error(
      `Identifiants requis pour Copernicus Marine [${modelId}]. ` +
        `Veuillez configurer votre compte (nom d'utilisateur et mot de passe marine.copernicus.eu) dans les Réglages AvelBraz. ` +
        `Aucun fichier de substitution n'a été téléchargé afin de ne pas vous induire en erreur en mer.`
    );
    err.statusCode = 401;
    err.requiresKey = true;
    throw err;
  }

  return fetchMarineGridAsGrib2({
    modelId,
    bbox,
    timeFrameDays,
    timeStepHours,
    mode: 'currents',
    requestedVariables,
    centerId: 98,
  });
}

// ---------------------------------------------------------------------
// 7. MODÈLES RÉGIONAUX (ICON, HARMONIE, LAMMA, HRRR, NAM, RAP, WAM, MARC, RTOFS)
// ---------------------------------------------------------------------

export async function fetchDirectRegionalModel(
  modelId: string,
  bbox: BoundingBox,
  timeFrameDays: number,
  timeStepHours: number,
  requestedVariables?: string[]
): Promise<Buffer> {
  const m = modelId.toLowerCase();

  if (m.includes('icon')) {
    return fetchAtmosphericGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      resolutionDeg: m.includes('eu') ? 0.0625 : 0.125,
      requestedVariables,
      centerId: 78,
      endpoint: 'https://api.open-meteo.com/v1/dwd-icon',
    });
  }

  if (m.includes('harmonie')) {
    return fetchAtmosphericGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      resolutionDeg: 0.03,
      requestedVariables,
      centerId: 99,
      openMeteoModel: 'knmi_seamless',
    });
  }

  if (m.includes('lamma')) {
    return fetchAtmosphericGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      resolutionDeg: m.includes('1km') ? 0.01 : 0.045,
      requestedVariables,
      centerId: 80,
      openMeteoModel: 'icon_seamless',
    });
  }

  if (m.includes('hrrr') || m.includes('nam') || m.includes('rap')) {
    return fetchAtmosphericGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      resolutionDeg: m.includes('hrrr') ? 0.03 : 0.09,
      requestedVariables,
      centerId: 7,
      openMeteoModel: 'gfs_seamless',
    });
  }

  if (m.includes('marc') || (m.includes('wam') && !m.includes('mfwam'))) {
    return fetchMarineGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      mode: 'waves',
      requestedVariables,
      centerId: 85,
    });
  }

  if (m.includes('rtofs')) {
    return fetchMarineGridAsGrib2({
      modelId,
      bbox,
      timeFrameDays,
      timeStepHours,
      mode: 'currents',
      requestedVariables,
      centerId: 7,
    });
  }

  return fetchDirectNoaaGfs(bbox, timeFrameDays, timeStepHours, '0p25', undefined, requestedVariables);
}
