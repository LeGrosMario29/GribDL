import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execSync } from 'child_process';

// ============================================================================
// PURE NODE.JS PKZIP BUILDER (DEFLATE + CRC32, ZERO EXTERNAL DEPENDENCIES)
// ============================================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  data: Buffer;
  mode?: number; // e.g., 0o100755 for executable scripts
}

function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const crc = crc32(entry.data);
    const compressed = zlib.deflateRawSync(entry.data, { level: 6 });
    const useStore = compressed.length >= entry.data.length;
    const payload = useStore ? entry.data : compressed;
    const method = useStore ? 0 : 8;

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + name)
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4); // version made by (Unix)
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // UTF-8
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    const extAttr = ((entry.mode || 0o100644) & 0xffff) << 16;
    central.writeUInt32LE(extAttr >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function walkDir(dir: string, baseRel: string, ignoreSubpaths: Set<string>): ZipEntryInput[] {
  const out: ZipEntryInput[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.posix.join(baseRel, name);
    if (ignoreSubpaths.has(rel)) continue;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      out.push(...walkDir(full, rel, ignoreSubpaths));
    } else if (stat.isFile()) {
      out.push({
        name: `AvelBraz/${rel}`,
        data: fs.readFileSync(full),
        mode: name.endsWith('.sh') ? 0o100755 : 0o100644,
      });
    }
  }
  return out;
}

// ============================================================================
// DEPLOYMENT ARTIFACTS TEMPLATES
// ============================================================================
const DOCKERFILE_CONTENT = `FROM node:22-alpine
WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY dist ./dist
COPY public/docs ./public/docs

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/server.mjs"]
`;

const WINDOWS_BAT = `@echo off
setlocal
title AvelBraz - Moteur GRIB Edition 2
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe.
  echo Telechargez Node.js LTS sur https://nodejs.org puis relancez ce script.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [AvelBraz] Installation des dependances serveur (premiere execution)...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [ERREUR] L'installation npm a echoue.
    pause
    exit /b 1
  )
)

set NODE_ENV=production
if "%PORT%"=="" set PORT=3000

echo [AvelBraz] Demarrage sur http://localhost:%PORT% ...
start "" "http://localhost:%PORT%"
node dist/server.mjs
pause
`;

const UNIX_SH = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERREUR] Node.js 18+ requis. Installez Node.js depuis https://nodejs.org"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[AvelBraz] Installation des dependances serveur (premiere execution)..."
  npm install --omit=dev
fi

export NODE_ENV=production
export PORT="\${PORT:-3000}"

echo "[AvelBraz] Demarrage sur http://localhost:$PORT ..."
(sleep 1.5 && (command -v open >/dev/null 2>&1 && open "http://localhost:$PORT" || (command -v xdg-open >/dev/null 2>&1 && xdg-open "http://localhost:$PORT" || true))) &

exec node dist/server.mjs
`;

const README_EXPORT = `# AvelBraz — Guide d'Export, d'Exécution & de Partage Multi-Navigateurs

AvelBraz est une application Web Full-Stack (Frontend React + Backend Express/GRIB2) compatible avec **tous les navigateurs modernes** (Chrome, Safari, Firefox, Edge, iOS/iPadOS, Android).

---

## Option 1 : Lancer en local sur Windows, macOS ou Linux (1 clic)

Prérequis unique : **Node.js 18 ou supérieur** (https://nodejs.org).

1. Décompressez l'archive \`AvelBraz_Export_Portable.zip\`.
2. **Windows :** Double-cliquez sur \`Lancer_AvelBraz_Windows.bat\`.
3. **macOS / Linux :** Ouvrez un terminal dans le dossier et exécutez :
   \`\`\`bash
   chmod +x Lancer_AvelBraz_Mac_Linux.sh && ./Lancer_AvelBraz_Mac_Linux.sh
   \`\`\`
4. L'application s'ouvre automatiquement dans votre navigateur à l'adresse \`http://localhost:3000\`.

*(Pour partager sur votre réseau local Wi-Fi à bord ou au port, utilisez \`http://<IP-DE-VOTRE-MACHINE>:3000\` depuis n'importe quel iPad, smartphone ou ordinateur connecté au même réseau.)*

---

## Option 2 : Déployer sur Internet pour partager par simple lien URL

### A. Déploiement Docker (VPS, Synology NAS, Cloud Run, Fly.io, Railway)
\`\`\`bash
docker build -t avelbraz .
docker run -d -p 3000:3000 --name avelbraz avelbraz
\`\`\`

### B. Déploiement Node.js standard (Render, Railway, PaaS)
- **Build Command :** \`npm install\` (les fichiers \`dist/\` et \`dist/server.mjs\` sont déjà pré-compilés) ou \`npm install && npm run build:portable\`
- **Start Command :** \`NODE_ENV=production node dist/server.mjs\`
- **Variable d'environnement :** \`PORT=3000\` (automatiquement adaptée via \`process.env.PORT\`)

---

## Confidentialité des clés API (Météo-France & Copernicus)
- Vos éventuels jetons **Météo-France** et identifiants **Copernicus Marine** sont stockés **uniquement dans le navigateur de chaque utilisateur** (\`localStorage\`).
- Les **31 modèles NOAA, ECMWF Open Data, DWD ICON, IA, LaMMA et IFREMER/MARC** fonctionnent immédiatement sans aucune clé.
`;

async function main() {
  const root = process.cwd();
  const exportsDir = path.resolve(root, 'public/exports');
  const exportZipPath = path.join(exportsDir, 'AvelBraz_Export_Portable.zip');
  const rootZipPath = path.resolve(root, 'AvelBraz_Export_Portable.zip');

  // Remove any stale zip from public/exports before vite build so vite doesn't duplicate it into dist/exports
  if (fs.existsSync(exportZipPath)) fs.unlinkSync(exportZipPath);

  console.log('[Export] 1/4 Building React frontend via Vite...');
  execSync('npx vite build', { stdio: 'inherit' });

  console.log('[Export] 2/4 Bundling standalone production server (dist/server.mjs)...');
  execSync(
    'npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.mjs',
    { stdio: 'inherit' }
  );

  // Write root Dockerfile & README_EXPORT_ET_PARTAGE.md
  fs.writeFileSync(path.resolve(root, 'Dockerfile'), DOCKERFILE_CONTENT, 'utf8');
  fs.writeFileSync(path.resolve(root, 'README_EXPORT_ET_PARTAGE.md'), README_EXPORT, 'utf8');

  console.log('[Export] 3/4 Preparing portable package.json & launcher scripts...');
  const origPkg = JSON.parse(fs.readFileSync(path.resolve(root, 'package.json'), 'utf8'));
  const runtimeDeps: Record<string, string> = {
    axios: origPkg.dependencies.axios,
    dotenv: origPkg.dependencies.dotenv,
    express: origPkg.dependencies.express,
  };
  const portableDevDeps: Record<string, string> = {
    ...origPkg.devDependencies,
  };
  for (const [k, v] of Object.entries(origPkg.dependencies as Record<string, string>)) {
    if (!runtimeDeps[k]) portableDevDeps[k] = v;
  }

  const portablePkg = {
    name: 'avelbraz',
    private: true,
    version: '2.0.0',
    description: 'AvelBraz - Moteur d acquisition et de decoupage binaire WMO GRIB Edition 2',
    author: 'Theophile Boniface',
    type: 'module',
    scripts: {
      start: 'node dist/server.mjs',
      dev: 'tsx server.ts',
      build: 'vite build && esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.mjs',
      lint: 'tsc --noEmit',
    },
    dependencies: runtimeDeps,
    devDependencies: portableDevDeps,
  };

  console.log('[Export] 4/4 Packaging AvelBraz_Export_Portable.zip...');
  const ignore = new Set<string>([
    'dist/exports',
    'dist/bin',
    'dist/assets/aistudio',
    'public/exports',
    'public/bin',
    'public/assets/aistudio',
  ]);

  const entries: ZipEntryInput[] = [
    ...walkDir(path.resolve(root, 'dist'), 'dist', ignore),
    ...walkDir(path.resolve(root, 'src'), 'src', ignore),
    ...walkDir(path.resolve(root, 'public/docs'), 'public/docs', ignore),
    {
      name: 'AvelBraz/package.json',
      data: Buffer.from(JSON.stringify(portablePkg, null, 2) + '\n', 'utf8'),
    },
    { name: 'AvelBraz/Lancer_AvelBraz_Windows.bat', data: Buffer.from(WINDOWS_BAT.replace(/\n/g, '\r\n'), 'utf8') },
    { name: 'AvelBraz/Lancer_AvelBraz_Mac_Linux.sh', data: Buffer.from(UNIX_SH, 'utf8'), mode: 0o100755 },
    { name: 'AvelBraz/Dockerfile', data: Buffer.from(DOCKERFILE_CONTENT, 'utf8') },
    { name: 'AvelBraz/README_EXPORT_ET_PARTAGE.md', data: Buffer.from(README_EXPORT, 'utf8') },
    { name: 'AvelBraz/index.html', data: fs.readFileSync(path.resolve(root, 'index.html')) },
    { name: 'AvelBraz/vite.config.ts', data: fs.readFileSync(path.resolve(root, 'vite.config.ts')) },
    { name: 'AvelBraz/tsconfig.json', data: fs.readFileSync(path.resolve(root, 'tsconfig.json')) },
    { name: 'AvelBraz/server.ts', data: fs.readFileSync(path.resolve(root, 'server.ts')) },
    { name: 'AvelBraz/.env.example', data: fs.readFileSync(path.resolve(root, '.env.example')) },
    { name: 'AvelBraz/ARCHITECTURE.md', data: fs.readFileSync(path.resolve(root, 'ARCHITECTURE.md')) },
  ];

  const zipBuf = createZipBuffer(entries);
  fs.mkdirSync(exportsDir, { recursive: true });
  fs.writeFileSync(exportZipPath, zipBuf);
  fs.writeFileSync(rootZipPath, zipBuf);

  console.log(
    `[Export] Done! Created ${exportZipPath} (${(zipBuf.length / (1024 * 1024)).toFixed(2)} MB, ${entries.length} files)`
  );
}

main().catch((err) => {
  console.error('[Export] Fatal error:', err);
  process.exit(1);
});
