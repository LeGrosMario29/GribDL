# AvelBraz — Guide d'Export, d'Exécution & de Partage Multi-Navigateurs

AvelBraz est une application Web Full-Stack (Frontend React + Backend Express/GRIB2) compatible avec **tous les navigateurs modernes** (Chrome, Safari, Firefox, Edge, iOS/iPadOS, Android).

---

## Option 1 : Lancer en local sur Windows, macOS ou Linux (1 clic)

Prérequis unique : **Node.js 18 ou supérieur** (https://nodejs.org).

1. Décompressez l'archive `AvelBraz_Export_Portable.zip`.
2. **Windows :** Double-cliquez sur `Lancer_AvelBraz_Windows.bat`.
3. **macOS / Linux :** Ouvrez un terminal dans le dossier et exécutez :
   ```bash
   chmod +x Lancer_AvelBraz_Mac_Linux.sh && ./Lancer_AvelBraz_Mac_Linux.sh
   ```
4. L'application s'ouvre automatiquement dans votre navigateur à l'adresse `http://localhost:3000`.

*(Pour partager sur votre réseau local Wi-Fi à bord ou au port, utilisez `http://<IP-DE-VOTRE-MACHINE>:3000` depuis n'importe quel iPad, smartphone ou ordinateur connecté au même réseau.)*

---

## Option 2 : Déployer sur Internet pour partager par simple lien URL

### A. Déploiement Docker (VPS, Synology NAS, Cloud Run, Fly.io, Railway)
```bash
docker build -t avelbraz .
docker run -d -p 3000:3000 --name avelbraz avelbraz
```

### B. Déploiement Node.js standard (Render, Railway, PaaS)
- **Build Command :** `npm install` (les fichiers `dist/` et `dist/server.mjs` sont déjà pré-compilés) ou `npm install && npm run build:portable`
- **Start Command :** `NODE_ENV=production node dist/server.mjs`
- **Variable d'environnement :** `PORT=3000` (automatiquement adaptée via `process.env.PORT`)

---

## Confidentialité des clés API (Météo-France & Copernicus)
- Vos éventuels jetons **Météo-France** et identifiants **Copernicus Marine** sont stockés **uniquement dans le navigateur de chaque utilisateur** (`localStorage`).
- Les **31 modèles NOAA, ECMWF Open Data, DWD ICON, IA, LaMMA et IFREMER/MARC** fonctionnent immédiatement sans aucune clé.
