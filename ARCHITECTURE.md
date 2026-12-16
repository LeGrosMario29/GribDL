# AvelBraz — Manuel de Référence Technique et d'Architecture

**Version :** 2.0 (WMO FM-92 GRIB Edition 2)  
**Auteur & Architecte Principal :** Théophile Boniface  
**Assistance Algorithmique :** Google AI Studio (Gemini 4 Hydrogen)

---

## 1. Présentation Générale & Architecture Logicielle

**AvelBraz** est un moteur d'acquisition, de découpage géographique et de normalisation binaire de fichiers météorologiques et océanographiques au format standard **WMO GRIB Edition 2 (`.grb`)**, conçu pour la navigation maritime hauturière et côtière.

L'architecture repose sur une séparation stricte entre l'interface cartographique interactive et le pipeline de traitement binaire côté serveur :

```text
+-------------------------------------------------------------------+
| FRONTEND (React 19 + TypeScript + Vite + Tailwind CSS + Leaflet)  |
| - Sélection interactive de la zone (SquidMap.tsx)                 |
| - Catalogue de 46 modèles & filtrage variables (squidModels.ts)   |
| - Client d'acquisition & streaming Blob (gribExporter.ts)         |
| - Inspecteur binaire & réglages API (GribInspectionModal.tsx)     |
+---------------------------------+---------------------------------+
                                  | HTTP/REST (JSON + application/x-grib2)
                                  v
+-------------------------------------------------------------------+
| BACKEND (Node.js + Express + tsx — server.ts)                     |
| - Validation stricte des requêtes & routage par famille de modèle |
| - Connecteurs sources officielles (directSourceFetcher.ts)        |
| - Pont grilles cartésiennes GRIB2 (openMeteoGribBridge.ts)        |
| - Découpage binaire Section 3/7 (gribCropper.ts + grib2Codec.ts)  |
| - Validation WMO & inspection binaire (gribInspector.ts)          |
| - Moteur natif CCSDS/AEC ECMWF (bin/.../grib2sail-cli)            |
+-------------------------------------------------------------------+
```

### Principes architecturaux fondamentaux
- **Sécurité des API REST :** Toutes les routes `/api/*` retournent exclusivement du `JSON` structuré (`application/json`) ou du binaire pur (`application/x-grib2`). Un intercepteur Express dédiée garantit qu'aucune erreur ou route inconnue ne retombe sur le fallback HTML SPA de Vite (`<!doctype html>`).
- **Codes HTTP normalisés :** `200` (succès), `400` (paramètres ou `bbox` invalides / JSON malformé), `401` (`requiresKey: true` lorsque le token Météo-France est rejeté ou les identifiants Copernicus absents), `404` (modèle ou fichier absent), `502` (source amont indisponible ou validation WMO échouée).

---

## 2. Core Engine & Gestion Mémoire Zero-OOM

L'acquisition de données météorologiques mondiales (plusieurs centaines de mégaoctets par run) expose naturellement les environnements Node.js / conteneurs web à des dépassements mémoire (`Out-Of-Memory`). AvelBraz applique une discipline **Zero-OOM** à trois niveaux :

### 2.1 Requêtes partielles HTTP Range Requests (`bytes=start-end`)
Pour les archives hébergées sur **AWS S3 NOAA GFS / WaveWatch III** (`noaa-gfs-bdp-pds.s3.amazonaws.com`), le moteur ne télécharge jamais le fichier `.grib2` global complet :
1. Récupération du fichier d'index texte léger (`.idx`) qui liste l'offset de départ exact de chaque couche (`UGRD`, `VGRD`, `PRMSL`, `GUST`, `TMP`, `RH`, `APCP`, `TCDC`, `HTSGW`, `WVDIR`, `PERPW`).
2. Extraction ciblée des seuls octets requis via l'en-tête HTTP `Range: bytes=<start>-<end>` (statut `206 Partial Content`), limitant la bande passante et la RAM à la seule couche météorologique sélectionnée.

### 2.2 Filtrage amont et maillage borné
- **NOAA NOMADS (`filter_gfs_*.pl` / `filter_gfswave.pl`) :** Sous-régionnement et filtrage des variables effectués directement sur les serveurs NOAA avant transfert.
- **Météo-France WCS 2.0.1 :** Découpage géométrique natif via `&subset=long(lonMin,lonMax)&subset=lat(latMin,latMax)&subset=time(...)` par lots concurrents bornés (concurrence maximale de 6 requêtes simultanées).
- **Pont Open-Meteo (`openMeteoGribBridge.ts`) :** Maillage cartésien strictement borné à la zone demandée (`maxPerAxis = 5` en atmosphérique, `4` en marin), couplé à un cache TTL court (90s) et un backoff exponentiel sur HTTP `429`.

### 2.3 Libération forcée des buffers & Streaming disque
1. Dans `server.ts`, dès que `cropGrib2BufferToBbox(grib2Buffer, effectiveBbox)` produit le buffer final recadré, la référence source `grib2Buffer` est immédiatement mise à `null` afin de rendre la mémoire éligible au Garbage Collector V8.
2. Les fichiers découpés sont écrits dans `/downloads` puis servis via `fs.createReadStream(filePath)` sur `/api/download-grib/:filename` avec en-tête `Content-Length` calculé dynamiquement par `fs.statSync(filePath).size`, évitant toute duplication du buffer en mémoire lors de l'envoi HTTP.
3. Le script d'audit (`audit_master_avelbraz.ts`) exécute les contrôles de manière strictement séquentielle, annule chaque buffer (`downloadedBuf = null`) et supprime immédiatement chaque `.grb` via `fs.unlinkSync()` après inspection binaire.

---

## 3. BBox Cropping (Découpage Géographique Binaire)

AvelBraz garantit qu'aucun modèle mondial (ECMWF, AIFS, GraphCast, GFS, ICON, ARPEGE) ne livre de grille globale (`90°N..-90°S`, `0°..360°`) lorsque l'utilisateur sélectionne une zone locale.

### 3.1 Arithmétique WMO Signe-Magnitude (Section 3)
Contrairement au complément à deux standard (`Int32BE` JavaScript), la spécification WMO GRIB2 encode les coordonnées signées (latitudes Sud, longitudes Ouest) en **signe-magnitude sur 32 bits** (bit de poids fort `0x80000000` réservé au signe négatif, 31 bits inférieurs pour la magnitude en micro-degrés `deg * 1e6`).

Les fonctions `readGrib2SignedInt32` et `writeGrib2SignedInt32` (`src/server/grib2Codec.ts`) implémentent ce codage exact pour lire et réécrire :
- `La1` (offset Section 3 `+46`), `Lo1` (offset `+50`)
- `La2` (offset Section 3 `+55`), `Lo2` (offset `+59`)
- `Ni` (offset `+30`), `Nj` (offset `+34`), nombre total de points `Ni * Nj` (offset `+6`).

### 3.2 Extraction 2D de la Section 7 & Réencodage Template 5.0
Dans `src/server/gribCropper.ts` (`cropSingleGrib2Message`) :
1. Si le message reçu est déjà recadré sur l'emprise demandée (écart ≤ `3 * Di/Dj` et `Ni * Nj < 50 000`), il est conservé intact.
2. Sinon, la Section 7 (Template 5.0 Simple Packing avec support optionnel de la Section 6 Bit-map) est décompressée en matrice `Float32Array`.
3. Les indices de lignes `[jMin..jMax]` (sens Nord→Sud ou Sud→Nord) et de colonnes `colIndices` (avec repliement `0..360°` ↔ `-180..180°`) sont extraits.
4. Les nouvelles bornes `newLa1`, `newLo1`, `newLa2`, `newLo2`, `newNi`, `newNj` sont recalculées, les valeurs re-quantifiées en 16 bits (`Simple Packing Template 5.0`, facteur d'échelle décimal adaptatif `D ∈ {0, 1, 2}` et valeur de référence IEEE-754 Float32 exacte), puis les longueurs Section 0 (64-bit) et Section 5/7 sont mises à jour au byte près.

### 3.3 Alignement des mailles NOAA (Mailles grossières 0.5° et 1.0°)
Lorsqu'une petite zone côtière (ex. `47.2°N–48.2°N` sur `1°` de latitude) est demandée sur un modèle à maille large tel que **GFS 90km (`1.0°`)** ou **GFS 45km (`0.5°`)**, un découpage strict à l'intérieur des bornes NOMADS ne contient qu'une seule ligne de latitude (`48.0°N`, soit `Nj = 1`), générant une grille dégénérée illisible par certains lecteurs cartographiques.

Dans `directSourceFetcher.ts` (`fetchDirectNoaaGfs` et `fetchDirectNoaaWaves`), les bornes transmises à NOMADS sont systématiquement **alignées vers l'extérieur** sur la grille du modèle :
```ts
bottomLat = Math.max(-90, Math.floor(reqLatMin / resDeg) * resDeg);
topLat    = Math.min(90,  Math.ceil(reqLatMax / resDeg) * resDeg);
leftLon   = Math.floor(reqLonMin / resDeg) * resDeg;
rightLon  = Math.ceil(reqLonMax / resDeg) * resDeg;
```
Ainsi, pour `47.2°N–48.2°N` en résolution `1.0°`, l'emprise NOMADS devient `47.0°N–49.0°N` (`Nj = 3` lignes), assurant un maillage 2D complet (`3x3 = 9` points) englobant intégralement la zone demandée.

---

## 4. Catalogue des Sources (46 Modèles)

Le catalogue `SQUID_MODELS` (`src/data/squidModels.ts`) recense **46 modèles** répartis en 3 catégories (**Atmosphérique**, **Vagues**, **Courant**) :

| Fournisseur / Famille | Modèles couverts (exemples) | Mécanisme d'acquisition & Spécificités |
| :--- | :--- | :--- |
| **ECMWF & Modèles IA** | `ecmwf-open-data-22km`, `ecmwf-ens-22km`, `ecmwf-aifs-open-data-22km`, `graphcast-global-28km`, `fourcastnet-28km`, `pangu-weather-28km`, `gefs-ai-45km` | Acquisition directe ECMWF Open Data (`data.ecmwf.int` / S3). Décompression CCSDS/AEC Template 5.42 et recadrage BBox via le binaire natif `bin/grib2sail-x86_64-unknown-linux-gnu/grib2sail-cli` pour Vent, Rafales, Pression et Couverture nuageuse ; pont `openMeteoGribBridge.ts` (`ecmwf_ifs025` / `gfs_seamless`) pour T2M, Humidité, Précipitations et repli. |
| **Météo-France (OAuth2 + WCS)** | `arome-1km`, `arome-europe-2km`, `arome-antil-2km`, `arome-guyane-2km`, `arome-indien-2km`, `arome-ncaled-2km`, `arome-polyn-2km`, `arpege-9km`, `arpege-22km` | Authentification OAuth2 `client_credentials` sur `https://portail-api.meteofrance.fr/token` (échange Basic Auth → JWT Bearer mis en cache). Routage vers les 9 services WCS officiels (`AROME-001-FRANCE-WCS`, `AROME-0025-FRANCE-WCS`, `AROME-OM-0025-*-WCS`, `ARPEGE-01-EUROPE-WCS`, `ARPEGE-025-GLOBE-WCS`). Détection dynamique du dernier run publié avec repli automatique par créneaux de **3h** (AROME France/Europe) ou **6h** (AROME Outre-Mer & ARPEGE) et clampage sur les bornes régionales. |
| **NOAA (GFS / GEFS / WW3 / Rég.)** | `gfs-22km`, `gfs-45km`, `gfs-90km`, `gefs-45km`, `ww3-noaa`, `hrrr-3km`, `nam-9km`, `nam-nest-conus-4.5km`, `rap-12km`, `rtofs-noaa` | Filtrage CGI direct sur `nomads.ncep.noaa.gov` (`filter_gfs_*.pl` et `filter_gfswave.pl`) avec détection dynamique de run (`HEAD` sur `/atmos/` et `/wave/gridded/`), repli HTTP Range Requests sur AWS S3 `noaa-gfs-bdp-pds` (`.idx`), et encodage direct pour les mailles régionales US / océaniques. |
| **DWD / Europe (Régionaux)** | `icon-eu-5.5km`, `icon-global-18km`, `harmonie-3km`, `lamma-1km`, `lamma-4.5km` | Acquisition directe des champs sur grilles cartésiennes via les flux DWD ICON (`v1/dwd-icon`), KNMI (`knmi_seamless`) et `icon_seamless`, encodés en WMO GRIB2 natif (`centerId` 78/99/80). |
| **Vagues & Courants (IFREMER / Copernicus)** | `mfwam-*`, `wam-4km`, `marc-*-250m/700m/2km`, `mercator-ocean`, `mercator-sm`, `myocean-ibi`, `myocean-med-4km` | Vérification stricte des identifiants Copernicus Marine (`401` si absents). Acquisition des champs océanographiques (`HTSGW`, `WVDIR`, `PERPW`, `UOGRD`, `VOGRD`, `WTMP`) sur `marine-api.open-meteo.com` avec encodage Discipline 10 WMO GRIB2. |

---

## 5. Conformité Binaire WMO GRIB2 (Compatibilité qtVlm & OpenCPN)

Les logiciels de routage et de cartographie maritime (**qtVlm**, **OpenCPN**, **XyGrib**) imposent un strict respect de la norme **WMO FM-92 GRIB Edition 2**. Chaque fichier généré par AvelBraz respecte et est audité sur les invariants suivants :

1. **Section 0 (Indicator Section — 16 octets) :**
   - Octets `0..3` : signature ASCII exacte `'GRIB'`.
   - Octet `6` : Discipline (`0` Météorologie, `10` Océanographie).
   - Octet `7` : Édition égale à `2`.
   - Octets `8..15` : longueur totale du message encodée en entier non signé **64 bits Big-Endian** (`writeBigUInt64BE`). Pour les fichiers multi-messages concaténés, la somme exacte de toutes les longueurs déclarées en Section 0 correspond **au byte près** à `fs.statSync(filePath).size`.
2. **Section 3 (Grid Definition Template 3.0 — `regular_ll`) :**
   - Coordonnées signées encodées en signe-magnitude WMO (`readGrib2SignedInt32` / `writeGrib2SignedInt32`).
   - **Scanning Mode (octet 71 de Section 3) :**
     - `0x00` (`0`) : balayage +i Ouest → Est, +j Nord → Sud (`La1 > La2`).
     - `0x40` (`64`) : balayage +i Ouest → Est, +j Sud → Nord (`La1 < La2`, utilisé par l'encodeur `grib2Codec.ts` pour une compatibilité immédiate avec qtVlm et OpenCPN).
3. **Section 4 (Product Definition Template 4.0) :**
   - Codes WMO normalisés : Vent `0.2.2` (`UGRD`) & `0.2.3` (`VGRD`), Rafales `0.2.22` (`GUST`), Pression MSL `0.3.1` (`PRMSL`) / `0.3.0` (`PRES`), Température 2m `0.0.0` (`TMP`), Humidité `0.1.1` (`RH`), Précipitations `0.1.8` (`APCP`), Nébulosité `0.6.1` (`TCDC`), Vagues `10.0.3` (`HTSGW`), `10.0.4` (`WVDIR`), `10.0.5`/`10.0.11` (`PERPW`), Courants `10.1.2` (`UOGRD`) & `10.1.3` (`VOGRD`), SST `10.3.0` (`WTMP`).
4. **Section 8 (End Section — 4 octets) :**
   - Terminaison obligatoire `'7777'` aux 4 derniers octets de chaque message GRIB2 (`validateGribFile` dans `server.ts` et contrôle intégral dans `audit_master_avelbraz.ts`).

---

## 6. Référence de l'API REST

### `GET /api/health`
Retourne l'état du serveur et le nombre de modèles chargés (`200 OK`, `application/json`) :
```json
{
  "status": "ok",
  "service": "avelbraz-grib-engine",
  "modelsCount": 46,
  "timestamp": "2026-11-13T10:35:00.000Z"
}
```

### `GET /api/models`
Retourne la liste complète et les métadonnées (résolution, bornes géographiques, pas de temps, variables) des 46 modèles disponibles (`200 OK`, `application/json`).

### `POST /api/fetch-grib` *(alias `/api/run-avelbraz`)*
Déclenche l'acquisition, le découpage binaire, l'inspection et la sauvegarde d'un fichier `.grb`.

- **Corps JSON attendu :**
```json
{
  "modelId": "arome-1km",
  "bbox": { "latMin": 47.2, "latMax": 48.2, "lonMin": -5.0, "lonMax": -3.0 },
  "timeFrameDays": 2,
  "timeStepHours": 1,
  "variables": ["wind", "wind-gust", "pressure", "temperature"],
  "meteoFranceApiKey": "",
  "copernicusUser": "",
  "copernicusPass": ""
}
```
- **Réponse `200 OK` (`application/json`) :**
```json
{
  "success": true,
  "filename": "arome-1km_1794565083561.grb",
  "fileSize": 3486105,
  "downloadUrl": "/api/download-grib/arome-1km_1794565083561.grb",
  "inspection": {
    "version": 2,
    "messagesCount": 107,
    "dateCount": 25,
    "resolutionStr": "0.01x0.01",
    "timeStepStr": "pas 1h",
    "gridBounds": { "latMin": 47.2, "latMax": 48.2, "lonMin": -5.0, "lonMax": -3.0 }
  },
  "logs": [...]
}
```
- **Erreurs JSON (`400`, `401`, `404`, `502`) :** `{ "success": false, "error": "...", "requiresKey": false, "details": "..." }`.

### `GET /api/download-grib/:filename`
Diffuse le fichier GRIB2 généré en streaming direct (`fs.createReadStream`) :
- **`Content-Type` :** `application/x-grib2`
- **`Content-Length` :** Taille exacte mesurée sur disque (`fs.statSync`)
- **`Content-Disposition` :** `attachment; filename="<filename>"`
- **`404 Not Found` (`application/json`)** si le fichier est introuvable.
