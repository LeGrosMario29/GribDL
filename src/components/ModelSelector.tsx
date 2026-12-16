import React from 'react';
import { WeatherModel, ModelFamily } from '../types/grib';
import { WEATHER_MODELS } from '../data/models';
import { Compass, Globe, MapPin, Zap, Info } from 'lucide-react';

interface ModelSelectorProps {
  selectedModel: WeatherModel;
  onSelectModel: (model: WeatherModel) => void;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  selectedModel,
  onSelectModel,
}) => {
  const currentFamily = selectedModel.family;

  const handleFamilyChange = (fam: ModelFamily) => {
    if (fam === currentFamily) return;
    const firstOfFamily = WEATHER_MODELS.find((m) => m.family === fam);
    if (firstOfFamily) {
      onSelectModel(firstOfFamily);
    }
  };

  const localModels = WEATHER_MODELS.filter((m) => m.family === 'local');
  const globalModels = WEATHER_MODELS.filter((m) => m.family === 'global');

  return (
    <div className="space-y-4">
      {/* Family Toggle: Modèles Locaux vs Modèles Mondiaux */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5 text-cyan-400" />
          Famille de modèle météorologique
        </label>
        <span className="text-[11px] text-slate-400">
          Source : Météo-France, NOAA, ECMWF
        </span>
      </div>

      <div className="grid grid-cols-2 p-1 bg-slate-900 border border-slate-800 rounded-xl">
        <button
          type="button"
          onClick={() => handleFamilyChange('local')}
          className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg transition-all ${
            currentFamily === 'local'
              ? 'bg-cyan-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Modèles Locaux (Haute Résolution)</span>
        </button>

        <button
          type="button"
          onClick={() => handleFamilyChange('global')}
          className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg transition-all ${
            currentFamily === 'global'
              ? 'bg-cyan-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Modèles Mondiaux (Larges & Hauturiers)</span>
        </button>
      </div>

      {/* Model Selection Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
        {(currentFamily === 'local' ? localModels : globalModels).map((model) => {
          const isSelected = model.id === selectedModel.id;

          return (
            <button
              key={model.id}
              type="button"
              onClick={() => onSelectModel(model)}
              className={`text-left p-3 rounded-xl border transition-all relative overflow-hidden group ${
                isSelected
                  ? 'bg-slate-800/90 border-cyan-400/80 shadow-md ring-1 ring-cyan-500/30'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40 text-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 mb-1.5">
                <span className={`text-xs font-bold leading-tight ${isSelected ? 'text-cyan-300' : 'text-slate-200'}`}>
                  {model.name}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/70 text-slate-400 border border-slate-800 shrink-0 tabular-nums">
                  {model.resolutionKm} km
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1.5">
                <span>{model.provider}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{model.resolutionDeg}°</span>
                <span aria-hidden="true">·</span>
                <span>Max {model.maxForecastDays}j</span>
              </div>

              <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                {model.recommendedFor}
              </p>

              {isSelected && (
                <div className="absolute top-0 right-0 w-2 h-2 bg-cyan-400 rounded-bl" />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Model Focus Panel */}
      <div className="p-3.5 bg-slate-900/80 border border-slate-800 rounded-xl flex items-start gap-3">
        <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 shrink-0 mt-0.5">
          <Zap className="w-4 h-4" />
        </div>
        <div className="space-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold text-slate-200">{selectedModel.name}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-400">Maille : <strong className="text-cyan-300 font-mono tabular-nums">{selectedModel.resolutionDeg}° ({selectedModel.resolutionKm} km)</strong></span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-400">Pas de temps supportés : <strong className="text-slate-200 font-mono">{selectedModel.timeSteps.join('h, ')}h</strong></span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-400">Échéance max : <strong className="text-slate-200 font-mono">{selectedModel.maxForecastDays} jours ({selectedModel.maxForecastDays * 24}h)</strong></span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            {selectedModel.description}
          </p>
        </div>
      </div>
    </div>
  );
};
