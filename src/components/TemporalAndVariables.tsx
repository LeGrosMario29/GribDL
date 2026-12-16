import React from 'react';
import { WeatherModel, GribVariableId } from '../types/grib';
import { GRIB_VARIABLES } from '../data/models';
import { Clock, Calendar, CheckSquare, Square, Wind, Gauge, Cloud, Zap } from 'lucide-react';

interface TemporalAndVariablesProps {
  selectedModel: WeatherModel;
  timeStep: number;
  onChangeTimeStep: (step: number) => void;
  forecastDays: number;
  onChangeForecastDays: (days: number) => void;
  selectedVariables: GribVariableId[];
  onChangeVariables: (vars: GribVariableId[]) => void;
}

export const TemporalAndVariables: React.FC<TemporalAndVariablesProps> = ({
  selectedModel,
  timeStep,
  onChangeTimeStep,
  forecastDays,
  onChangeForecastDays,
  selectedVariables,
  onChangeVariables,
}) => {
  const toggleVariable = (id: GribVariableId) => {
    if (selectedVariables.includes(id)) {
      if (selectedVariables.length > 1) {
        onChangeVariables(selectedVariables.filter((v) => v !== id));
      }
    } else {
      onChangeVariables([...selectedVariables, id]);
    }
  };

  const selectAllVariables = () => {
    onChangeVariables(GRIB_VARIABLES.map((v) => v.id));
  };

  // Variable Icons
  const getVarIcon = (id: GribVariableId) => {
    switch (id) {
      case 'wind':
        return <Wind className="w-4 h-4 text-cyan-400" />;
      case 'wind-gust':
        return <Zap className="w-4 h-4 text-amber-400" />;
      case 'pressure':
        return <Gauge className="w-4 h-4 text-emerald-400" />;
      case 'cloud-cover':
        return <Cloud className="w-4 h-4 text-indigo-400" />;
      default:
        return <Wind className="w-4 h-4 text-slate-400" />;
    }
  };

  // Preset days options based on model max
  const getAvailablePresetDays = () => {
    if (selectedModel.family === 'local') {
      return [1, 1.5, 2];
    }
    const all = [1, 2, 3, 5, 7, 10, 14, 16];
    return all.filter((d) => d <= selectedModel.maxForecastDays);
  };

  const totalForecastHours = Math.round(forecastDays * 24);
  const totalStepsCount = Math.floor(totalForecastHours / timeStep) + 1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. Paramètres Temporels (Pas de temps & Durée) */}
      <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Paramètres Temporels</h3>
          </div>
          <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
            {totalStepsCount} échéances ({totalForecastHours}h totales)
          </span>
        </div>

        {/* Pas de temps (1h, 2h, 3h pour AROME ; 3h, 6h, 12h pour GFS/ECMWF) */}
        <div className="space-y-2">
          <label className="text-xs text-slate-300 font-medium flex items-center justify-between">
            <span>Pas de temps (Intervalle entre cartes)</span>
            <span className="text-[11px] text-slate-400">
              Modèle {selectedModel.name.split(' ')[0]} : {selectedModel.timeSteps.join('h, ')}h
            </span>
          </label>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 6, 12].map((step) => {
              const isSupported = selectedModel.timeSteps.includes(step);
              const isSelected = timeStep === step;

              return (
                <button
                  key={step}
                  type="button"
                  disabled={!isSupported}
                  onClick={() => onChangeTimeStep(step)}
                  className={`py-2 px-1 text-center rounded-lg font-mono text-xs font-semibold transition-all ${
                    !isSupported
                      ? 'bg-slate-950/40 text-slate-600 border border-slate-800/40 cursor-not-allowed opacity-50'
                      : isSelected
                      ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                      : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 border border-slate-700/60'
                  }`}
                >
                  +{step}h
                </button>
              );
            })}
          </div>
        </div>

        {/* Durée de prévision (1 à 2j pour AROME ; 1 à 16j pour Mondiaux) */}
        <div className="space-y-2 pt-2 border-t border-slate-800/60">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              Durée de prévision (Horizon)
            </span>
            <span className="font-mono text-cyan-300 font-bold tabular-nums">
              {forecastDays} {forecastDays <= 1 ? 'jour' : 'jours'} ({Math.round(forecastDays * 24)}h)
            </span>
          </div>

          <input
            type="range"
            min="1"
            max={selectedModel.maxForecastDays}
            step={selectedModel.family === 'local' ? '0.5' : '1'}
            value={forecastDays}
            onChange={(e) => onChangeForecastDays(parseFloat(e.target.value))}
            className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
          />

          {/* Quick preset chips */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {getAvailablePresetDays().map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeForecastDays(d)}
                className={`px-2 py-1 text-[11px] font-mono rounded font-medium transition-colors ${
                  forecastDays === d
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {d}j ({Math.round(d * 24)}h)
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Variables Météo à Télécharger */}
      <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-3 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Wind className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Variables Météo GRIB2</h3>
          </div>
          <button
            type="button"
            onClick={selectAllVariables}
            className="text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors font-medium"
          >
            Tout sélectionner
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {GRIB_VARIABLES.map((v) => {
            const isChecked = selectedVariables.includes(v.id);

            return (
              <div
                key={v.id}
                onClick={() => toggleVariable(v.id)}
                className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-start gap-2.5 ${
                  isChecked
                    ? 'bg-slate-800/70 border-cyan-500/40 text-slate-200'
                    : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isChecked ? (
                    <CheckSquare className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-600" />
                  )}
                </div>

                <div className="space-y-0.5 flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold flex items-center gap-1.5 truncate">
                      {getVarIcon(v.id)}
                      {v.name}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {v.unit}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-1 leading-normal">
                    {v.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-2 bg-slate-950/50 border border-slate-800/60 rounded-lg text-[11px] text-slate-400 flex items-center justify-between">
          <span>Variables actives pour la compression GRIB :</span>
          <span className="font-mono text-cyan-300 font-semibold tabular-nums">
            {selectedVariables.length} / {GRIB_VARIABLES.length} champs
          </span>
        </div>
      </div>
    </div>
  );
};
