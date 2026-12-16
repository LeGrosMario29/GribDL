import React, { useEffect, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, ChevronUp, ChevronDown, Lock, Sun } from 'lucide-react';

interface SquidTimelineProps {
  timeOffsetHours: number;
  onChangeTimeOffset: (offset: number) => void;
  maxHours: number;
  isForecastDrawerOpen: boolean;
  onToggleForecastDrawer: () => void;
  forecastCount: number;
}

export const SquidTimeline: React.FC<SquidTimelineProps> = ({
  timeOffsetHours,
  onChangeTimeOffset,
  maxHours = 72,
  isForecastDrawerOpen,
  onToggleForecastDrawer,
  forecastCount = 1,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);

  // Animation Loop for timeline playback
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      const next = timeOffsetHours >= maxHours ? 0 : timeOffsetHours + 1;
      onChangeTimeOffset(next);
    }, 600);

    return () => clearInterval(interval);
  }, [isPlaying, maxHours, timeOffsetHours, onChangeTimeOffset]);

  // Compute date string from base time + offset
  const baseDate = new Date('2026-10-26T00:00:00Z');
  const currentDate = new Date(baseDate.getTime() + timeOffsetHours * 3600 * 1000);
  
  // Format: "Mon. 26 Oct. 13:00"
  const formattedPill = `${currentDate.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })}. ${String(currentDate.getUTCHours()).padStart(2, '0')}:00`;

  // Generate tick markers across timeline
  const tickSteps: number[] = [];
  for (let h = 0; h <= maxHours; h += 6) {
    tickSteps.push(h);
  }

  return (
    <div className="absolute bottom-0 left-0 right-0 z-[1000] bg-[#0c1018]/95 backdrop-blur-md border-t border-[#1e2638] flex flex-col select-none text-slate-200">
      {/* Upper Chips Row matching image_7d4d492f.png */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#182030] overflow-x-auto scrollbar-none">
        {/* Forecasts Chip */}
        <button
          type="button"
          onClick={onToggleForecastDrawer}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
            isForecastDrawerOpen
              ? 'bg-[#2563eb] text-white shadow-sm ring-1 ring-cyan-400'
              : 'bg-[#182236] text-slate-200 hover:bg-[#202d48]'
          }`}
        >
          <span>Forecasts</span>
          <span className="w-4 h-4 rounded-full bg-indigo-900/90 text-cyan-200 text-[10px] font-bold flex items-center justify-center">
            {forecastCount}
          </span>
        </button>

        {/* Locked Pro/Nav modules */}
        {[
          { label: 'Observations' },
          { label: 'Routings' },
          { label: 'Routes' },
          { label: 'Tides' },
          { label: 'Synoptic Maps' },
        ].map((mod) => (
          <button
            key={mod.label}
            type="button"
            className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-400 hover:text-slate-300 hover:bg-[#182030] transition-colors"
          >
            <Lock className="w-3 h-3 text-slate-500" />
            <span>{mod.label}</span>
          </button>
        ))}
      </div>

      {/* Main Timeline Bar Row */}
      <div className="flex items-center px-3 py-2 gap-3">
        {/* Playback Transport Buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTimeOffset(Math.max(0, timeOffsetHours - 3))}
            title="Reculer de 3h"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            title={isPlaying ? 'Pause' : 'Lecture'}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onChangeTimeOffset(Math.min(maxHours, timeOffsetHours + 3))}
            title="Avancer de 3h"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onChangeTimeOffset(0);
            }}
            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#182030] text-slate-200 hover:bg-[#25324d] transition-colors border border-[#26334d]"
          >
            Now
          </button>
        </div>

        {/* Interactive Scrubbing Track */}
        <div className="relative flex-1 h-9 flex flex-col justify-center">
          {/* Track background with hour grid ticks */}
          <div className="relative w-full h-2 bg-[#171f2e] rounded-full overflow-hidden border border-[#2b3750]">
            <div
              className="h-full bg-cyan-500/30 transition-all"
              style={{ width: `${(timeOffsetHours / maxHours) * 100}%` }}
            />
          </div>

          {/* Draggable Range Input covering the track */}
          <input
            type="range"
            min={0}
            max={maxHours}
            step={1}
            value={timeOffsetHours}
            onChange={(e) => {
              setIsPlaying(false);
              onChangeTimeOffset(Number(e.target.value));
            }}
            className="absolute inset-0 w-full opacity-0 cursor-ew-resize z-20"
          />

          {/* Tick Labels */}
          <div className="absolute top-5 left-0 right-0 flex justify-between pointer-events-none text-[10px] text-slate-400 font-mono">
            {tickSteps.map((h, i) => {
              const tickDate = new Date(baseDate.getTime() + h * 3600 * 1000);
              const label = `${String(tickDate.getUTCHours()).padStart(2, '0')}:00`;
              return (
                <span
                  key={h}
                  className={i % 2 === 0 ? 'inline' : 'hidden md:inline'}
                >
                  {label}
                </span>
              );
            })}
          </div>

          {/* Active Floating Pill Cursor matching image_7d4d492f.png */}
          <div
            className="absolute top-0 transform -translate-x-1/2 pointer-events-none z-10"
            style={{ left: `${(timeOffsetHours / maxHours) * 100}%` }}
          >
            <div className="bg-[#cbd5e1] text-[#0f172a] font-sans font-bold text-[11px] px-2 py-0.5 rounded shadow-lg border border-white whitespace-nowrap">
              {formattedPill}
            </div>
          </div>
        </div>

        {/* Right Drawer toggle arrow */}
        <button
          type="button"
          onClick={onToggleForecastDrawer}
          title={isForecastDrawerOpen ? 'Fermer le panneau prévisions' : 'Ouvrir le panneau prévisions'}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1e2638] transition-colors shrink-0"
        >
          {isForecastDrawerOpen ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronUp className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
};
