# AvelBraz — Acquisition GRIB2 Maritime (Projet Open Source)

**AvelBraz** est un logiciel **Open Source** gratuit dédié à la navigation maritime. Il permet de sélectionner visuellement une zone géographique sur une carte marine et de télécharger des fichiers **WMO GRIB Edition 2 (`.grb`)** découpés au plus juste (vent, rafales, pression, température, précipitations, vagues, courants) pour **qtVlm, OpenCPN, Adrena, TimeZero et Squid**.

---

## Téléchargement rapide (Windows)

Pour les utilisateurs ne souhaitant pas compiler le code source :

1. Rendez-vous dans l'onglet **[Releases](../../releases)** à droite du dépôt GitHub.
2. Téléchargez **`AvelBraz.exe`** et le manuel complet **`AvelBraz_Manuel_Utilisateur.pdf`** (également disponible à la racine du dépôt).
3. Placez `AvelBraz.exe` dans un dossier de votre choix et double-cliquez dessus : aucune installation n'est requise.

*(Note : `AvelBraz.exe` dépasse la limite Git de 100 Mo et est donc hébergé dans la section **Releases** plutôt que dans les commits Git.)*

---

## Points forts & Sécurité Maritime

- **Découpage géographique côté serveur (BBox Cropping) :** Ne télécharge que votre zone sélectionnée (quelques Ko pour une navigation côtière).
- **46 modèles météo, vagues et courants :**
  - **30 modèles Open Data en libre accès sans aucune clé :** NOAA (GFS, GEFS, WW3, HRRR, NAM, RAP, RTOFS), ECMWF Open Data (IFS, AIFS, ENS), DWD ICON, modèles IA (GraphCast, FourCastNet, Pangu-Weather), HARMONIE, LaMMA, WAM, IFREMER MARC.
  - **12 modèles Météo-France (AROME, ARPEGE, MFWAM) & 4 modèles Copernicus Marine (MERCATOR, MyOcean) :** nécessitent votre propre clé API / compte gratuit personnel dans les **Réglages**.
- **Zéro clé enregistrée & Anti-substitut :** Aucune clé API n'est stockée dans le code ou dans `AvelBraz.exe`. Si un modèle protégé est demandé sans clé, AvelBraz bloque le téléchargement et vous alerte — aucun fichier de substitution n'est jamais téléchargé.
- **Inspection binaire WMO GRIB2 intégrée :** Vérification automatique des sections `GRIB` / `7777`, dates UTC, pas de temps et emprise réelle.

---

## Lancer depuis le code source (Développeurs)

Prérequis : **Node.js 20+**

```bash
npm install
npm run dev
```

L'application est ensuite accessible sur `http://localhost:3000`.

Pour régénérer le manuel PDF et compiler l'exécutable Windows autonome (`public/bin/AvelBraz.exe`) avec Bun :

```bash
npx tsx scripts/generate_user_manual.ts
npx tsx scripts/build_windows_exe.ts
```

---

## Crédits & Licences

- **Conception, architecture et développement :** Théophile Boniface (avec l'assistance algorithmique de Google AI Studio)
- **Licence logicielle :** Open Source (MIT) — voir [LICENSE](./LICENSE)
- **Cartographie :** OpenStreetMap & OpenSeaMap (© contributeurs OpenStreetMap), Leaflet, World Atlas / Natural Earth
- **Données météo (Open Data) :** Météo-France (Licence Ouverte 2.0 Etalab), ECMWF (CC BY 4.0), NOAA (US Public Domain), DWD Open Data, E.U. Copernicus Marine Service, IFREMER/MARC, Consorzio LaMMA.

---

## Avertissement de Sécurité Maritime

Les fichiers GRIB générés sont des sorties brutes de modèles numériques fournies à titre purement informatif. En navigation côtière comme hauturière, **ne vous fiez jamais à une source unique** : le sens marin du chef de bord, l'observation directe et les bulletins météo officiels (**NAVTEX, VHF, BMS**) priment toujours.
