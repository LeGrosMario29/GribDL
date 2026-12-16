import React, { useState } from 'react';
import {
  X,
  Scale,
  Award,
  AlertTriangle,
  Database,
  FileText,
  Download,
  ShieldAlert,
  Anchor,
  Loader2,
  Laptop,
  Code2,
} from 'lucide-react';

interface AboutLegalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutLegalModal: React.FC<AboutLegalModalProps> = ({ isOpen, onClose }) => {
  const [exeDownloading, setExeDownloading] = useState(false);
  const [exeError, setExeError] = useState<string | null>(null);

  if (!isOpen) return null;

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    }, 1500);
  };

  const handleDownloadExe = async () => {
    if (exeDownloading) return;
    setExeDownloading(true);
    setExeError(null);
    try {
      const metaRes = await fetch(`/api/download-exe/meta?ts=${Date.now()}`, { cache: 'no-store' });
      if (!metaRes.ok) {
        throw new Error(`Exécutable indisponible (HTTP ${metaRes.status})`);
      }
      const meta = await metaRes.json();
      const totalSize = Number(meta.size);
      const filename = meta.filename || 'AvelBraz.exe';
      if (!Number.isFinite(totalSize) || totalSize < 1024) {
        throw new Error('Taille exécutable invalide');
      }

      const chunkSize = 8 * 1024 * 1024;
      const chunks: ArrayBuffer[] = [];
      for (let start = 0; start < totalSize; start += chunkSize) {
        const end = Math.min(totalSize - 1, start + chunkSize - 1);
        const chunkRes = await fetch('/api/download-exe', {
          headers: { Range: `bytes=${start}-${end}` },
          cache: 'no-store',
        });
        if (!chunkRes.ok && chunkRes.status !== 206) {
          throw new Error(`Erreur flux binaire (HTTP ${chunkRes.status})`);
        }
        const buf = await chunkRes.arrayBuffer();
        if (start === 0) {
          const head = new Uint8Array(buf.slice(0, 2));
          if (head[0] !== 0x4d || head[1] !== 0x5a) {
            throw new Error('Signature Windows PE (MZ) invalide.');
          }
        }
        chunks.push(buf);
      }

      const blob = new Blob(chunks, { type: 'application/vnd.microsoft.portable-executable' });
      triggerBlobDownload(blob, filename);
    } catch (err: any) {
      setExeError(err?.message || 'Erreur téléchargement .exe');
      setTimeout(() => setExeError(null), 4000);
    } finally {
      setExeDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 select-none">
      <div className="w-full max-w-2xl bg-[#0f141f] border border-[#26334d] text-slate-100 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1e2638] bg-[#0c1018] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                À propos d'AvelBraz · Crédits, Open Source &amp; Mentions Légales
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                Projet Open Source · Acquisition et découpage WMO GRIB Edition 2
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-[#182030] hover:bg-[#222c42] text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs leading-relaxed">
          {/* 0. Standalone Desktop App (.exe) download */}
          <section className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/50 to-[#141b27] border border-emerald-500/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-emerald-300 text-xs uppercase tracking-wider flex items-center gap-2">
                <Laptop className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Version Bureau Autonome (AvelBraz.exe)</span>
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-900/60 border border-emerald-600/50 text-emerald-200">
                Windows 64-bit · Open Source
              </span>
            </div>

            <p className="text-slate-300 text-[11px]">
              Vous pouvez télécharger et exécuter AvelBraz comme un logiciel indépendant sur votre PC (ordinateur de bord, portable ou station fixe). L'exécutable <code className="text-cyan-300">AvelBraz.exe</code> embarque son propre serveur local et le manuel PDF sans aucune clé API enregistrée.
            </p>

            {exeError && (
              <div className="p-2 rounded bg-rose-950/80 border border-rose-700/60 text-rose-300 text-[11px]">
                {exeError}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadExe}
                disabled={exeDownloading}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 disabled:opacity-70 text-white font-extrabold text-xs shadow-lg transition-all active:scale-95 cursor-pointer"
              >
                {exeDownloading ? (
                  <Loader2 className="w-4 h-4 text-emerald-200 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 text-emerald-200" />
                )}
                <span>{exeDownloading ? 'Téléchargement d\'AvelBraz.exe...' : 'Télécharger AvelBraz.exe (Bureau)'}</span>
              </button>
            </div>
          </section>

          {/* 1. Projet Open Source, Paternité & Crédits */}
          <section className="p-4 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2">
                <Award className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>1. Projet Open Source · Paternité &amp; Crédits</span>
              </h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 font-bold">
                <Code2 className="w-3 h-3" />
                <span>Logiciel Open Source</span>
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-cyan-950/30 border border-cyan-500/30 text-slate-200 text-[11px]">
              <strong className="text-cyan-300">Projet Open Source :</strong> AvelBraz est un logiciel gratuit et ouvert
              destiné à la communauté maritime. Son code est transparent, librement partageable et exempt de toute
              télémétrie ou clé API pré-enregistrée.
            </div>

            <p className="text-slate-300 text-[11px]">
              Le logiciel <strong className="text-white">AvelBraz</strong> (moteur d'acquisition, de découpage
              géographique binaire et de normalisation au standard WMO GRIB Edition 2) a été conçu, architecturé et
              développé par <strong className="text-cyan-300">Théophile Boniface</strong>, avec l'assistance
              algorithmique de <strong className="text-cyan-300">Google AI Studio (Gemini 4 Hydrogen)</strong>.
            </p>

            <div className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638] space-y-1 text-[11px] text-slate-300">
              <div className="font-bold text-white">Crédits techniques &amp; cartographiques :</div>
              <p className="text-slate-400">
                Cartographie : <strong className="text-slate-200">OpenStreetMap</strong> &amp;{' '}
                <strong className="text-slate-200">OpenSeaMap</strong> (© contributeurs OpenStreetMap),{' '}
                <strong className="text-slate-200">Leaflet</strong> et{' '}
                <strong className="text-slate-200">World Atlas / Natural Earth</strong>. Stack logiciel libre : React,
                Express, PDFKit et Bun.
              </p>
            </div>
          </section>

          {/* 2. Attribution des Licences Open Data */}
          <section className="p-4 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2.5">
            <h3 className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>2. Attribution des Licences Open Data</span>
            </h3>
            <p className="text-slate-400 text-[11px]">
              Les données météorologiques et océanographiques traitées par AvelBraz proviennent des organismes officiels
              suivants, dans le strict respect de leurs licences respectives :
            </p>
            <ul className="space-y-2 text-[11px] text-slate-300">
              <li className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638]">
                <strong className="text-white">Météo-France (AROME, ARPEGE, MFWAM) :</strong> Données publiques mises à
                disposition sous <span className="text-cyan-300 font-semibold">Licence Ouverte 2.0 (Etalab)</span> via le
                Portail API Météo-France.
              </li>
              <li className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638]">
                <strong className="text-white">
                  ECMWF — Centre Européen pour les Prévisions Météorologiques à Moyen Terme (IFS Open Data, AIFS, ENS) :
                </strong>{' '}
                Données ouvertes diffusées sous licence{' '}
                <span className="text-cyan-300 font-semibold">Creative Commons Attribution 4.0 (CC BY 4.0)</span> — © ECMWF.
              </li>
              <li className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638]">
                <strong className="text-white">
                  NOAA — National Oceanic and Atmospheric Administration (GFS, GEFS, WaveWatch III, HRRR, NAM, RAP, RTOFS) :
                </strong>{' '}
                Données gouvernementales des États-Unis placées dans le{' '}
                <span className="text-cyan-300 font-semibold">Domaine public US (US Government Work / Open Data)</span>.
              </li>
              <li className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638]">
                <strong className="text-white">DWD — Deutscher Wetterdienst (ICON Global, ICON-EU) :</strong> Données
                météorologiques ouvertes distribuées via le programme{' '}
                <span className="text-cyan-300 font-semibold">DWD Open Data</span> (mention source : Deutscher
                Wetterdienst).
              </li>
              <li className="p-2.5 rounded-lg bg-[#0b0f17] border border-[#1e2638]">
                <strong className="text-white">
                  Copernicus Marine Service / Mercator Ocean International (MERCATOR, MyOcean IBI / Med) :
                </strong>{' '}
                Généré à partir des informations du{' '}
                <span className="text-cyan-300 font-semibold">E.U. Copernicus Marine Service</span> (© Union européenne /
                Mercator Ocean International).
              </li>
            </ul>
          </section>

          {/* 3. Disclaimer de Sécurité Maritime */}
          <section className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/50 space-y-2.5">
            <h3 className="font-bold text-amber-300 text-xs uppercase tracking-wider flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>3. Disclaimer de Sécurité Maritime</span>
            </h3>
            <div className="space-y-2 text-[11px] text-amber-100/90">
              <p>
                <strong className="text-amber-300">Caractère strictement informatif :</strong> Les fichiers GRIB
                générés par AvelBraz sont issus de sorties brutes de modèles numériques de prévision météorologique et
                océanographique, fournies sans expertise humaine préalable ni garantie d'exactitude, d'exhaustivité ou
                de disponibilité continue.
              </p>
              <p>
                <strong className="text-amber-300">Décharge de responsabilité :</strong> L'auteur (
                <strong>Théophile Boniface</strong>) et les contributeurs techniques déclinent toute responsabilité en cas
                de dommage matériel, avarie, perte, blessure ou sinistre maritime résultant directement ou indirectement
                de l'utilisation ou de l'interprétation des données téléchargées via AvelBraz.
              </p>
              <p className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-950/70 border border-amber-500/40">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Interdiction de la source unique & Primauté absolue :</strong> En
                  navigation côtière comme hauturière, le marin <strong>ne doit jamais se fier à une source unique</strong>{' '}
                  ni à un seul modèle numérique. <strong>Le sens marin du chef de bord</strong>, l'observation directe du
                  plan d'eau ainsi que <strong>les bulletins météo officiels (NAVTEX, VHF, BMS) priment toujours</strong>{' '}
                  en toute circonstance.
                </span>
              </p>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#1e2638] bg-[#0c1018] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <a
            href="/docs/AvelBraz_Manuel_Utilisateur.pdf"
            download="AvelBraz_Manuel_Utilisateur.pdf"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#182030] hover:bg-[#222c42] text-cyan-300 hover:text-white border border-cyan-700/50 text-xs font-bold transition-colors"
          >
            <FileText className="w-4 h-4 text-cyan-400" />
            <span>Manuel Utilisateur & Cartes des Modèles (PDF)</span>
            <Download className="w-3.5 h-3.5" />
          </a>

          <div className="flex items-center gap-2">
            <span className="hidden sm:flex items-center gap-1 text-[10px] text-slate-400">
              <Anchor className="w-3 h-3 text-cyan-500" />
              <span>AvelBraz v2.0 · Open Source</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs shadow-lg transition-all active:scale-95 cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
