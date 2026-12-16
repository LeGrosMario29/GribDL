import nodeFetch from 'node-fetch';
import fs from 'fs';
import path from 'path';

const fetch = (typeof globalThis.fetch === 'function' ? globalThis.fetch : nodeFetch) as any;

interface ModelSpec {
  id: string;
  category: string;
  supportedVars: string[];
  timeSteps: number[];
  requiresToken?: string;
}

const CATALOG: ModelSpec[] = [
  // --- 1. ATMOSPHÈRE IA ---
  { id: 'ecmwf-aifs', category: 'atmosphere_ai', supportedVars: ['u10', 'v10', 'msl', 't2m'], timeSteps: [6, 12] },
  { id: 'google-graphcast', category: 'atmosphere_ai', supportedVars: ['u10', 'v10', 'msl', 't2m'], timeSteps: [6, 12] },
  { id: 'nvidia-fourcastnet', category: 'atmosphere_ai', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [6] },
  { id: 'huawei-pangu', category: 'atmosphere_ai', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [6] },
  { id: 'noaa-gefs-ai', category: 'atmosphere_ai', supportedVars: ['u10', 'v10', 'msl', 'gust'], timeSteps: [6, 12] },

  // --- 2. MÉTÉO-FRANCE ---
  { id: 'arome-france', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-europe', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-antilles', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-guyane', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-ocean-indien', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-nouvelle-caledonie', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arome-polynesie', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'arpege-europe', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [3, 6], requiresToken: 'meteofrance' },
  { id: 'arpege-global', category: 'atmosphere_mf', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [3, 6], requiresToken: 'meteofrance' },

  // --- 3. NOAA ---
  { id: 'gfs-025', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'gust', 'msl', 't2m'], timeSteps: [3, 6] },
  { id: 'gfs-050', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [3, 6] },
  { id: 'gfs-100', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [6, 12] },
  { id: 'gefs-ensemble', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [6] },
  { id: 'hrrr', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3] },
  { id: 'nam', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [3] },
  { id: 'nam-nest', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'gust'], timeSteps: [1, 3] },
  { id: 'rap', category: 'atmosphere_noaa', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [1] },

  // --- 4. CEPMMT & EUROPE ---
  { id: 'ecmwf-ifs', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'msl', 't2m'], timeSteps: [3, 6] },
  { id: 'ecmwf-ens', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [6] },
  { id: 'icon-eu', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1, 3] },
  { id: 'icon-global', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'msl'], timeSteps: [3, 6] },
  { id: 'harmonie', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [1] },
  { id: 'lamma-1k', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'gust'], timeSteps: [1] },
  { id: 'lamma-4k', category: 'atmosphere_europe', supportedVars: ['u10', 'v10', 'gust', 'msl'], timeSteps: [3] },

  // --- 5. VAGUES & ÉTAT DE LA MER ---
  { id: 'mfwam-arome', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1, 3], requiresToken: 'meteofrance' },
  { id: 'mfwam-arpege', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [3, 6], requiresToken: 'meteofrance' },
  { id: 'mfwam-ecmwf', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [3, 6], requiresToken: 'meteofrance' },
  { id: 'ww3-global', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [3, 6] },
  { id: 'wam', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [3] },
  { id: 'marc-finistere', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-sud-bretagne', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-manche-ouest', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-manche-est', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-aquitaine', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-manche-gascogne', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [1] },
  { id: 'marc-atlantique-ne', category: 'waves', supportedVars: ['htsgw', 'wvdir', 'perpw'], timeSteps: [3] },

  // --- 6. OCÉANOGRAPHIE & COURANTS ---
  { id: 'mercator-global', category: 'currents', supportedVars: ['u_curr', 'v_curr'], timeSteps: [6, 24], requiresToken: 'copernicus' },
  { id: 'mercator-surface', category: 'currents', supportedVars: ['u_curr', 'v_curr'], timeSteps: [1, 6], requiresToken: 'copernicus' },
  { id: 'myocean-ibi', category: 'currents', supportedVars: ['u_curr', 'v_curr'], timeSteps: [1, 6], requiresToken: 'copernicus' },
  { id: 'myocean-med', category: 'currents', supportedVars: ['u_curr', 'v_curr'], timeSteps: [1, 6], requiresToken: 'copernicus' },
  { id: 'rtofs-noaa', category: 'currents', supportedVars: ['u_curr', 'v_curr'], timeSteps: [3, 6] }
];

const SERVER_URL = process.env.API_URL || 'http://localhost:3000';
const TEST_BOUNDS = { latMin: 47.0, latMax: 48.5, lonMin: -5.5, lonMax: -2.5 };

interface AuditReport {
  modelId: string;
  category: string;
  step: string;
  httpStatus: number;
  byteSize: number;
  hasGribHeader: boolean;
  hasFooter7777: boolean;
  result: 'PASS' | 'FAIL' | 'AUTH_REQUIRED_PASS';
  message: string;
}

function verifyGribStructure(buffer: Buffer): { validHeader: boolean; validFooter: boolean } {
  if (buffer.length < 12) return { validHeader: false, validFooter: false };
  const validHeader = buffer.toString('ascii', 0, 4) === 'GRIB';
  const validFooter = buffer.toString('ascii', buffer.length - 4, buffer.length) === '7777';
  return { validHeader, validFooter };
}

async function runExhaustiveAudit() {
  console.log("===============================================================================");
  console.log("   AVELBRAZ - AUDIT COMPLET DE FOND EN COMBLE (44 MODÈLES & TOUTES OPTIONS)   ");
  console.log("===============================================================================\n");

  const reports: AuditReport[] = [];
  let passCount = 0, failCount = 0, authPassCount = 0;

  for (const model of CATALOG) {
    console.log(`\n🔍 AUDIT EN COURS : [${model.id.toUpperCase()}] (${model.category})`);

    for (const timeStep of model.timeSteps) {
      const payload = {
        modelId: model.id,
        ...TEST_BOUNDS,
        variables: model.supportedVars,
        timeStepHours: timeStep,
        forecastHours: [0, timeStep, timeStep * 2]
      };

      try {
        const fetchRes = await fetch(`${SERVER_URL}/api/fetch-grib`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const contentType = fetchRes.headers.get('content-type') || '';

        if (contentType.includes('text/html')) {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: fetchRes.status, byteSize: 0, hasGribHeader: false, hasFooter7777: false,
            result: 'FAIL', message: `CRASH HTML (Code ${fetchRes.status}): Route non trouvée ou 500 HTML non capturée.`
          });
          failCount++;
          console.log(`     ❌ ERREUR: Réponse HTML reçue au lieu d'un JSON/binaire.`);
          continue;
        }

        const jsonRes = (await fetchRes.json()) as any;

        if (fetchRes.status === 400 && jsonRes.error && (jsonRes.error.includes('Key') || jsonRes.error.includes('Token') || jsonRes.error.includes('Clé') || jsonRes.error.includes('requis'))) {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: 400, byteSize: 0, hasGribHeader: false, hasFooter7777: false,
            result: 'AUTH_REQUIRED_PASS', message: `Auth gérée (Token requis: ${model.requiresToken})`
          });
          authPassCount++;
          console.log(`     ⚠️  AUTH REQUIS (Comportement 400 OK)`);
          continue;
        }

        if (!fetchRes.ok || !jsonRes.filename) {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: fetchRes.status, byteSize: 0, hasGribHeader: false, hasFooter7777: false,
            result: 'FAIL', message: jsonRes.details || jsonRes.error || 'Erreur backend'
          });
          failCount++;
          console.log(`     ❌ ERREUR BACKEND: ${jsonRes.error || fetchRes.status}`);
          continue;
        }

        const downloadRes = await fetch(`${SERVER_URL}/api/download-grib/${jsonRes.filename}`);
        if (!downloadRes.ok) {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: downloadRes.status, byteSize: 0, hasGribHeader: false, hasFooter7777: false,
            result: 'FAIL', message: `Téléchargement HTTP ${downloadRes.status}`
          });
          failCount++;
          console.log(`     ❌ ERREUR TÉLÉCHARGEMENT HTTP ${downloadRes.status}`);
          continue;
        }

        const arrayBuf = await downloadRes.arrayBuffer();
        const fileBuffer = Buffer.from(arrayBuf);
        const byteLength = fileBuffer.length;
        const { validHeader, validFooter } = verifyGribStructure(fileBuffer);

        if (validHeader && validFooter && byteLength > 2000) {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: 200, byteSize: byteLength, hasGribHeader: true, hasFooter7777: true,
            result: 'PASS', message: 'GRIB2 WMO Valide'
          });
          passCount++;
          console.log(`     ✅ PASS [${(byteLength / 1024).toFixed(1)} Ko] - 'GRIB' & '7777' OK`);
        } else {
          reports.push({
            modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
            httpStatus: 200, byteSize: byteLength, hasGribHeader: validHeader, hasFooter7777: validFooter,
            result: 'FAIL', message: `Binaire tronqué/corrompu (Header=${validHeader}, Footer=${validFooter})`
          });
          failCount++;
          console.log(`     ❌ ERREUR BINAIRE`);
        }

      } catch (err: any) {
        reports.push({
          modelId: model.id, category: model.category, step: `Step ${timeStep}h`,
          httpStatus: 500, byteSize: 0, hasGribHeader: false, hasFooter7777: false,
          result: 'FAIL', message: `Crash: ${err.message}`
        });
        failCount++;
        console.log(`     ❌ CRASH EXCEPTION: ${err.message}`);
      }
    }
  }

  console.log("\n===============================================================================");
  console.log("                         BILAN FINAL DE L'AUDIT COMPLET                        ");
  console.log("===============================================================================\n");

  console.table(
    reports.map(r => ({
      Modèle: r.modelId,
      Catégorie: r.category,
      Option: r.step,
      HTTP: r.httpStatus,
      Taille: r.byteSize > 0 ? `${(r.byteSize / 1024).toFixed(1)} Ko` : '0 Ko',
      'Header GRIB': r.hasGribHeader ? 'OK' : 'MISSING',
      'Trailer 7777': r.hasFooter7777 ? 'OK' : 'MISSING',
      Statut: r.result,
      Détails: r.message
    }))
  );

  console.log(`\n📊 SYNTHÈSE TOTALE : PASS=${passCount} | AUTH_OK=${authPassCount} | FAIL=${failCount}`);

  if (failCount > 0) {
    console.error(`\n⚠️ FIXES REQUIS : Corrige les connecteurs en FAIL dans directSourceFetcher.ts et relance l'audit.`);
  }
}

runExhaustiveAudit();
