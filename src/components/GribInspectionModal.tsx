import React from 'react';
import { GribInspectionReport } from '../server/gribInspector';
import { X, FileText, CheckCircle2, ShieldCheck, HelpCircle, Compass, Database, Calendar, Layers, MapPin } from 'lucide-react';

interface GribInspectionModalProps {
  inspection: GribInspectionReport;
  onClose: () => void;
  showAutoInspect: boolean;
  onToggleAutoInspect: (val: boolean) => void;
}

export const GribInspectionModal: React.FC<GribInspectionModalProps> = ({
  inspection,
  onClose,
  showAutoInspect,
  onToggleAutoInspect,
}) => {
  if (!inspection) return null;

  const formatMB = (bytes: number) => (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  const formatKB = (bytes: number) => (bytes / 1024).toFixed(1) + ' kB';
  const sizeFormatted = inspection.fileSizeBytes >= 1024 * 1024 ? formatMB(inspection.fileSizeBytes) : formatKB(inspection.fileSizeBytes);
  const memFormatted = formatMB(inspection.memorySizeBytes || inspection.fileSizeBytes * 4);

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 select-none">
      <div className="bg-[#0f141f] border border-[#26334d] text-slate-100 w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1e2638] bg-[#0c1018] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              <Compass className="w-5 h-5 animate-spin-slow" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white tracking-tight">
                AvelBraz · Rapport d'Inspection GRIB Edition 2
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                Analyse binaire des sections WMO 0, 1, 3 et 4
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

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs font-sans">
          {/* File Overview Card */}
          <div className="p-4 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-400 font-mono text-xs flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-cyan-400" />
                <span>{inspection.filename}</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[10px] border border-cyan-500/30">
                GRIB v{inspection.version || 2}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px] text-slate-300">
              <div className="p-2 rounded bg-[#0b0f17] border border-[#1e2638]">
                <span className="text-slate-400 block text-[10px]">Taille fichier :</span>
                <strong className="text-white text-xs">{sizeFormatted}</strong>
              </div>
              <div className="p-2 rounded bg-[#0b0f17] border border-[#1e2638]">
                <span className="text-slate-400 block text-[10px]">Taille mémoire :</span>
                <strong className="text-cyan-300 text-xs">{memFormatted}</strong>
              </div>
            </div>
          </div>

          {/* Data Types & Altitudes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2">
              <h3 className="font-bold text-white text-xs flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                <span>Types de données extraites :</span>
              </h3>
              <ul className="space-y-1 pl-1">
                {(inspection.dataTypes || ['Carte du vent U/V', 'Pression MSL']).map((dt, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 text-slate-300 text-[11px]">
                    <span className="text-cyan-400 mt-0.5">&bull;</span>
                    <span>{dt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2">
              <h3 className="font-bold text-white text-xs flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-cyan-400" />
                <span>Altitudes & Niveaux :</span>
              </h3>
              <ul className="space-y-1 pl-1">
                {(inspection.altitudes || ['Niveau de la mer', 'Au dessus du sol - 10 m']).map((alt, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 text-slate-300 text-[11px]">
                    <span className="text-cyan-400 mt-0.5">&bull;</span>
                    <span>{alt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Dates & Temporal Span */}
          <div className="p-3.5 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-xs flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span>Plage Temporelle UTC ({inspection.dateCount} échéances) :</span>
              </h3>
              <span className="font-mono text-[11px] text-cyan-300 font-bold">
                {inspection.timeStepStr}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-300">
              <div className="p-2 rounded bg-[#0b0f17] border border-[#1e2638]">
                <span className="text-slate-400 block text-[10px]">Début UTC :</span>
                <span className="text-white font-bold">{inspection.startDateUtc}</span>
              </div>
              <div className="p-2 rounded bg-[#0b0f17] border border-[#1e2638]">
                <span className="text-slate-400 block text-[10px]">Fin UTC :</span>
                <span className="text-white font-bold">{inspection.endDateUtc}</span>
              </div>
            </div>
          </div>

          {/* Grid & Geographic Bounds */}
          <div className="p-3.5 rounded-xl bg-[#141b27] border border-[#232e44] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-xs flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                <span>Zone de Couverture & Résolution ({inspection.resolutionStr}) :</span>
              </h3>
              <span className="text-[10px] text-slate-400 font-mono uppercase">
                {inspection.provider || inspection.modelName}
              </span>
            </div>
            <div className="p-2.5 rounded bg-[#0b0f17] border border-[#1e2638] font-mono text-[11px] text-slate-300 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Nord / Sud :</span>
                <span className="text-white font-bold">{inspection.gridBounds.latMaxDMS} / {inspection.gridBounds.latMinDMS}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Est / Ouest :</span>
                <span className="text-white font-bold">{inspection.gridBounds.lonMaxDMS} / {inspection.gridBounds.lonMinDMS}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#1e2638] bg-[#0c1018] flex items-center justify-between shrink-0">
          <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
            <input
              type="checkbox"
              checked={showAutoInspect}
              onChange={(e) => onToggleAutoInspect(e.target.checked)}
              className="w-4 h-4 rounded bg-[#0b0f17] border-slate-700 text-cyan-500 focus:ring-0 cursor-pointer"
            />
            <span>Afficher automatiquement après chaque téléchargement</span>
          </label>

          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs shadow-lg transition-all active:scale-95 cursor-pointer"
          >
            Fermer & Continuer
          </button>
        </div>
      </div>
    </div>
  );
};
