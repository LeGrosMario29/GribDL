import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import * as topojson from 'topojson-client';
import { SQUID_MODELS } from '../src/data/squidModels';
import { SquidBoundingBox, SquidModel } from '../src/types/squid';

// ============================================================================
// CONSTANTS & PALETTE (AvelBraz Maritime Theme adapted for Print/PDF)
// ============================================================================
const PAGE_W = 595.28; // A4 width pt
const PAGE_H = 841.89; // A4 height pt
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = PAGE_H - 52;

const C = {
  navy: '#0b1628',
  navyMid: '#132440',
  cyan: '#0891b2',
  cyanBright: '#06b6d4',
  cyanSoft: '#e0f2fe',
  slate900: '#0f172a',
  slate700: '#334155',
  slate500: '#64748b',
  slate300: '#cbd5e1',
  slate100: '#f1f5f9',
  white: '#ffffff',
  ocean: '#eaf4fb',
  land: '#d9e3dc',
  coast: '#64748b',
  gridLine: '#b8d3e6',
  amberBg: '#fffbeb',
  amberBorder: '#d97706',
  amberText: '#92400e',
  emerald: '#059669',
  violet: '#7c3aed',
  rose: '#e11d48',
  orange: '#ea580c',
};

// Sanitize text for PDFKit standard WinAnsi Helvetica fonts (avoid missing glyphs)
function txt(input: string): string {
  return input
    .replace(/\u2019|\u2018/g, "'")
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u00a0/g, ' ')
    .replace(/\u2026/g, '...');
}

function fmtLat(v: number): string {
  return `${Math.abs(v).toFixed(2)}°${v >= 0 ? 'N' : 'S'}`;
}

function fmtLon(v: number): string {
  return `${Math.abs(v).toFixed(2)}°${v >= 0 ? 'E' : 'W'}`;
}

function fmtBounds(b?: SquidBoundingBox): string {
  if (!b) return 'Couverture Mondiale (85°S - 85°N / 180°W - 180°E)';
  return `Lat ${fmtLat(b.latMin)} -> ${fmtLat(b.latMax)} | Lon ${fmtLon(b.lonMin)} -> ${fmtLon(b.lonMax)}`;
}

const VAR_LABELS: Record<string, string> = {
  wind: 'Vent 10m (U/V)',
  'wind-gust': 'Rafales (GUST)',
  pressure: 'Pression MSL',
  temperature: 'Température 2m / Eau',
  humidity: 'Humidité rel.',
  'cloud-cover': 'Nébulosité',
  rain: 'Précipitations',
  waves: 'Vagues (Hs/Per/Dir)',
  current: 'Courants (U/V)',
};

// ============================================================================
// LOAD WORLD ATLAS COUNTRIES GEOMETRY (50m + 10m HIGH-RES FOR COASTAL CHARTS)
// ============================================================================
interface GeoFeatureCollection {
  type: string;
  features: Array<{
    properties?: { name?: string };
    geometry: {
      type: 'Polygon' | 'MultiPolygon';
      coordinates: number[][][] | number[][][][];
    };
  }>;
}

function loadCountriesGeo(res: '50m' | '10m'): GeoFeatureCollection {
  const atlasPath = path.resolve(process.cwd(), `node_modules/world-atlas/countries-${res}.json`);
  const raw = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
  const fc = topojson.feature(raw, raw.objects.countries) as unknown as GeoFeatureCollection;
  return fc;
}

// Unwrap consecutive longitudes so polygons crossing +-180 never streak or get dropped
function unwrapRing(ring: number[][]): {
  pts: Array<[number, number]>;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
} {
  const pts: Array<[number, number]> = [];
  if (ring.length === 0) {
    return { pts, minLon: 0, maxLon: 0, minLat: 0, maxLat: 0 };
  }
  let curLon = ring[0][0];
  let curLat = ring[0][1];
  pts.push([curLon, curLat]);
  let minLon = curLon;
  let maxLon = curLon;
  let minLat = curLat;
  let maxLat = curLat;

  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    const lat = ring[i][1];
    while (lon - curLon > 180) lon -= 360;
    while (lon - curLon < -180) lon += 360;
    curLon = lon;
    curLat = lat;
    pts.push([lon, lat]);
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return { pts, minLon, maxLon, minLat, maxLat };
}

// ============================================================================
// EQUIDISTANT CYLINDRICAL VECTOR MAP RENDERER
// ============================================================================
interface MapOverlayBox {
  label: string;
  color: string;
  bounds: SquidBoundingBox;
  dashed?: boolean;
  labelCorner?: 'tl' | 'tr' | 'bl' | 'br' | 'center';
  dx?: number;
  dy?: number;
}

interface GeoLabel {
  text: string;
  lat: number;
  lon: number;
  size?: number;
  italic?: boolean;
  color?: string;
}

interface DrawMapOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  view: SquidBoundingBox;
  gridStepDeg: number;
  overlays: MapOverlayBox[];
  geoLabels?: GeoLabel[];
  title?: string;
}

function drawGeoMap(
  doc: PDFKit.PDFDocument,
  geo: GeoFeatureCollection,
  opts: DrawMapOptions
): void {
  const { x, y, w, h, view, gridStepDeg, overlays, geoLabels, title } = opts;

  let mapY = y;
  let mapH = h;
  if (title) {
    doc.font('Sans-Bold').fontSize(9.5).fillColor(C.navy).text(txt(title), x, y, {
      width: w,
      lineBreak: false,
    });
    mapY += 14;
    mapH -= 14;
  }

  const lonSpan = view.lonMax - view.lonMin;
  const latSpan = view.latMax - view.latMin;

  const projX = (lon: number) => x + ((lon - view.lonMin) / lonSpan) * w;
  const projY = (lat: number) => mapY + ((view.latMax - lat) / latSpan) * mapH;

  doc.save();
  // Ocean background + clip
  doc.rect(x, mapY, w, mapH).fill(C.ocean);
  doc.rect(x, mapY, w, mapH).clip();

  // Graticule lines
  doc.lineWidth(0.35).strokeColor(C.gridLine);
  const firstLon = Math.ceil(view.lonMin / gridStepDeg) * gridStepDeg;
  for (let lon = firstLon; lon <= view.lonMax; lon += gridStepDeg) {
    const px = projX(lon);
    doc.moveTo(px, mapY).lineTo(px, mapY + mapH).stroke();
  }
  const firstLat = Math.ceil(view.latMin / gridStepDeg) * gridStepDeg;
  for (let lat = firstLat; lat <= view.latMax; lat += gridStepDeg) {
    const py = projY(lat);
    doc.moveTo(x, py).lineTo(x + w, py).stroke();
  }

  // Country polygons with continuous antimeridian wrapping
  const drawPolyRings = (rings: number[][][]) => {
    if (rings.length === 0) return;
    const unwrapped = rings.map(unwrapRing);
    const outer = unwrapped[0];
    if (outer.pts.length < 3) return;
    if (outer.maxLat < view.latMin - 3 || outer.minLat > view.latMax + 3) return;

    // Test periodicity shifts (-360, 0, +360) so antimeridian-crossing countries render cleanly
    for (const shift of [-360, 0, 360]) {
      if (outer.maxLon + shift < view.lonMin - 3 || outer.minLon + shift > view.lonMax + 3) {
        continue;
      }
      for (let r = 0; r < unwrapped.length; r++) {
        const pts = unwrapped[r].pts;
        if (pts.length < 3) continue;
        for (let i = 0; i < pts.length; i++) {
          const px = projX(pts[i][0] + shift);
          const py = projY(pts[i][1]);
          if (i === 0) doc.moveTo(px, py);
          else doc.lineTo(px, py);
        }
        doc.closePath();
      }
      doc.fillAndStroke();
    }
  };

  doc.fillColor(C.land).strokeColor(C.coast).lineWidth(0.45);
  for (const feat of geo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon') {
      drawPolyRings(geom.coordinates as number[][][]);
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates as number[][][][];
      for (const poly of polys) {
        drawPolyRings(poly);
      }
    }
  }

  // Geographic reference labels (seas, France, regions)
  if (geoLabels) {
    for (const gl of geoLabels) {
      const lx = projX(gl.lon);
      const ly = projY(gl.lat);
      doc
        .font(gl.italic ? 'Sans-Italic' : 'Sans-Bold')
        .fontSize(gl.size || 7)
        .fillColor(gl.color || '#475569')
        .text(txt(gl.text), lx - 45, ly - 4, {
          width: 90,
          align: 'center',
          lineBreak: false,
        });
    }
  }

  // Overlay Model Bounding Boxes
  for (const ov of overlays) {
    const bx1 = projX(Math.max(view.lonMin, ov.bounds.lonMin));
    const bx2 = projX(Math.min(view.lonMax, ov.bounds.lonMax));
    const by1 = projY(Math.min(view.latMax, ov.bounds.latMax));
    const by2 = projY(Math.max(view.latMin, ov.bounds.latMin));
    const bw = Math.max(1, bx2 - bx1);
    const bh = Math.max(1, by2 - by1);

    doc.save();
    doc.fillColor(ov.color).fillOpacity(0.10);
    doc.rect(bx1, by1, bw, bh).fill();
    doc.restore();

    doc.save();
    doc.strokeColor(ov.color).lineWidth(1.4);
    if (ov.dashed) doc.dash(4, { space: 2.5 });
    doc.rect(bx1, by1, bw, bh).stroke();
    doc.undash();
    doc.restore();

    // Label tag inside/near corner of box
    if (ov.label) {
      doc.font('Sans-Bold').fontSize(6.5);
      const labelTxt = txt(ov.label);
      const tw = doc.widthOfString(labelTxt) + 6;
      const th = 10;
      let lx = bx1 + 2;
      let ly = by1 + 2;
      if (ov.labelCorner === 'tr') {
        lx = bx2 - tw - 2;
        ly = by1 + 2;
      } else if (ov.labelCorner === 'bl') {
        lx = bx1 + 2;
        ly = by2 - th - 2;
      } else if (ov.labelCorner === 'br') {
        lx = bx2 - tw - 2;
        ly = by2 - th - 2;
      } else if (ov.labelCorner === 'center') {
        lx = bx1 + (bw - tw) / 2;
        ly = by1 + (bh - th) / 2;
      }
      lx += ov.dx || 0;
      ly += ov.dy || 0;
      lx = Math.max(x + 2, Math.min(x + w - tw - 2, lx));
      ly = Math.max(mapY + 2, Math.min(mapY + mapH - th - 2, ly));

      doc.save();
      doc.roundedRect(lx, ly, tw, th, 2).fillColor(ov.color).fillOpacity(0.9).fill();
      doc.fillOpacity(1).fillColor(C.white).text(labelTxt, lx + 3, ly + 1.8, {
        width: tw - 4,
        lineBreak: false,
      });
      doc.restore();
    }
  }

  doc.restore(); // end clip

  // Map outer frame & axis ticks
  doc.rect(x, mapY, w, mapH).lineWidth(0.9).strokeColor(C.navyMid).stroke();

  doc.font('Sans').fontSize(6.5).fillColor(C.slate500);
  for (let lon = firstLon; lon <= view.lonMax; lon += gridStepDeg) {
    const px = projX(lon);
    if (px >= x + 12 && px <= x + w - 18) {
      const lbl = `${Math.abs(lon)}°${lon > 0 ? 'E' : lon < 0 ? 'W' : ''}`;
      doc.text(lbl, px - 12, mapY + mapH + 2, { width: 24, align: 'center', lineBreak: false });
    }
  }
  for (let lat = firstLat; lat <= view.latMax; lat += gridStepDeg) {
    const py = projY(lat);
    if (py >= mapY + 6 && py <= mapY + mapH - 6) {
      const lbl = `${Math.abs(lat)}°${lat > 0 ? 'N' : lat < 0 ? 'S' : ''}`;
      doc.text(lbl, x - 26, py - 3, { width: 23, align: 'right', lineBreak: false });
    }
  }
}

// ============================================================================
// DOCUMENT LAYOUT HELPERS
// ============================================================================
class ManualBuilder {
  doc: PDFKit.PDFDocument;
  geo50: GeoFeatureCollection;
  geo10: GeoFeatureCollection;
  y = MARGIN;

  constructor(geo50: GeoFeatureCollection, geo10: GeoFeatureCollection) {
    this.geo50 = geo50;
    this.geo10 = geo10;

    const fontDir = '/usr/share/fonts/truetype/liberation';
    const regFont = path.join(fontDir, 'LiberationSans-Regular.ttf');
    const boldFont = path.join(fontDir, 'LiberationSans-Bold.ttf');
    const italicFont = path.join(fontDir, 'LiberationSans-Italic.ttf');

    this.doc = new PDFDocument({
      size: 'A4',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      bufferPages: true,
      font: fs.existsSync(regFont) ? regFont : 'Helvetica',
      info: {
        Title: 'AvelBraz - Manuel Utilisateur & Catalogue des Modeles GRIB2',
        Author: 'Theophile Boniface (avec assistance Google AI Studio / Gemini 4 Hydrogen)',
        Subject: 'Documentation complete des fonctions et couverture des 46 modeles meteo/oceano',
      },
    });

    if (fs.existsSync(regFont) && fs.existsSync(boldFont) && fs.existsSync(italicFont)) {
      this.doc.registerFont('Sans', regFont);
      this.doc.registerFont('Sans-Bold', boldFont);
      this.doc.registerFont('Sans-Italic', italicFont);
    }
  }

  newPage() {
    this.doc.addPage();
    this.y = MARGIN + 16;
  }

  ensureSpace(needed: number) {
    if (this.y + needed > BOTTOM_LIMIT) {
      this.newPage();
    }
  }

  sectionTitle(num: string, title: string, subtitle?: string) {
    this.ensureSpace(46);
    const d = this.doc;
    d.roundedRect(MARGIN, this.y, CONTENT_W, subtitle ? 36 : 26, 4).fill(C.navy);
    d.rect(MARGIN, this.y, 5, subtitle ? 36 : 26).fill(C.cyanBright);
    d.font('Sans-Bold')
      .fontSize(12)
      .fillColor(C.white)
      .text(txt(`${num}. ${title}`), MARGIN + 14, this.y + 7, {
        width: CONTENT_W - 24,
        lineBreak: false,
      });
    if (subtitle) {
      d.font('Sans')
        .fontSize(8.5)
        .fillColor('#94a3b8')
        .text(txt(subtitle), MARGIN + 14, this.y + 22, {
          width: CONTENT_W - 24,
          lineBreak: false,
        });
    }
    this.y += (subtitle ? 36 : 26) + 12;
  }

  subHeading(title: string) {
    this.ensureSpace(26);
    const d = this.doc;
    d.font('Sans-Bold').fontSize(10.5).fillColor(C.cyan).text(txt(title), MARGIN, this.y, {
      width: CONTENT_W,
    });
    this.y = d.y + 2;
    d.moveTo(MARGIN, this.y).lineTo(MARGIN + CONTENT_W, this.y).lineWidth(0.7).strokeColor(C.slate300).stroke();
    this.y += 6;
  }

  paragraph(text: string, opts?: { boldPrefix?: string; indent?: number }) {
    const d = this.doc;
    const indent = opts?.indent || 0;
    const x = MARGIN + indent;
    const w = CONTENT_W - indent;
    const clean = txt(text);

    d.font('Sans').fontSize(9);
    const estH = d.heightOfString(
      (opts?.boldPrefix ? txt(opts.boldPrefix) + ' ' : '') + clean,
      { width: w, lineGap: 2 }
    );
    this.ensureSpace(estH + 6);

    if (opts?.boldPrefix) {
      d.font('Sans-Bold')
        .fontSize(9)
        .fillColor(C.slate900)
        .text(txt(opts.boldPrefix) + ' ', x, this.y, { width: w, lineGap: 2, continued: true });
      d.font('Sans').fillColor(C.slate700).text(clean, { width: w, lineGap: 2 });
    } else {
      d.font('Sans').fontSize(9).fillColor(C.slate700).text(clean, x, this.y, {
        width: w,
        lineGap: 2,
      });
    }
    this.y = d.y + 5;
  }

  bullet(boldPrefix: string, text: string) {
    const d = this.doc;
    const x = MARGIN + 10;
    const w = CONTENT_W - 14;
    const full = `${txt(boldPrefix)} ${txt(text)}`;
    d.font('Sans').fontSize(8.8);
    const estH = d.heightOfString(full, { width: w, lineGap: 1.8 });
    this.ensureSpace(estH + 5);

    d.circle(MARGIN + 3.5, this.y + 4.5, 1.8).fill(C.cyan);
    d.font('Sans-Bold')
      .fontSize(8.8)
      .fillColor(C.slate900)
      .text(txt(boldPrefix) + ' ', x, this.y, { width: w, lineGap: 1.8, continued: true });
    d.font('Sans').fillColor(C.slate700).text(txt(text), { width: w, lineGap: 1.8 });
    this.y = d.y + 3.5;
  }

  infoBox(title: string, body: string, variant: 'cyan' | 'amber' = 'cyan') {
    const d = this.doc;
    const bg = variant === 'amber' ? C.amberBg : C.cyanSoft;
    const border = variant === 'amber' ? C.amberBorder : C.cyan;
    const titleColor = variant === 'amber' ? C.amberText : C.navy;
    const bodyColor = variant === 'amber' ? '#78350f' : C.slate700;

    d.font('Sans').fontSize(8.5);
    const bodyH = d.heightOfString(txt(body), { width: CONTENT_W - 24, lineGap: 1.8 });
    const boxH = 26 + bodyH + 10;
    this.ensureSpace(boxH + 8);

    d.roundedRect(MARGIN, this.y, CONTENT_W, boxH, 4).fillAndStroke(bg, border);
    d.rect(MARGIN, this.y, 4, boxH).fill(border);
    d.font('Sans-Bold')
      .fontSize(9)
      .fillColor(titleColor)
      .text(txt(title), MARGIN + 12, this.y + 8, { width: CONTENT_W - 24 });
    d.font('Sans')
      .fontSize(8.5)
      .fillColor(bodyColor)
      .text(txt(body), MARGIN + 12, this.y + 22, { width: CONTENT_W - 24, lineGap: 1.8 });

    this.y += boxH + 10;
  }

  drawLegend(items: Array<{ label: string; color: string; extra?: string }>, cols = 3) {
    const colW = CONTENT_W / cols;
    const rows = Math.ceil(items.length / cols);
    const needed = rows * 14 + 8;
    this.ensureSpace(needed);

    const d = this.doc;
    const startY = this.y;
    items.forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const ix = MARGIN + c * colW;
      const iy = startY + r * 14;
      d.roundedRect(ix, iy + 1.5, 9, 9, 2).fill(item.color);
      d.font('Sans-Bold')
        .fontSize(7.5)
        .fillColor(C.slate900)
        .text(txt(item.label), ix + 13, iy + 2, {
          width: colW - 18,
          lineBreak: false,
        });
      if (item.extra) {
        const lw = d.widthOfString(txt(item.label));
        d.font('Sans')
          .fontSize(7)
          .fillColor(C.slate500)
          .text(txt(` ${item.extra}`), ix + 13 + lw, iy + 2.2, {
            width: Math.max(10, colW - 18 - lw),
            lineBreak: false,
          });
      }
    });
    this.y = startY + rows * 14 + 8;
  }

  // ==========================================================================
  // SECTION 0: COVER PAGE
  // ==========================================================================
  buildCoverPage() {
    const d = this.doc;
    // Full dark top hero
    d.rect(0, 0, PAGE_W, 315).fill(C.navy);
    d.rect(0, 315, PAGE_W, 6).fill(C.cyanBright);

    // Decorative vector sailboat mark
    d.save();
    d.translate(MARGIN, 54);
    d.strokeColor(C.cyanBright).lineWidth(2.2);
    d.moveTo(0, 34).lineTo(14, 2).lineTo(14, 34).closePath().stroke();
    d.moveTo(19, 34).lineTo(32, 14).lineTo(19, 17).closePath().stroke();
    d.moveTo(0, 39).bezierCurveTo(10, 44, 24, 35, 34, 40).stroke();
    d.restore();

    d.font('Sans-Bold')
      .fontSize(10)
      .fillColor(C.cyanBright)
      .text('DOCUMENTATION OFFICIELLE  |  PROJET OPEN SOURCE  |  EDITION 2.0', MARGIN + 48, 66);

    d.font('Sans-Bold')
      .fontSize(34)
      .fillColor(C.white)
      .text('AvelBraz', MARGIN, 110);

    d.font('Sans-Bold')
      .fontSize(16)
      .fillColor('#e2e8f0')
      .text(txt('Manuel Utilisateur & Catalogue des Modèles Météo'), MARGIN, 152);

    d.font('Sans')
      .fontSize(10.5)
      .fillColor('#94a3b8')
      .text(
        txt(
          "Logiciel Open Source dédié à la navigation : guide complet des fonctions d'acquisition GRIB Edition 2, découpage géographique serveur (BBox Cropping), inspection binaire WMO et cartographie complète des 46 modèles météorologiques et océanographiques."
        ),
        MARGIN,
        186,
        { width: CONTENT_W, lineGap: 3 }
      );

    // Key stats strip inside hero
    const stats = [
      { v: `${SQUID_MODELS.length}`, k: 'Modèles intégrés' },
      { v: 'GRIB2', k: 'Standard WMO binaire' },
      { v: 'Open Source', k: 'Libre & sans clé incluse' },
      { v: 'Zero-OOM', k: 'Streaming & Range HTTP' },
    ];
    const statW = CONTENT_W / 4;
    stats.forEach((s, i) => {
      const sx = MARGIN + i * statW;
      d.roundedRect(sx, 250, statW - 8, 44, 4).fill(C.navyMid);
      d.font('Sans-Bold').fontSize(13).fillColor(C.cyanBright).text(s.v, sx + 10, 257);
      d.font('Sans').fontSize(8).fillColor('#cbd5e1').text(txt(s.k), sx + 10, 275);
    });

    // TOC & Summary on lower white area
    this.y = 348;
    d.font('Sans-Bold').fontSize(12).fillColor(C.navy).text('Sommaire du Manuel', MARGIN, this.y);
    this.y += 20;

    const toc = [
      ['1. Présentation & Architecture Générale', 'Philosophie Open Source AvelBraz, découpage binaire côté serveur et conformité qtVlm / OpenCPN.'],
      ['2. Fonctions du Logiciel & Interface Maritime', 'Carte interactive, sélection de zone (BBox), formats GPS, filtrage, variables, échéances et estimation de volume.'],
      ['3. Vérification Binaire, Clés API & Installation .exe', "Modale d'inspection GRIB2, sécurité anti-substitut sans clé, Météo-France / Copernicus et installation AvelBraz.exe."],
      ['4. Cartes de Couverture Géographique des Modèles', '5 planches vectorielles : Planisphère Mondial, Europe/Méditerranée, Côtes Françaises MARC, DROM-COM et Amérique du Nord.'],
      ['5. Catalogue Exhaustif des 46 Modèles Météo & Mer', 'Fiches techniques complètes (résolution, échéances, pas de temps, variables, couverture et source).'],
      ['6. Projet Open Source, Crédits, Licences & Sécurité', 'Statut Open Source, paternité, crédits techniques, attributions Open Data et avertissement chef de bord.'],
    ];
    toc.forEach(([t, desc]) => {
      d.roundedRect(MARGIN, this.y, CONTENT_W, 38, 4).fillAndStroke(C.slate100, C.slate300);
      d.font('Sans-Bold').fontSize(9.5).fillColor(C.navy).text(txt(t), MARGIN + 12, this.y + 7);
      d.font('Sans').fontSize(8.2).fillColor(C.slate500).text(txt(desc), MARGIN + 12, this.y + 21, {
        width: CONTENT_W - 24,
      });
      this.y += 45;
    });

    // Author & Legal signature footer on cover
    this.y = 665;
    d.roundedRect(MARGIN, this.y, CONTENT_W, 114, 5).fillAndStroke('#f8fafc', C.cyan);
    d.rect(MARGIN, this.y, 5, 114).fill(C.cyan);
    d.font('Sans-Bold').fontSize(9.5).fillColor(C.navy).text(
      txt('Projet Open Source · Conception, Architecture & Crédits'),
      MARGIN + 14,
      this.y + 10
    );
    d.font('Sans').fontSize(9).fillColor(C.slate700).text(
      txt(
        'AvelBraz est un projet Open Source conçu, architecturé et développé par Théophile Boniface, avec l\'assistance algorithmique de Google AI Studio (Gemini 4 Hydrogen). Logiciel librement partageable sans télémétrie ni clé API embarquée.\n\nAvertissement : Les fichiers GRIB sont des prévisions brutes à titre purement informatif. En mer, ne vous fiez jamais à une source unique : le sens marin du chef de bord et les bulletins officiels (NAVTEX, VHF, BMS) priment toujours.'
      ),
      MARGIN + 14,
      this.y + 26,
      { width: CONTENT_W - 26, lineGap: 2 }
    );
  }

  // ==========================================================================
  // SECTION 1 & 2: SOFTWARE FUNCTIONS GUIDE
  // ==========================================================================
  buildFunctionsGuide() {
    this.newPage();
    this.sectionTitle(
      '1',
      'Présentation Générale & Architecture Technique',
      'Acquisition directe multi-sources, découpage géographique réel et conformité WMO GRIB2'
    );

    this.paragraph(
      "AvelBraz est une application dédiée à la navigation côtière et hauturière permettant de définir une zone maritime précise, de sélectionner parmi 46 modèles météorologiques, vagues et courants de référence mondiale, puis de générer un fichier binaire strictement conforme au standard WMO GRIB Edition 2 (.grb), directement exploitable dans les logiciels de navigation et de routage (qtVlm, OpenCPN, Adrena, TimeZero, Squid)."
    );

    this.subHeading('1.1 Principes clés du moteur AvelBraz');
    this.bullet(
      'Découpage géographique côté serveur (Anti-Globe / BBox Cropping) :',
      "Contrairement aux scripts qui téléchargent l'ensemble du globe (plusieurs dizaines de Mo), AvelBraz recadre chaque message GRIB2 en mémoire sur la zone demandée (Section 3 GDS : recalcul des bornes La1/La2/Lo1/Lo2, mailles Ni/Nj et balayage normalisé Scanning Mode 64). Un fichier côtier Bretagne ne pèse ainsi que quelques kilo-octets."
    );
    this.bullet(
      'Architecture Zero-OOM & Streaming :',
      "Les téléchargements vers NOAA (NOMADS/S3) et ECMWF Open Data utilisent des requêtes par plages d'octets (HTTP Range Requests via fichiers .idx / .index) pour ne récupérer que les variables demandées. Les buffers sont libérés immédiatement après encodage et les fichiers finaux sont servis en streaming pur (application/x-grib2)."
    );
    this.bullet(
      'Audit & Vérification binaire systématique :',
      "Avant livraison, chaque fichier est inspecté octet par octet : présence de l'en-tête 'GRIB' (Section 0), édition 2, longueur 64 bits exacte au byte près et terminaison '7777'."
    );

    this.sectionTitle(
      '2',
      'Description Complète des Fonctions du Logiciel',
      'Prise en main pas à pas de l\'interface cartographique et du panneau d\'acquisition'
    );

    this.subHeading('2.1 Barre de titre supérieure (SquidTitleBar)');
    this.bullet(
      'Format des coordonnées GPS (DM.3 / DD / DM.2 / DMS) :',
      'Un clic sur le bouton de format (ex. DM.3) fait défiler les 4 notations maritimes standards : Degrés Minutes décimales à 3 décimales (48°32.450\' N), 2 décimales (DM.2), Degrés Minutes Secondes (DMS) ou Degrés Décimaux (DD). La position du curseur sur la carte se met à jour en temps réel.'
    );
    this.bullet(
      'Bouton Manuel PDF :',
      'Télécharge directement le présent manuel utilisateur complet incluant les cartes de couverture des modèles.'
    );
    this.bullet(
      'Bouton À propos & Crédits :',
      'Affiche le statut Open Source du projet, les crédits complets de paternité et techniques, le téléchargement de AvelBraz.exe, les attributions légales Open Data (Météo-France, ECMWF, NOAA, DWD, Copernicus) et le disclaimer de sécurité maritime.'
    );
    this.bullet(
      'Bouton Réglages :',
      'Ouvre la fenêtre de configuration des identifiants API optionnels (Météo-France et Copernicus Marine) et du format GPS par défaut.'
    );

    this.subHeading('2.2 Carte Marine Interactive (Leaflet + OpenStreetMap / OpenSeaMap)');
    this.bullet(
      'Déplacement de la zone de téléchargement :',
      'Effectuez un clic gauche maintenu à l\'intérieur du rectangle cyan et faites-le glisser sur le plan d\'eau souhaité. Les coordonnées N/S/W/E se mettent à jour instantanément.'
    );
    this.bullet(
      'Tracé rapide d\'une nouvelle zone :',
      'Maintenez la touche Maj (Shift) + clic gauche glissé (ou clic droit glissé) n\'importe où sur la carte pour dessiner immédiatement un nouveau rectangle d\'acquisition.'
    );
    this.bullet(
      'Redimensionnement précis par les 4 poignées :',
      'Saisissez n\'importe quel sommet (NW, NE, SW, SE) du rectangle pour ajuster finement la latitude ou longitude de la boîte.'
    );
    this.bullet(
      'Emprise du modèle régional :',
      'Lorsqu\'un modèle régional est actif (ex. Arome 1km ou MARC Finistère 250m), un cadre en pointillés matérialise la couverture maximale disponible. Si votre boîte dépasse ce domaine, AvelBraz la recadre automatiquement à l\'intérieur des limites valides.'
    );

    this.subHeading('2.3 Panneau d\'Acquisition GRIB (Colonne de droite)');
    this.bullet(
      '1. Zone Géographique & Préréglages :',
      '6 boutons de zones rapides (Bretagne & Iroise, Manche & Solent, Golfe de Gascogne, Méditerranée Ouest, Atlantique Nord, Antilles / Caraïbes), 4 champs numériques directs (Lat Nord, Lat Sud, Lon Ouest, Lon Est), affichage automatique des dimensions en milles nautiques (NM) et degrés, et bouton Centrer pour recaler la caméra sur la sélection.'
    );
    this.bullet(
      '2. Filtrage du Catalogue (46 modèles) :',
      'Filtrez par catégorie principale (Tous, Atmosphérique/Vent, Vagues, Courant), par sous-type (Mondial, Régional, IA, Probabiliste) ou via le champ de recherche libre par nom, fournisseur, famille ou résolution.'
    );
    this.bullet(
      '3. Sélection des Paramètres Météorologiques :',
      'Cochez les couches utiles selon la catégorie : Vent 10m (U/V), Rafales (Gust), Pression MSL (Isobares), Température 2m, Humidité relative, Nébulosité, Précipitations (Atmosphérique) ; Hauteur significative Hs, Période et direction de houle, Vent associé (Vagues) ; Vitesse (kt) et Direction du courant, Température de surface (Courant).'
    );
    this.bullet(
      '4. Échéance, Pas de Temps & Estimation de Volume :',
      'Ajustez la durée en jours (jusqu\'au maxDays du modèle : 2j à 16j) et le pas horaire (1h, 2h, 3h, 6h ou 12h). AvelBraz calcule en direct le nombre de points de grille (Nx x Ny), le nombre de pas temporels et une estimation réaliste du poids final (en kB ou MB) tenant compte des couches vectorielles (U+V = 2 messages) et scalaires.'
    );
    this.bullet(
      '5. Bouton Télécharger le Fichier GRIB (.grb) :',
      'Lance l\'acquisition directe, affiche la progression étape par étape, déclenche le téléchargement navigateur du fichier .grb et ouvre automatiquement (option activable) la fenêtre d\'inspection binaire.'
    );

    this.sectionTitle(
      '3',
      'Vérification Binaire, Réglages API & Architecture REST',
      'Garantie de contenu avant navigation et connexion aux sources officielles'
    );

    this.subHeading('3.1 Fenêtre d\'Inspection du Fichier GRIB Téléchargé (GribInspectionModal)');
    this.paragraph(
      'À l\'issue de chaque téléchargement (et accessible à tout moment via le bouton "Inspecter le dernier GRIB"), AvelBraz analyse le fichier binaire généré sur disque et restitue un rapport certifié similaire aux meilleurs lecteurs de navigation :'
    );
    this.bullet('En-tête binaire & Tailles :', 'Nom du fichier, version WMO (GRIB Edition 2), taille exacte sur disque (MB / Ko) et taille décompressée en mémoire RAM.');
    this.bullet('Types de données & Altitudes :', 'Liste vérifiée des paramètres réellement présents dans le fichier (ex. Pression réduite à MSL, Vent U/V 10m, Rafales, Hauteur significative Hs) et leurs niveaux verticaux.');
    this.bullet('Dates UTC & Résolution :', 'Nombre exact d\'échéances (ex. 49 dates), première et dernière date UTC, résolution réelle en degrés et pas de temps effectif.');
    this.bullet('Zone de couverture binaire :', 'Bornes réelles La1/La2/Lo1/Lo2 extraites de la Section 3 du fichier GRIB2, prouvant visuellement l\'absence de dérive mondiale.');

    this.subHeading('3.2 Accès API Éditeurs & Sécurité Anti-Substitut (Modale Réglages)');
    this.bullet(
      'Sources Open Data libres sans aucune clé (30 modèles) :',
      'NOAA (GFS, GEFS, GEFS-AI, WW3, HRRR, NAM, RAP, RTOFS), ECMWF Open Data (IFS, AIFS, ENS), DWD (ICON Global & EU), Google GraphCast, NVIDIA FourCastNet, Huawei Pangu, HIRLAM/HARMONIE, LaMMA, WAM et IFREMER/MARC s\'acquièrent directement sans compte ni clé.'
    );
    this.bullet(
      'Météo-France Portail API (AROME, ARPEGE, MFWAM - 12 modèles) :',
      'Renseignez votre jeton API gratuit personnel (créé sur portail-api.meteofrance.fr) dans les Réglages. Si la clé est absente, AvelBraz bloque le téléchargement et vous alerte : aucun fichier de substitution n\'est généré.'
    );
    this.bullet(
      'Copernicus Marine Service (MERCATOR, MyOcean - 4 modèles) :',
      'Renseignez votre nom d\'utilisateur et mot de passe gratuits (marine.copernicus.eu) dans les Réglages. Sans identifiants valides, le téléchargement est bloqué avec avertissement afin de ne jamais fournir une donnée trompeuse en mer.'
    );

    this.subHeading('3.3 Points d\'accès API REST (Backend Express)');
    this.bullet('GET /api/health :', 'Retourne l\'état du moteur GRIB2 et le nombre de modèles actifs en JSON.');
    this.bullet('GET /api/models :', 'Retourne le catalogue complet structuré des 46 modèles en JSON.');
    this.bullet('POST /api/fetch-grib :', 'Déclenche l\'acquisition, le découpage BBox et retourne les métadonnées d\'inspection binaire + URL de téléchargement.');
    this.bullet('GET /api/download-grib/:filename :', 'Streame le fichier binaire pur (Content-Type: application/x-grib2, Accept-Ranges: bytes).');

    this.subHeading('3.4 Guide d\'Installation & Utilisation de l\'Exécutable AvelBraz.exe');
    this.paragraph(
      'AvelBraz est un projet Open Source distribué sous forme d\'un exécutable autonome Windows natif (AvelBraz.exe), conçu pour être partagé librement et exécuté instantanément sur n\'importe quel PC sans installation complexe. Par sécurité, aucune clé API n\'est enregistrée dans l\'exécutable partagé.'
    );
    this.bullet(
      'Où trouver le fichier AvelBraz.exe ? :',
      'L\'exécutable compilé est téléchargeable depuis le bouton "À propos & Crédits" de l\'application web (ou dans public/bin/AvelBraz.exe). Vous pouvez le copier librement sur une clé USB ou le partager sur un forum maritime avec le présent manuel PDF.'
    );
    this.bullet(
      'Comment l\'installer et le lancer ? :',
      'Aucune installation dans le registre Windows n\'est requise. Placez simplement AvelBraz.exe dans un dossier de votre choix (par exemple sur le Bureau ou dans C:\\AvelBraz). Double-cliquez sur l\'icône du logiciel pour le démarrer.'
    );
    this.bullet(
      'Fonctionnement technique & Sécurité :',
      'Au lancement, AvelBraz.exe déploie un serveur local sécurisé (port 3000) et ouvre l\'interface graphique dans votre navigateur par défaut. Vos clés API personnelles restent stockées localement sur votre seul ordinateur (navigateur) et ne sont jamais partagées.'
    );
    this.bullet(
      'Fermeture du logiciel :',
      'Pour quitter AvelBraz, il suffit de fermer la fenêtre de la console noire ouverte en arrière-plan ou de presser Ctrl+C dans cette fenêtre.'
    );
  }

  // ==========================================================================
  // SECTION 4: GEOGRAPHIC COVERAGE MAPS (5 PLATES)
  // ==========================================================================
  buildCoverageMaps() {
    this.newPage();
    this.sectionTitle(
      '4',
      'Cartes de Couverture Géographique des Modèles',
      'Représentation vectorielle exacte des domaines régionaux et de la couverture mondiale'
    );

    // --- PLATE 1: GLOBAL ---
    this.subHeading('4.1 Planisphère : Modèles Mondiaux (16 modèles) & Grands Bassins Régionaux');
    this.paragraph(
      'Seize modèles du catalogue couvrent l\'ensemble du globe terrestre (85°S à 85°N, 180°W à 180°E) : les modèles synoptiques de référence (ECMWF IFS 22km, GFS 22/45/90km, ARPEGE 22km, ICON Global 18km), les systèmes probabilistes (ECMWF-ENS, GEFS), les 5 modèles IA (AIFS, GraphCast, FourCastNet, Pangu-Weather, GEFS-AI), les vagues globales (WW3, MFWAM ECMWF) et les courants mondiaux (RTOFS, MERCATOR).'
    );

    this.ensureSpace(265);
    drawGeoMap(this.doc, this.geo50, {
      x: MARGIN + 22,
      y: this.y,
      w: CONTENT_W - 24,
      h: 235,
      view: { latMin: -65, latMax: 80, lonMin: -180, lonMax: 180 },
      gridStepDeg: 30,
      overlays: [
        { label: 'ARPEGE 9km / MFWAM', color: '#b45309', bounds: { latMin: 20, latMax: 72, lonMin: -32, lonMax: 42 }, labelCorner: 'tl' },
        { label: 'ICON EU 5.5km', color: '#65a30d', bounds: { latMin: 29.5, latMax: 70.5, lonMin: -23.5, lonMax: 45 }, dashed: true, labelCorner: 'br' },
        { label: 'NAM 9km', color: '#f97316', bounds: { latMin: 12, latMax: 60, lonMin: -135, lonMax: -60 }, labelCorner: 'tl' },
        { label: 'Arome Antil', color: '#0d9488', bounds: { latMin: 10.4, latMax: 22.45, lonMin: -67.8, lonMax: -52.2 }, labelCorner: 'br' },
        { label: 'Arome Guyane', color: '#14b8a6', bounds: { latMin: 1.5, latMax: 8.5, lonMin: -56.5, lonMax: -49.5 }, labelCorner: 'br' },
        { label: 'Arome Indien 2km', color: '#06b6d4', bounds: { latMin: -25.9, latMax: -7.25, lonMin: 32.75, lonMax: 67.6 }, labelCorner: 'br' },
        { label: 'Ncaled', color: '#0284c7', bounds: { latMin: -24, latMax: -18, lonMin: 161, lonMax: 170 }, labelCorner: 'tl' },
        { label: 'Arome Polyn.', color: '#2563eb', bounds: { latMin: -28, latMax: -7, lonMin: -155, lonMax: -134 }, labelCorner: 'br' },
      ],
    });
    this.y += 252;

    this.infoBox(
      'Modèles à Couverture Mondiale Complète (16 modèles)',
      'Atmosphère IA : ECMWF AIFS (22km), Google GraphCast (28km), NVIDIA FourCastNet (28km), Huawei Pangu-Weather (28km), NOAA GEFS-AI (45km). | Atmosphère Numérique : ARPEGE 22km, ECMWF IFS (22km), ECMWF-ENS (22km), NOAA GFS (22 / 45 / 90km), NOAA GEFS (45km), ICON Global (18km). | Vagues : WW3 NOAA (50km), MFWAM ECMWF (7.5km). | Courants : RTOFS NOAA (8km), MERCATOR (9km).'
    );

    // --- PLATE 2: EUROPE & MEDITERRANEAN ---
    this.newPage();
    this.subHeading('4.2 Europe, Atlantique Nord-Est & Méditerranée (Modèles Synoptiques & Bassins)');
    this.paragraph(
      'Emprises régionales européennes à moyenne et haute résolution (atmosphère, vagues et courants Copernicus/Mercator) sur la zone 18°N - 74°N / 35°W - 47°E.'
    );

    this.ensureSpace(340);
    drawGeoMap(this.doc, this.geo10, {
      x: MARGIN + 22,
      y: this.y,
      w: CONTENT_W - 24,
      h: 315,
      view: { latMin: 18, latMax: 74, lonMin: -35, lonMax: 47 },
      gridStepDeg: 10,
      geoLabels: [
        { text: 'FRANCE', lat: 46.8, lon: 2.3, size: 7.5, color: '#334155' },
        { text: 'Atlantique NE', lat: 46.5, lon: -20.5, size: 7, italic: true, color: '#0369a1' },
        { text: 'Méditerranée', lat: 36.2, lon: 16.0, size: 7, italic: true, color: '#0369a1' },
      ],
      overlays: [
        { label: 'Arpege 9km / MFWAM 9km', color: '#b45309', bounds: { latMin: 20, latMax: 72, lonMin: -32, lonMax: 42 }, labelCorner: 'tl' },
        { label: 'ICON EU 5.5km', color: '#65a30d', bounds: { latMin: 29.5, latMax: 70.5, lonMin: -23.5, lonMax: 45 }, dashed: true, labelCorner: 'tr' },
        { label: 'Harmonie 3km', color: '#10b981', bounds: { latMin: 36, latMax: 62, lonMin: -15, lonMax: 20 }, labelCorner: 'tl' },
        { label: 'MERCATOR SM 3km', color: '#075985', bounds: { latMin: 35, latMax: 60, lonMin: -15, lonMax: 12 }, dashed: true, labelCorner: 'tr' },
        { label: 'Arome Europe 2km', color: '#059669', bounds: { latMin: 38, latMax: 55, lonMin: -12, lonMax: 16 }, labelCorner: 'tl', dy: 2 },
        { label: 'MyOcean IBI 2.5km', color: '#0284c7', bounds: { latMin: 26, latMax: 56, lonMin: -19, lonMax: 5 }, labelCorner: 'bl' },
        { label: 'MARC Atl. NE 2km', color: '#a21caf', bounds: { latMin: 40, latMax: 55, lonMin: -12, lonMax: 2 }, labelCorner: 'bl', dy: 2 },
        { label: 'WAM 4km & MyOcean Med 4km', color: '#e11d48', bounds: { latMin: 30, latMax: 46, lonMin: -10, lonMax: 36.5 }, labelCorner: 'br' },
        { label: 'LAMMA 4.5km', color: '#0891b2', bounds: { latMin: 36, latMax: 46, lonMin: 0, lonMax: 17 }, labelCorner: 'tr', dy: 2 },
        { label: 'Arome 1km / MFWAM 2km', color: '#047857', bounds: { latMin: 41, latMax: 51.5, lonMin: -6, lonMax: 10.5 }, labelCorner: 'tr', dy: 2 },
      ],
    });
    this.y += 332;

    this.drawLegend(
      [
        { label: 'Arpege / MFWAM 9km', color: '#b45309', extra: '(20-72N, -32-42E)' },
        { label: 'ICON EU 5.5km', color: '#65a30d', extra: '(29.5-70.5N, -23.5-45E)' },
        { label: 'Harmonie 3km', color: '#10b981', extra: '(36-62N, -15-20E)' },
        { label: 'Arome Europe 2km', color: '#059669', extra: '(38-55N, -12-16E)' },
        { label: 'Arome 1km / MFWAM 2km', color: '#047857', extra: '(41-51.5N, -6-10.5E)' },
        { label: 'MyOcean IBI 2.5km', color: '#0284c7', extra: '(26-56N, -19-5E)' },
        { label: 'MERCATOR SM 3km', color: '#075985', extra: '(35-60N, -15-12E)' },
        { label: 'MARC Atl. NE 2km', color: '#a21caf', extra: '(40-55N, -12-2E)' },
        { label: 'WAM 4km / MyOcean Med', color: '#e11d48', extra: '(30-46N, -10-36.5E)' },
        { label: 'LAMMA 4.5km', color: '#0891b2', extra: '(36-46N, 0-17E)' },
      ],
      2
    );

    // --- PLATE 3: FRANCE COASTAL / MARC 250m & LAMMA 1km ---
    this.newPage();
    this.subHeading('4.3 Côtes Françaises, Manche & Gascogne (Ultra-Haute Résolution IFREMER MARC, Arome & LaMMA)');
    this.paragraph(
      'Zoom haute définition (1:10m) sur les domaines côtiers français de 250 m à 1 km de résolution pour le routage fin, les raz de marée et la mer du vent (40.5°N - 52.5°N / 10.5°W - 14°E).'
    );

    this.ensureSpace(345);
    drawGeoMap(this.doc, this.geo10, {
      x: MARGIN + 22,
      y: this.y,
      w: CONTENT_W - 24,
      h: 320,
      view: { latMin: 40.5, latMax: 52.5, lonMin: -10.5, lonMax: 14.0 },
      gridStepDeg: 2,
      geoLabels: [
        { text: 'FRANCE', lat: 46.6, lon: 2.5, size: 9, color: '#334155' },
        { text: 'Manche', lat: 50.1, lon: -2.0, size: 7, italic: true, color: '#0369a1' },
        { text: 'Golfe de Gascogne', lat: 45.2, lon: -4.8, size: 7.5, italic: true, color: '#0369a1' },
        { text: 'Corse', lat: 42.1, lon: 9.0, size: 6.5, color: '#334155' },
      ],
      overlays: [
        { label: 'Arome 1km / MFWAM Arome 2km', color: '#059669', bounds: { latMin: 41.0, latMax: 51.5, lonMin: -6.0, lonMax: 10.5 }, labelCorner: 'tr' },
        { label: 'MARC Manche-Gascogne 700m', color: '#d946ef', bounds: { latMin: 43.0, latMax: 51.5, lonMin: -7.5, lonMax: 2.0 }, dashed: true, labelCorner: 'tl' },
        { label: 'MARC Finistere 250m', color: '#a855f7', bounds: { latMin: 47.7, latMax: 48.9, lonMin: -5.3, lonMax: -4.0 }, labelCorner: 'tl', dx: -44, dy: -2 },
        { label: 'MARC Sud Bretagne 250m', color: '#9333ea', bounds: { latMin: 47.1, latMax: 47.9, lonMin: -3.8, lonMax: -2.0 }, labelCorner: 'bl', dy: 12 },
        { label: 'MARC Manche W 250m', color: '#7e22ce', bounds: { latMin: 48.4, latMax: 49.9, lonMin: -3.2, lonMax: -1.2 }, labelCorner: 'tl', dx: -44, dy: -12 },
        { label: 'MARC Manche E 250m', color: '#6b21a8', bounds: { latMin: 49.2, latMax: 51.1, lonMin: -0.5, lonMax: 2.1 }, labelCorner: 'tr', dx: 48 },
        { label: 'MARC Aquitaine 250m', color: '#c026d3', bounds: { latMin: 43.3, latMax: 45.7, lonMin: -2.1, lonMax: -1.0 }, labelCorner: 'bl', dx: -40 },
        { label: 'LAMMA 1km (Corse / Ligure)', color: '#06b6d4', bounds: { latMin: 41.0, latMax: 45.0, lonMin: 8.0, lonMax: 13.0 }, labelCorner: 'tr' },
      ],
    });
    this.y += 338;

    this.drawLegend(
      [
        { label: 'Arome 1km / MFWAM 2km', color: '#059669', extra: '(France & approches)' },
        { label: 'MARC Manche-Gasc. 700m', color: '#d946ef', extra: '(43-51.5N, -7.5-2E)' },
        { label: 'MARC Finistere 250m', color: '#a855f7', extra: '(Iroise / Four / Sein)' },
        { label: 'MARC Sud Bretagne 250m', color: '#9333ea', extra: '(Quiberon / Loire)' },
        { label: 'MARC Manche W 250m', color: '#7e22ce', extra: '(Raz Blanchard / St-Malo)' },
        { label: 'MARC Manche E 250m', color: '#6b21a8', extra: '(Baie de Seine / Calais)' },
        { label: 'MARC Aquitaine 250m', color: '#c026d3', extra: '(Arcachon / Gironde)' },
        { label: 'LAMMA 1km', color: '#06b6d4', extra: '(Corse / Toscane / Ligure)' },
      ],
      2
    );

    // --- PLATE 4: OVERSEAS FRANCE (5 MAPS) ---
    this.newPage();
    this.subHeading('4.4 Outre-Mer Français (DROM-COM) : Modèles AROME 2 km dédiés');
    this.paragraph(
      'Cinq domaines AROME 2 km couvrent les bassins ultramarins avec prise en compte des effets de relief insulaires, alizés et dévents côtiers.'
    );

    const domMaps: Array<{
      title: string;
      view: SquidBoundingBox;
      bounds: SquidBoundingBox;
      color: string;
      step: number;
      label: string;
    }> = [
      {
        title: 'Antilles (Guadeloupe / Martinique / St-Martin)',
        view: { latMin: 8, latMax: 25, lonMin: -70, lonMax: -50 },
        bounds: { latMin: 10.4, latMax: 22.45, lonMin: -67.8, lonMax: -52.2 },
        color: '#0d9488',
        step: 5,
        label: 'Arome Antil 2km',
      },
      {
        title: 'Guyane & Plateau des Guyanes',
        view: { latMin: -1, latMax: 11, lonMin: -59, lonMax: -47 },
        bounds: { latMin: 1.5, latMax: 8.5, lonMin: -56.5, lonMax: -49.5 },
        color: '#14b8a6',
        step: 3,
        label: 'Arome Guyane 2km',
      },
      {
        title: 'Océan Indien (La Réunion / Mayotte / Madagascar)',
        view: { latMin: -29, latMax: -4, lonMin: 30, lonMax: 71 },
        bounds: { latMin: -25.9, latMax: -7.25, lonMin: 32.75, lonMax: 67.6 },
        color: '#06b6d4',
        step: 10,
        label: 'Arome Indien 2km',
      },
      {
        title: 'Nouvelle-Calédonie & Mer de Corail',
        view: { latMin: -27, latMax: -15, lonMin: 157, lonMax: 174 },
        bounds: { latMin: -24.0, latMax: -18.0, lonMin: 161.0, lonMax: 170.0 },
        color: '#0284c7',
        step: 4,
        label: 'Arome Ncaled 2km',
      },
    ];

    const halfW = (CONTENT_W - 44) / 2;
    const subH = 152;
    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const mx = MARGIN + 22 + col * (halfW + 24);
      const my = this.y + row * (subH + 26);
      const dm = domMaps[i];
      drawGeoMap(this.doc, this.geo10, {
        x: mx,
        y: my,
        w: halfW,
        h: subH,
        view: dm.view,
        gridStepDeg: dm.step,
        title: dm.title,
        overlays: [{ label: dm.label, color: dm.color, bounds: dm.bounds, labelCorner: 'tl' }],
      });
    }
    this.y += (subH + 26) * 2 + 6;

    // 5th map: French Polynesia centered wide below
    drawGeoMap(this.doc, this.geo10, {
      x: MARGIN + 22,
      y: this.y,
      w: CONTENT_W - 24,
      h: 155,
      view: { latMin: -31, latMax: -3, lonMin: -160, lonMax: -130 },
      gridStepDeg: 5,
      title: 'Polynésie Française (Archipels de la Société, Tuamotu & Marquises)',
      geoLabels: [
        { text: 'Tahiti / Société', lat: -17.6, lon: -149.4, size: 6.5, color: '#334155' },
        { text: 'Tuamotu', lat: -16.5, lon: -143.0, size: 6.5, italic: true, color: '#0369a1' },
        { text: 'Marquises', lat: -9.2, lon: -139.5, size: 6.5, color: '#334155' },
      ],
      overlays: [
        {
          label: 'Arome Polyn. 2km',
          color: '#2563eb',
          bounds: { latMin: -28.0, latMax: -7.0, lonMin: -155.0, lonMax: -134.0 },
          labelCorner: 'tl',
        },
      ],
    });
    this.y += 172;

    // --- PLATE 5: NORTH AMERICA NOAA ---
    this.newPage();
    this.subHeading('4.5 Amérique du Nord, Golfe du Mexique & Côtes US/Canada (NOAA)');
    this.paragraph(
      'Couverture des modèles méso-échelle et convectifs haute résolution de la NOAA pour les côtes atlantiques, pacifiques et le Golfe du Mexique.'
    );

    this.ensureSpace(330);
    drawGeoMap(this.doc, this.geo50, {
      x: MARGIN + 22,
      y: this.y,
      w: CONTENT_W - 24,
      h: 295,
      view: { latMin: 8, latMax: 63, lonMin: -140, lonMax: -55 },
      gridStepDeg: 10,
      overlays: [
        { label: 'NAM 9km', color: '#f97316', bounds: { latMin: 12.0, latMax: 60.0, lonMin: -135.0, lonMax: -60.0 }, labelCorner: 'tl' },
        { label: 'RAP 12km', color: '#f59e0b', bounds: { latMin: 16.0, latMax: 58.0, lonMin: -130.0, lonMax: -65.0 }, dashed: true, labelCorner: 'tr' },
        { label: 'HRRR 3km', color: '#ef4444', bounds: { latMin: 21.0, latMax: 52.5, lonMin: -126.0, lonMax: -66.0 }, labelCorner: 'bl' },
        { label: 'NAM Nest CONUS 4.5km', color: '#ea580c', bounds: { latMin: 21.0, latMax: 52.0, lonMin: -126.0, lonMax: -66.0 }, dashed: true, labelCorner: 'br' },
      ],
    });
    this.y += 314;

    this.drawLegend(
      [
        { label: 'NAM 9km', color: '#f97316', extra: '(12-60N, 135-60W, 3j)' },
        { label: 'RAP 12km', color: '#f59e0b', extra: '(16-58N, 130-65W, 2j)' },
        { label: 'HRRR 3km', color: '#ef4444', extra: '(21-52.5N, 126-66W, 2j)' },
        { label: 'NAM Nest CONUS 4.5km', color: '#ea580c', extra: '(21-52N, 126-66W, 3j)' },
      ],
      2
    );
  }

  // ==========================================================================
  // SECTION 5: COMPLETE 46-MODEL CATALOG CARDS
  // ==========================================================================
  buildModelsCatalog() {
    this.newPage();
    this.sectionTitle(
      '5',
      `Catalogue Complet des ${SQUID_MODELS.length} Modèles Météo & Océanographiques`,
      'Spécifications techniques détaillées : résolution, échéances, variables et emprises exactes'
    );

    const groups: Array<{ title: string; models: SquidModel[] }> = [
      {
        title: '5.1 Modèles Atmosphériques (Vent, Rafales, Pression, Température, Pluie)',
        models: SQUID_MODELS.filter((m) => m.category === 'Atmosphérique'),
      },
      {
        title: '5.2 Modèles de Vagues & État de la Mer (Houle, Mer du vent, Période)',
        models: SQUID_MODELS.filter((m) => m.category === 'Vagues'),
      },
      {
        title: '5.3 Modèles de Courants Océaniques & Côtiers (Vitesse, Direction, SST)',
        models: SQUID_MODELS.filter((m) => m.category === 'Courant'),
      },
    ];

    for (const grp of groups) {
      this.subHeading(`${grp.title} (${grp.models.length} modèles)`);
      for (const m of grp.models) {
        this.renderModelCard(m);
      }
    }
  }

  renderModelCard(m: SquidModel) {
    const d = this.doc;
    const varsText = m.variables.map((v) => VAR_LABELS[v] || v).join(', ');
    const boundsText = fmtBounds(m.bounds);
    const stepsText = m.timeSteps.map((s) => `${s}h`).join(', ');

    let accessNote = 'Accès libre direct Open Data (sans clé API)';
    if (m.provider === 'Météo-France') {
      accessNote = 'Portail API Météo-France (Jeton gratuit personnel requis dans Réglages - bloqué si absent)';
    } else if (m.provider === 'Copernicus Marine') {
      accessNote = 'Copernicus Marine Service (Compte gratuit personnel requis dans Réglages - bloqué si absent)';
    }

    const varText = txt(`Variables : ${varsText}  |  Accès : ${accessNote}`);
    d.font('Sans').fontSize(7.7);
    const varH = d.heightOfString(varText, { width: CONTENT_W - 22, lineGap: 1.2 });

    d.font('Sans').fontSize(8.2);
    const descH = d.heightOfString(txt(m.description), { width: CONTENT_W - 22, lineGap: 1.5 });
    const varYOffset = 32;
    const descYOffset = varYOffset + varH + 4;
    const cardH = descYOffset + descH + 7;
    this.ensureSpace(cardH + 6);

    const cardY = this.y;
    d.roundedRect(MARGIN, cardY, CONTENT_W, cardH, 4).fillAndStroke('#ffffff', C.slate300);
    d.rect(MARGIN, cardY, 5, cardH).fill(m.color || C.cyan);

    // Line 1: Model Name + ID + Badges
    d.font('Sans-Bold')
      .fontSize(9.5)
      .fillColor(C.navy)
      .text(txt(`${m.name}`), MARGIN + 12, cardY + 6, { continued: true })
      .font('Sans')
      .fontSize(8)
      .fillColor(C.slate500)
      .text(txt(`  [${m.id}]`));

    d.font('Sans-Bold')
      .fontSize(7.8)
      .fillColor(C.cyan)
      .text(
        txt(`${m.provider}  |  ${m.modelType}  |  ${m.resolution} (${m.resolutionDeg}°)`),
        MARGIN + 12,
        cardY + 7,
        { width: CONTENT_W - 20, align: 'right', lineBreak: false }
      );

    // Line 2: Horizon, Steps & Coverage
    d.font('Sans-Bold')
      .fontSize(7.8)
      .fillColor(C.slate700)
      .text(
        txt(`Échéance max : ${m.maxDays}j (défaut ${m.defaultDays}j)  |  Pas : ${stepsText} (défaut ${m.defaultStep}h)  |  Zone : ${boundsText}`),
        MARGIN + 12,
        cardY + 20,
        { width: CONTENT_W - 22, lineBreak: false }
      );

    // Line 3: Variables & Access (dynamic height so never overlaps Description)
    d.font('Sans')
      .fontSize(7.7)
      .fillColor(C.slate500)
      .text(varText, MARGIN + 12, cardY + varYOffset, {
        width: CONTENT_W - 22,
        lineGap: 1.2,
      });

    // Line 4: Description
    d.font('Sans')
      .fontSize(8.2)
      .fillColor(C.slate700)
      .text(txt(m.description), MARGIN + 12, cardY + descYOffset, {
        width: CONTENT_W - 22,
        lineGap: 1.5,
      });

    this.y = cardY + cardH + 6;
  }

  // ==========================================================================
  // SECTION 6: OPEN SOURCE STATUS, CREDITS, LEGAL NOTICES & MARITIME DISCLAIMER
  // ==========================================================================
  buildLegalSection() {
    this.newPage();
    this.sectionTitle(
      '6',
      'Projet Open Source, Crédits, Licences & Sécurité Maritime',
      'Statut Open Source, paternité du logiciel, crédits techniques et responsabilité du chef de bord'
    );

    this.subHeading('6.1 Projet Open Source, Paternité & Crédits');
    this.infoBox(
      'PROJET OPEN SOURCE — LOGICIEL LIBRE ET TRANSPARENT',
      "AvelBraz est un projet Open Source communautaire dédié aux marins et à la préparation météo. Le logiciel et l'exécutable autonome AvelBraz.exe peuvent être partagés librement. Par transparence et sécurité, aucune télémétrie ni aucune clé API personnelle n'est enregistrée dans le code ou les binaires distribués.",
      'cyan'
    );
    this.paragraph(
      "Le logiciel AvelBraz (moteur d'acquisition, de découpage géographique binaire et de normalisation au standard WMO GRIB Edition 2) a été conçu, architecturé et développé par Théophile Boniface, avec l'assistance algorithmique de Google AI Studio (Gemini 4 Hydrogen)."
    );
    this.bullet(
      'Crédits cartographiques & géodonnées :',
      'OpenStreetMap & OpenSeaMap (© contributeurs OpenStreetMap, données cartographiques libres ODbL), Leaflet et World Atlas / Natural Earth (contours vectoriels côtiers).'
    );
    this.bullet(
      'Crédits logiciels & briques Open Source :',
      'Node.js / Bun runtime, Express, React, Vite, Tailwind CSS et PDFKit pour la génération documentaire.'
    );

    this.subHeading('6.2 Attribution des Licences Open Data');
    this.paragraph(
      'Les données météorologiques et océanographiques traitées par AvelBraz proviennent des organismes officiels suivants, dans le strict respect de leurs licences respectives :'
    );
    this.bullet(
      'Météo-France (AROME, ARPEGE, MFWAM) :',
      'Données publiques mises à disposition sous Licence Ouverte 2.0 (Etalab) via le Portail API Météo-France.'
    );
    this.bullet(
      'ECMWF - Centre Européen pour les Prévisions Météorologiques à Moyen Terme (IFS Open Data, AIFS, ENS) :',
      'Données ouvertes diffusées sous licence Creative Commons Attribution 4.0 (CC BY 4.0) - © ECMWF.'
    );
    this.bullet(
      'NOAA - National Oceanic and Atmospheric Administration (GFS, GEFS, WaveWatch III, HRRR, NAM, RAP, RTOFS) :',
      'Données gouvernementales des États-Unis placées dans le Domaine public US (US Government Work / Open Data).'
    );
    this.bullet(
      'DWD - Deutscher Wetterdienst (ICON Global, ICON-EU) :',
      'Données météorologiques ouvertes distribuées via le programme DWD Open Data (mention source : Deutscher Wetterdienst).'
    );
    this.bullet(
      'Copernicus Marine Service / Mercator Ocean International (MERCATOR, MyOcean IBI / Med) :',
      'Généré à partir des informations du E.U. Copernicus Marine Service (© Union européenne / Mercator Ocean International).'
    );
    this.bullet(
      'IFREMER / MARC, HIRLAM/ALADIN & Consorzio LaMMA :',
      'Données côtières et régionales exploitées conformément aux conditions Open Data des instituts producteurs.'
    );

    this.subHeading('6.3 Disclaimer de Sécurité Maritime');
    this.infoBox(
      'AVERTISSEMENT STRICT DE SÉCURITÉ EN MER — À LIRE IMPÉRATIVEMENT',
      "1. Caractère strictement informatif : Les fichiers GRIB générés par AvelBraz sont issus de sorties brutes de modèles numériques de prévision météorologique et océanographique, fournies sans expertise humaine préalable ni garantie d'exactitude, d'exhaustivité ou de disponibilité continue.\n\n" +
        "2. Décharge de responsabilité : L'auteur (Théophile Boniface) et les contributeurs du projet Open Source déclinent toute responsabilité en cas de dommage matériel, avarie, perte, blessure ou sinistre maritime résultant directement ou indirectement de l'utilisation ou de l'interprétation des données téléchargées via AvelBraz.\n\n" +
        "3. Interdiction de la source unique & Primauté absolue : En navigation côtière comme hauturière, le marin ne doit JAMAIS se fier à une source unique ni à un seul modèle numérique. Le sens marin du chef de bord, l'observation directe du plan d'eau ainsi que les bulletins météo officiels (NAVTEX, VHF, BMS) priment toujours en toute circonstance.",
      'amber'
    );
  }

  // ==========================================================================
  // STAMP HEADERS & FOOTERS ON BUFFERED PAGES
  // ==========================================================================
  finalize(outPaths: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const range = this.doc.bufferedPageRange();
      const total = range.count;

      for (let i = 0; i < total; i++) {
        this.doc.switchToPage(range.start + i);
        // Skip header/footer on page 1 (Cover)
        if (i === 0) continue;

        this.doc
          .font('Sans-Bold')
          .fontSize(7.5)
          .fillColor(C.slate500)
          .text('AvelBraz v2.0  |  Manuel Utilisateur & Couverture des 46 Modèles', MARGIN, 22, {
            width: CONTENT_W - 100,
            lineBreak: false,
          });
        this.doc
          .font('Sans')
          .fontSize(7.5)
          .fillColor(C.cyan)
          .text('WMO GRIB Edition 2', MARGIN, 22, {
            width: CONTENT_W,
            align: 'right',
            lineBreak: false,
          });
        this.doc
          .moveTo(MARGIN, 34)
          .lineTo(MARGIN + CONTENT_W, 34)
          .lineWidth(0.5)
          .strokeColor(C.slate300)
          .stroke();

        // Footer
        this.doc
          .moveTo(MARGIN, PAGE_H - 38)
          .lineTo(MARGIN + CONTENT_W, PAGE_H - 38)
          .lineWidth(0.5)
          .strokeColor(C.slate300)
          .stroke();
        this.doc
          .font('Sans')
          .fontSize(7.5)
          .fillColor(C.slate500)
          .text(
            txt('Projet Open Source  |  © Théophile Boniface (assistance Google AI Studio)  |  Usage informatif uniquement'),
            MARGIN,
            PAGE_H - 31,
            { width: CONTENT_W - 70, lineBreak: false }
          );
        this.doc
          .font('Sans-Bold')
          .fontSize(7.5)
          .fillColor(C.navy)
          .text(`Page ${i + 1} / ${total}`, MARGIN, PAGE_H - 31, {
            width: CONTENT_W,
            align: 'right',
            lineBreak: false,
          });
      }

      const primaryOut = outPaths[0];
      fs.mkdirSync(path.dirname(primaryOut), { recursive: true });
      const stream = fs.createWriteStream(primaryOut);
      stream.on('finish', () => {
        for (let k = 1; k < outPaths.length; k++) {
          fs.mkdirSync(path.dirname(outPaths[k]), { recursive: true });
          fs.copyFileSync(primaryOut, outPaths[k]);
        }
        resolve();
      });
      stream.on('error', reject);
      this.doc.pipe(stream);
      this.doc.end();
    });
  }
}

async function main() {
  console.log('[Manual PDF] Loading 50m & 10m vector country/coastline geometry...');
  const geo50 = loadCountriesGeo('50m');
  const geo10 = loadCountriesGeo('10m');
  const builder = new ManualBuilder(geo50, geo10);

  console.log('[Manual PDF] Building Cover Page...');
  builder.buildCoverPage();

  console.log('[Manual PDF] Building Software Functions Guide...');
  builder.buildFunctionsGuide();

  console.log('[Manual PDF] Rendering 5 Vector Coverage Maps...');
  builder.buildCoverageMaps();

  console.log(`[Manual PDF] Rendering ${SQUID_MODELS.length} Model Technical Cards...`);
  builder.buildModelsCatalog();

  console.log('[Manual PDF] Building Legal Notices & Maritime Disclaimer...');
  builder.buildLegalSection();

  const publicPdf = path.resolve(process.cwd(), 'public/docs/AvelBraz_Manuel_Utilisateur.pdf');
  const rootPdf = path.resolve(process.cwd(), 'AvelBraz_Manuel_Utilisateur.pdf');

  await builder.finalize([publicPdf, rootPdf]);

  const stat = fs.statSync(publicPdf);
  console.log(`[Manual PDF] Generated successfully: ${publicPdf} (${(stat.size / 1024).toFixed(1)} KB)`);
  console.log(`[Manual PDF] Root copy saved: ${rootPdf}`);
}

main().catch((err) => {
  console.error('[Manual PDF] Fatal error:', err);
  process.exit(1);
});
