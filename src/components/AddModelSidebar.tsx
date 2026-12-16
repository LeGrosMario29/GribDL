import React, { useState, useMemo } from 'react';
import { SquidModel, SquidBoundingBox, RequestItem, ModelCategory } from '../types/squid';
import { SQUID_MODELS } from '../data/squidModels';
import { Search, X, Check, Clock, Calendar, Database, Plus } from 'lucide-react';

interface AddModelSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  bbox: SquidBoundingBox;
  onAddModelToBasket: (item: RequestItem) => void;
}

const ALL_VARIABLES = [
  { id: 'Wind 10 meters', label: 'Wind 10 meters', defaultChecked: true },
  { id: 'Wind Gust', label: 'Wind Gust', defaultChecked: true },
  { id: 'Temperature', label: 'Temperature', defaultChecked: false },
  { id: 'Pressure Mean Sea Level', label: 'Pressure Mean Sea Level', defaultChecked: true },
  { id: 'Relative Humidity', label: 'Relative Humidity', defaultChecked: false },
  { id: 'Total Cloud Cover', label: 'Total Cloud Cover', defaultChecked: false },
  { id: 'Accumulated Precipitation', label: 'Accumulated Precipitation', defaultChecked: false },
];

export const AddModelSidebar: React.FC<AddModelSidebarProps> = ({
  isOpen,
  onClose,
  bbox,
  onAddModelToBasket,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ModelCategory>('Wind');

  // Filtered model families
  const availableModels = useMemo(() => {
    return SQUID_MODELS.filter((m) => {
      const matchCat = m.category === selectedCategory;
      const matchSearch =
        m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.family.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.provider.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [selectedCategory, searchQuery]);

  // Selected Family & Model
  const [selectedFamily, setSelectedFamily] = useState<string>('ARPEGE');
  
  // Available models in this family
  const familyModels = useMemo(() => {
    const list = availableModels.filter((m) => m.family === selectedFamily);
    return list.length > 0 ? list : availableModels;
  }, [availableModels, selectedFamily]);

  const [selectedModelId, setSelectedModelId] = useState<string>('arpege-22');
  
  // Current active model
  const activeModel = useMemo(() => {
    return (
      familyModels.find((m) => m.id === selectedModelId) ||
      familyModels[0] ||
      SQUID_MODELS[0]
    );
  }, [familyModels, selectedModelId]);

  // Selected variables
  const [selectedVariables, setSelectedVariables] = useState<string[]>([
    'Wind 10 meters',
    'Wind Gust',
    'Pressure Mean Sea Level',
  ]);

  // Time Frame (days) & Time Step (hours)
  const [timeFrameDays, setTimeFrameDays] = useState<number>(activeModel.defaultDays || 4);
  const [timeStepHours, setTimeStepHours] = useState<number>(activeModel.defaultStep || 3);
  const [isDetailedSteps, setIsDetailedSteps] = useState(false);

  if (!isOpen) return null;

  // Toggle variable
  const toggleVariable = (varId: string) => {
    if (selectedVariables.includes(varId)) {
      if (selectedVariables.length > 1) {
        setSelectedVariables(selectedVariables.filter((v) => v !== varId));
      }
    } else {
      setSelectedVariables([...selectedVariables, varId]);
    }
  };

  // Calculate estimated file size in bytes
  const dLat = Math.max(0.1, bbox.latMax - bbox.latMin);
  const dLon = Math.max(0.1, bbox.lonMax - bbox.lonMin);
  const gridPoints = (dLat / activeModel.resolutionDeg) * (dLon / activeModel.resolutionDeg);
  const totalSteps = Math.max(1, Math.floor((timeFrameDays * 24) / timeStepHours));
  const estimatedBytes = Math.round(gridPoints * totalSteps * selectedVariables.length * 28 + 12000);

  const formattedEstimated =
    estimatedBytes < 1024 * 1024
      ? `${(estimatedBytes / 1024).toFixed(1)} kB`
      : `${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB`;

  const handleAdd = () => {
    const newItem: RequestItem = {
      id: `${activeModel.id}-${Date.now()}`,
      model: activeModel,
      bbox: { ...bbox },
      timeFrameDays,
      timeStepHours,
      selectedVariables,
      status: 'outdated', // matches image_0937e581.png showing "Outdated" badge
      estimatedSizeBytes: estimatedBytes,
      timestamp: new Date().toISOString(),
      visible: true,
      activeLayers: {
        windHeatmap: true,
        windStreamlines: true,
        windGust: false,
        pressureIsobars: true,
        temperature: false,
        cloudCover: false,
        rain: false,
      },
    };

    onAddModelToBasket(newItem);
    onClose();
  };

  return (
    <div className="absolute top-0 bottom-0 left-80 z-[1150] w-96 bg-[#121620] border-r border-[#222b3d] flex flex-col shadow-2xl text-slate-200 animate-in slide-in-from-left duration-200 select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#1e2638]">
        <h2 className="text-base font-bold text-white tracking-tight">Add model</h2>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1e2638] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search a model"
            className="w-full pl-9 pr-3 py-2 bg-[#171d2b] border border-[#2b3750] rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
          />
        </div>

        {/* Category Pills (Wind / Current / Wave) */}
        <div className="flex items-center gap-1.5 p-1 bg-[#161c28] border border-[#222b3d] rounded-xl">
          {(['Wind', 'Current', 'Wave'] as ModelCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`flex-1 py-1.5 rounded-lg font-bold text-xs transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#2563eb] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Dropdowns: Model family & Resolution */}
        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Model family
            </label>
            <select
              value={selectedFamily}
              onChange={(e) => {
                setSelectedFamily(e.target.value);
                const first = SQUID_MODELS.find((m) => m.family === e.target.value);
                if (first) setSelectedModelId(first.id);
              }}
              className="w-full px-3 py-2 bg-[#171d2b] border border-[#2b3750] rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-medium"
            >
              {Array.from(new Set(availableModels.map((m) => m.family))).map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Resolution
            </label>
            <select
              value={activeModel.id}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full px-3 py-2 bg-[#171d2b] border border-[#2b3750] rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-medium"
            >
              {familyModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.resolution})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Variables Selection */}
        <div className="space-y-2 pt-2 border-t border-[#1e2638]">
          <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Variables Selection
          </label>
          <div className="space-y-1.5 bg-[#171d2b]/60 p-2.5 rounded-xl border border-[#26334d]">
            {ALL_VARIABLES.map((v) => {
              const isChecked = selectedVariables.includes(v.id);
              return (
                <label
                  key={v.id}
                  className="flex items-center gap-2.5 p-1 rounded hover:bg-[#20293d] cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleVariable(v.id)}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                  />
                  <span className={`text-xs ${isChecked ? 'text-slate-100 font-medium' : 'text-slate-400'}`}>
                    {v.label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Time Selection */}
        <div className="space-y-3 pt-2 border-t border-[#1e2638]">
          <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Time Selection
          </label>

          {/* Time frame slider */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Time frame:</span>
              <span className="font-mono font-bold text-cyan-400">{timeFrameDays} days</span>
            </div>
            <input
              type="range"
              min={1}
              max={activeModel.maxDays}
              step={1}
              value={timeFrameDays}
              onChange={(e) => setTimeFrameDays(Number(e.target.value))}
              className="w-full accent-cyan-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>1 day</span>
              <span>{activeModel.maxDays} days</span>
            </div>
          </div>

          {/* Time step */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Time step:</span>
              <span className="font-mono font-bold text-cyan-400">{timeStepHours} hours</span>
            </div>
            <div className="flex gap-2">
              {activeModel.timeSteps.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setTimeStepHours(step)}
                  className={`flex-1 py-1 rounded text-xs font-mono font-semibold border transition-colors ${
                    timeStepHours === step
                      ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                      : 'bg-[#182030] border-[#2b3750] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {step}h
                </button>
              ))}
            </div>
          </div>

          {/* Detailed steps option */}
          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={isDetailedSteps}
              onChange={(e) => setIsDetailedSteps(e.target.checked)}
              className="w-3.5 h-3.5 rounded bg-slate-900 border-slate-700 text-cyan-500 focus:ring-0"
            />
            <span className="text-[11px] text-slate-400">Detailed steps (first 48h at 1h interval)</span>
          </label>
        </div>
      </div>

      {/* Bottom Bar matching image_0937e581.png */}
      <div className="p-3 border-t border-[#1e2638] bg-[#0e121a] flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] text-slate-400 block font-mono">
            {formattedEstimated}
          </span>
          <span className="text-xs font-bold text-slate-200">
            {gridPoints.toFixed(0)} points
          </span>
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className="px-4 py-2 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shadow-md transition-all active:scale-95 flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add to basket</span>
        </button>
      </div>
    </div>
  );
};
