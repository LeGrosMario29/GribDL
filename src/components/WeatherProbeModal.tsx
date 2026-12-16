import React from 'react';
import { WeatherPointData, CoordinateFormat, WindUnit } from '../types/squid';
import { formatCoordinates, convertWindSpeed } from '../utils/coordinateFormat';
import { X, Wind, Navigation, Gauge, Thermometer, Cloud, Compass } from 'lucide-react';

interface WeatherProbeModalProps {
  probeData: WeatherPointData | null;
  onClose: () => void;
  coordinateFormat: CoordinateFormat;
  windUnit: WindUnit;
  modelName?: string;
}

// Convert degrees to cardinal compass string
function getCardinal(angle: number): string {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(((angle %= 360) < 0 ? angle + 360 : angle) / 22.5) % 16;
  return directions[index];
}

export const WeatherProbeModal: React.FC<WeatherProbeModalProps> = ({
  probeData,
  onClose,
  coordinateFormat,
  windUnit,
  modelName = 'ARPEGE 22km',
}) => {
  if (!probeData) return null;

  const formattedCoords = formatCoordinates(probeData.lat, probeData.lon, coordinateFormat);
  const windConverted = convertWindSpeed(probeData.windSpeedKt, windUnit);
  const gustConverted = convertWindSpeed(probeData.windGustKt, windUnit);
  const cardinal = getCardinal(probeData.windDirectionDeg);

  return (
    <div className="absolute top-16 right-4 z-[1100] w-80 bg-[#121620]/95 backdrop-blur-md border border-[#2b3750] rounded-2xl shadow-2xl overflow-hidden text-slate-200 animate-in fade-in slide-in-from-right duration-200 select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2638] bg-[#0e121a]">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-cyan-400" />
          <h3 className="text-xs font-bold text-white tracking-wide">Weather Probe</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1e2638] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Coordinates pill */}
      <div className="px-4 py-2 bg-[#171d2b] border-b border-[#1e2638] flex items-center justify-between text-xs">
        <span className="text-[11px] text-slate-400 font-medium">Position:</span>
        <span className="font-mono font-bold text-cyan-300">{formattedCoords}</span>
      </div>

      {/* Grid of Weather metrics */}
      <div className="p-4 space-y-3 text-xs">
        {/* Wind Speed & Direction */}
        <div className="p-3 rounded-xl bg-[#182030] border border-[#28354f] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Wind className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400 uppercase font-semibold">Vent moyen</div>
              <div className="text-base font-extrabold text-white">
                {windConverted.value} <span className="text-xs font-normal text-slate-400">{windConverted.unit}</span>
              </div>
            </div>
          </div>

          {/* Wind direction rose */}
          <div className="text-right">
            <div className="text-[11px] text-slate-400 uppercase font-semibold">Direction</div>
            <div className="flex items-center justify-end gap-1 font-mono font-bold text-slate-200">
              <Navigation
                className="w-3.5 h-3.5 text-cyan-400 transition-transform"
                style={{ transform: `rotate(${probeData.windDirectionDeg}deg)` }}
              />
              <span>{probeData.windDirectionDeg}° ({cardinal})</span>
            </div>
          </div>
        </div>

        {/* Gust & Pressure */}
        <div className="grid grid-cols-2 gap-2">
          {/* Gust */}
          <div className="p-2.5 rounded-xl bg-[#182030] border border-[#28354f]">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <span className="text-amber-400 font-bold">🚩</span>
              <span>Rafales</span>
            </div>
            <div className="mt-1 font-extrabold text-white text-sm">
              {gustConverted.value} <span className="text-xs font-normal text-slate-400">{gustConverted.unit}</span>
            </div>
          </div>

          {/* Pressure */}
          <div className="p-2.5 rounded-xl bg-[#182030] border border-[#28354f]">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <Gauge className="w-3.5 h-3.5 text-cyan-400" />
              <span>Pression MSL</span>
            </div>
            <div className="mt-1 font-mono font-extrabold text-white text-sm">
              {probeData.pressureHpa} <span className="text-xs font-normal text-slate-400">hPa</span>
            </div>
          </div>
        </div>

        {/* Temperature & Cloud cover */}
        <div className="grid grid-cols-2 gap-2">
          {/* Temperature */}
          <div className="p-2.5 rounded-xl bg-[#182030] border border-[#28354f]">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <Thermometer className="w-3.5 h-3.5 text-rose-400" />
              <span>Température</span>
            </div>
            <div className="mt-1 font-extrabold text-white text-sm">
              {probeData.temperatureC}°C
            </div>
          </div>

          {/* Cloud Cover */}
          <div className="p-2.5 rounded-xl bg-[#182030] border border-[#28354f]">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
              <Cloud className="w-3.5 h-3.5 text-indigo-300" />
              <span>Nébulosité</span>
            </div>
            <div className="mt-1 font-extrabold text-white text-sm">
              {probeData.cloudCoverPct}%
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="pt-2 text-[10px] text-slate-500 text-center flex items-center justify-between">
          <span>Modèle : {modelName}</span>
          <span>D-ICE Marine Engine</span>
        </div>
      </div>
    </div>
  );
};
