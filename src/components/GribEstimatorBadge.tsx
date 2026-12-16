import React from 'react';
import { GribCalculation, WeatherModel } from '../types/grib';
import { formatFileSize } from '../utils/calculator';
import { HardDrive, AlertTriangle, Layers } from 'lucide-react';

interface GribEstimatorBadgeProps {
  calc: GribCalculation;
  model: WeatherModel;
}

export const GribEstimatorBadge: React.FC<GribEstimatorBadgeProps> = ({ calc, model }) => {
  return (
    <div className="space-y-3">
      {/* Alerte si le modèle local est hors de son domaine de couverture */}
      {calc.isOutOfBounds && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-start gap-3 text-amber-300 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-bold">Attention : Zone hors emprise du modèle {model.name}</span>
            <p className="text-amber-200/80 leading-relaxed">
              Le cadre d'emprise géographique se situe en dehors du domaine de ce modèle local.
              Ajustez l'emprise ou choisissez un modèle mondial (GFS, ECMWF, ARPEGE).
            </p>
          </div>
        </div>
      )}

      {/* Badge Dynamique : Estimation de la taille du fichier GRIB (.grb) */}
      <div className="p-4 bg-slate-900/90 border border-cyan-500/30 ring-1 ring-cyan-500/10 rounded-xl shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-cyan-300">
                Estimation de la taille du fichier GRIB (.grb)
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Modèle <span className="text-slate-200 font-medium">{model.name}</span> · Résolution {model.resolutionDeg}° (~{model.resolutionKm} km)
            </p>
          </div>

          <div className="flex items-baseline gap-2 bg-slate-950/80 px-4 py-2 rounded-xl border border-slate-800">
            <span className="text-2xl sm:text-3xl font-bold font-mono text-cyan-300 tabular-nums">
              {formatFileSize(calc.estimatedSizeKo)}
            </span>
            <span className="text-xs text-slate-400 font-mono">WMO GRIB2 (.grb)</span>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-800/80 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Calculée en fonction de la surface géographique, de la durée, du pas de temps et des variables sélectionnées.
          </span>
          <span className="font-mono text-slate-300">
            Format compact WMO Edition 2
          </span>
        </div>
      </div>
    </div>
  );
};
