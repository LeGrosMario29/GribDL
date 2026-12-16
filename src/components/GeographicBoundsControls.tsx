import React from 'react';
import { BoundingBox, WeatherModel } from '../types/grib';
import { Sliders, Maximize2, MapPin } from 'lucide-react';

interface GeographicBoundsControlsProps {
  bbox: BoundingBox;
  onChangeBbox: (newBbox: BoundingBox) => void;
  selectedModel: WeatherModel;
}

export const GeographicBoundsControls: React.FC<GeographicBoundsControlsProps> = ({
  bbox,
  onChangeBbox,
}) => {
  const dLat = Math.round(Math.abs(bbox.latMax - bbox.latMin) * 100) / 100;
  const dLon = Math.round(Math.abs(bbox.lonMax - bbox.lonMin) * 100) / 100;

  const centerLat = (bbox.latMin + bbox.latMax) / 2;
  const centerLon = (bbox.lonMin + bbox.lonMax) / 2;

  // Handle Delta Lat slider change (hauteur)
  const handleDeltaLatChange = (newDLat: number) => {
    const half = newDLat / 2;
    onChangeBbox({
      latMin: Math.round((centerLat - half) * 100) / 100,
      latMax: Math.round((centerLat + half) * 100) / 100,
      lonMin: bbox.lonMin,
      lonMax: bbox.lonMax,
    });
  };

  // Handle Delta Lon slider change (largeur)
  const handleDeltaLonChange = (newDLon: number) => {
    const half = newDLon / 2;
    onChangeBbox({
      latMin: bbox.latMin,
      latMax: bbox.latMax,
      lonMin: Math.round((centerLon - half) * 100) / 100,
      lonMax: Math.round((centerLon + half) * 100) / 100,
    });
  };

  // Quick size presets (0.5°, 1.0°, 2.0°, 5.0°)
  const handleQuickSize = (size: number) => {
    const half = size / 2;
    onChangeBbox({
      latMin: Math.round((centerLat - half) * 100) / 100,
      latMax: Math.round((centerLat + half) * 100) / 100,
      lonMin: Math.round((centerLon - half) * 100) / 100,
      lonMax: Math.round((centerLon + half) * 100) / 100,
    });
  };

  // Direct manual coordinate changes
  const handleCoordChange = (field: keyof BoundingBox, value: number) => {
    if (isNaN(value)) return;
    onChangeBbox({
      ...bbox,
      [field]: Math.round(value * 1000) / 1000,
    });
  };

  return (
    <div className="space-y-4">
      {/* Réglage Pince (ΔLat & ΔLon) & Boutons de taille rapide */}
      <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Réglage Pince (&Delta;Lat & &Delta;Lon)</h3>
          </div>

          {/* Boutons de taille rapide : Presets en un clic : 0.5°, 1.0°, 2.0°, 5.0° */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1 flex items-center gap-1">
              <Maximize2 className="w-3 h-3 text-slate-400" />
              Taille rapide :
            </span>
            {[0.5, 1.0, 2.0, 5.0].map((sz) => {
              const active = Math.abs(dLat - sz) < 0.05 && Math.abs(dLon - sz) < 0.05;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleQuickSize(sz)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors ${
                    active
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 border border-slate-700/60'
                  }`}
                >
                  {sz.toFixed(1)}°
                </button>
              );
            })}
          </div>
        </div>

        {/* Sliders Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Hauteur (Latitude) */}
          <div className="space-y-1.5 p-3 rounded-lg bg-slate-950/40 border border-slate-800/60">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" />
                Hauteur (&Delta;Lat)
              </span>
              <span className="font-mono text-cyan-300 font-bold tabular-nums">
                {dLat.toFixed(2)}° <span className="text-slate-400 font-normal">({Math.round(dLat * 60)} NM / {Math.round(dLat * 111)} km)</span>
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="15.0"
              step="0.1"
              value={dLat}
              onChange={(e) => handleDeltaLatChange(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>0.2° (Côtier)</span>
              <span>5.0° (Régional)</span>
              <span>15.0° (Large)</span>
            </div>
          </div>

          {/* Largeur (Longitude) */}
          <div className="space-y-1.5 p-3 rounded-lg bg-slate-950/40 border border-slate-800/60">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" />
                Largeur (&Delta;Lon)
              </span>
              <span className="font-mono text-cyan-300 font-bold tabular-nums">
                {dLon.toFixed(2)}° <span className="text-slate-400 font-normal">({Math.round(dLon * Math.cos((centerLat * Math.PI) / 180) * 60)} NM)</span>
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="20.0"
              step="0.1"
              value={dLon}
              onChange={(e) => handleDeltaLonChange(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>0.2° (Mouillage)</span>
              <span>5.0° (Bassin)</span>
              <span>20.0° (Océanique)</span>
            </div>
          </div>
        </div>

        {/* Saisie numérique directe : Lat Min/Max et Lon Min/Max synchronisés avec la carte */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              Saisie numérique directe (Coordonnées WGS84)
            </span>
            <span className="text-[11px] text-slate-400">
              Centre : <span className="font-mono text-slate-300 tabular-nums">{centerLat.toFixed(2)}°N, {centerLon.toFixed(2)}°E</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {/* Lat Min (Sud) */}
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Lat Min (Sud)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  value={bbox.latMin}
                  onChange={(e) => handleCoordChange('latMin', parseFloat(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-md text-slate-100 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
                <span className="absolute right-2 top-1.5 text-[10px] font-mono text-slate-400 pointer-events-none">°N</span>
              </div>
            </div>

            {/* Lat Max (Nord) */}
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Lat Max (Nord)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  value={bbox.latMax}
                  onChange={(e) => handleCoordChange('latMax', parseFloat(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-md text-slate-100 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
                <span className="absolute right-2 top-1.5 text-[10px] font-mono text-slate-400 pointer-events-none">°N</span>
              </div>
            </div>

            {/* Lon Min (Ouest) */}
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Lon Min (Ouest)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  value={bbox.lonMin}
                  onChange={(e) => handleCoordChange('lonMin', parseFloat(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-md text-slate-100 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
                <span className="absolute right-2 top-1.5 text-[10px] font-mono text-slate-400 pointer-events-none">°E</span>
              </div>
            </div>

            {/* Lon Max (Est) */}
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Lon Max (Est)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  value={bbox.lonMax}
                  onChange={(e) => handleCoordChange('lonMax', parseFloat(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700/80 rounded-md text-slate-100 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
                <span className="absolute right-2 top-1.5 text-[10px] font-mono text-slate-400 pointer-events-none">°E</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
