import React from 'react';
import { WeatherModel, BoundingBox, GribCalculation } from '../types/grib';
import { formatFileSize } from '../utils/calculator';
import { Rocket, HardDrive, Compass, AlertCircle } from 'lucide-react';

interface BottomActionToolbarProps {
  model: WeatherModel;
  bbox: BoundingBox;
  calculation: GribCalculation;
  onExecute: () => void;
}

export const BottomActionToolbar: React.FC<BottomActionToolbarProps> = ({
  model,
  bbox,
  calculation,
  onExecute,
}) => {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-[1500] bg-slate-950/95 backdrop-blur-md border-t border-slate-800 shadow-2xl py-3 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Left: Summary strip with unboxed metadata */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
          <div className="flex items-center gap-1.5 font-bold text-slate-100">
            <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{model.name}</span>
          </div>

          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>

          <div className="text-slate-400 font-mono text-[11px] tabular-nums hidden md:flex items-center gap-1">
            <span>[{bbox.latMin.toFixed(1)}°N &rarr; {bbox.latMax.toFixed(1)}°N, {bbox.lonMin.toFixed(1)}°E &rarr; {bbox.lonMax.toFixed(1)}°E]</span>
          </div>

          <span className="text-slate-600 hidden md:inline" aria-hidden="true">·</span>

          <div className="flex items-center gap-1.5 text-cyan-300 font-mono font-semibold">
            <HardDrive className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="tabular-nums">{formatFileSize(calculation.estimatedSizeKo)}</span>
          </div>



          {calculation.isOutOfBounds && (
            <span className="text-amber-400 text-[11px] flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" /> Hors zone
            </span>
          )}
        </div>

        {/* Right: Main CTA Button « 🚀 Télécharger le GRIB » */}
        <div className="flex items-center gap-3 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={onExecute}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm text-slate-950 bg-gradient-to-r from-cyan-400 to-teal-400 hover:from-cyan-300 hover:to-teal-300 active:scale-[0.99] transition-all shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Rocket className="w-4 h-4 text-slate-950" />
            <span>🚀 Télécharger le GRIB</span>
          </button>
        </div>
      </div>
    </div>
  );
};
