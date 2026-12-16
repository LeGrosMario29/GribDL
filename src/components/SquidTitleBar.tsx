import React, { useState } from 'react';
import { CoordinateFormat } from '../types/squid';
import { formatLatitude, formatLongitude } from '../utils/coordinateFormat';
import { Minus, Square, X, Settings, Scale, FileText, Loader2 } from 'lucide-react';

interface SquidTitleBarProps {
  cursorCoords: { lat: number; lng: number } | null;
  coordFormat: CoordinateFormat;
  onChangeCoordFormat: (fmt: CoordinateFormat) => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export const SquidTitleBar: React.FC<SquidTitleBarProps> = ({
  cursorCoords,
  coordFormat,
  onChangeCoordFormat,
  onOpenSettings,
  onOpenAbout,
}) => {
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const displayLat = cursorCoords ? cursorCoords.lat : 48.8534;
  const displayLon = cursorCoords ? cursorCoords.lng : -4.3214;

  const cycleCoordFormat = () => {
    const formats: CoordinateFormat[] = ['DM.3', 'DD', 'DM.2', 'DMS'];
    const nextIdx = (formats.indexOf(coordFormat) + 1) % formats.length;
    onChangeCoordFormat(formats[nextIdx]);
  };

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

  const handleDownloadManual = async () => {
    if (pdfDownloading) return;
    setPdfDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch(`/api/download-manual?ts=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const header = String.fromCharCode(...bytes.slice(0, 5));
      if (header !== '%PDF-') {
        throw new Error('Réponse reçue invalide (en-tête %PDF- absent).');
      }
      const blob = new Blob([buf], { type: 'application/pdf' });
      triggerBlobDownload(blob, 'AvelBraz_Manuel_Utilisateur.pdf');
    } catch (err: any) {
      setDownloadError(err?.message || 'Erreur téléchargement PDF');
      setTimeout(() => setDownloadError(null), 4000);
    } finally {
      setPdfDownloading(false);
    }
  };

  return (
    <header className="relative z-[1200] w-full bg-[#111622] border-b border-[#222b3d] select-none text-slate-200 shrink-0">
      {/* 1. App Window Bar */}
      <div className="flex items-center justify-between px-3 py-1 text-xs border-b border-[#1b2232] text-slate-400">
        <div className="flex items-center gap-2">
          {/* Sailboat icon */}
          <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 20a2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1 2.4 2.4 0 0 1 2-1 2.4 2.4 0 0 1 2 1 2.4 2.4 0 0 0 2 1 2.4 2.4 0 0 0 2-1" />
            <path d="M4 18L10 3v15" />
            <path d="M14 18L20 9l-6 1v8" />
          </svg>
          <span className="font-semibold text-slate-200 tracking-tight flex items-center gap-2">
            <span>AvelBraz</span>
            <span className="text-[10px] text-cyan-400 font-mono px-1.5 py-0.5 bg-cyan-950/60 border border-cyan-800/50 rounded">
              Acquisition GRIB
            </span>
          </span>
        </div>

        <div className="flex items-center gap-3 text-slate-400">
          <button type="button" className="hover:text-slate-200 p-0.5"><Minus className="w-3.5 h-3.5" /></button>
          <button type="button" className="hover:text-slate-200 p-0.5"><Square className="w-3 h-3" /></button>
          <button type="button" className="hover:text-rose-400 p-0.5"><X className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {/* 2. Main Toolstrip Header */}
      <div className="flex items-center justify-between px-4 py-2 gap-3 flex-wrap">
        {/* Left: Hint or transient download warning */}
        <div className="flex items-center gap-3">
          {downloadError ? (
            <span className="text-[11px] text-rose-400 font-medium">{downloadError}</span>
          ) : (
            <span className="text-[11px] text-slate-400 hidden md:inline">
              Cliquez et glissez sur la carte pour définir la zone d'acquisition GRIB
            </span>
          )}
        </div>

        {/* Right: Coordinates, Manual PDF, About/Legal & Settings */}
        <div className="flex items-center gap-2">
          {/* Format selector */}
          <button
            type="button"
            onClick={cycleCoordFormat}
            title="Changer le format des coordonnées (DM.3, DD, DMS)"
            className="px-2.5 py-1.5 rounded bg-[#1e2638] hover:bg-[#28334b] text-xs font-mono font-semibold text-cyan-300 border border-[#2b3750] transition-colors cursor-pointer"
          >
            {coordFormat}
          </button>

          {/* User Manual PDF Download Button */}
          <button
            type="button"
            onClick={handleDownloadManual}
            disabled={pdfDownloading}
            title="Télécharger le Manuel Utilisateur & Cartes des Modèles (PDF)"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e2638] hover:bg-[#28334b] disabled:opacity-60 text-slate-200 hover:text-cyan-300 border border-[#2b3750] text-xs font-semibold transition-all active:scale-95 cursor-pointer"
          >
            {pdfDownloading ? (
              <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span className="hidden sm:inline">
              {pdfDownloading ? 'PDF...' : 'Manuel PDF'}
            </span>
          </button>

          {/* About & Legal Modal Button */}
          <button
            type="button"
            onClick={onOpenAbout}
            title="À propos, Crédits Open Source, Licences & Sécurité Maritime"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1e2638] hover:bg-[#28334b] text-slate-200 hover:text-amber-300 border border-[#2b3750] text-xs font-semibold transition-all active:scale-95 cursor-pointer"
          >
            <Scale className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">À propos &amp; Crédits</span>
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            title="Ouvrir le menu de réglages"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900/90 runtime-settings text-cyan-300 hover:text-white border border-cyan-700/60 shadow-md text-xs font-bold transition-all active:scale-95 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-cyan-400" />
            <span>Réglages</span>
          </button>

          {/* Live Cursor Coordinates Box */}
          <div className="px-3 py-1 rounded bg-[#1e2638]/90 backdrop-blur-sm border border-[#2b3750] text-right font-mono text-[11px] leading-tight text-slate-200 shadow-sm min-w-[130px]">
            <div className="tabular-nums">{formatLatitude(displayLat, coordFormat)}</div>
            <div className="tabular-nums text-slate-300">{formatLongitude(displayLon, coordFormat)}</div>
          </div>
        </div>
      </div>
    </header>
  );
};
