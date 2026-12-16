import React, { useState } from 'react';
import { RequestItem } from '../types/squid';
import { X, Plus, Trash2, Download, ChevronDown, Lock } from 'lucide-react';

interface RequestHubSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  items: RequestItem[];
  onOpenAddModel: () => void;
  onRemoveItem: (id: string) => void;
  onDownloadAll: () => void;
  onSelectPreset: (presetName: string) => void;
  isDownloading?: boolean;
}

export const RequestHubSidebar: React.FC<RequestHubSidebarProps> = ({
  isOpen,
  onClose,
  items,
  onOpenAddModel,
  onRemoveItem,
  onDownloadAll,
  onSelectPreset,
  isDownloading = false,
}) => {
  const [filter, setFilter] = useState<'all' | 'outdated' | 'wind'>('outdated');
  const [isPresetMenuOpen, setIsPresetMenuOpen] = useState(false);

  if (!isOpen) return null;

  // Filter items
  const filteredItems = items.filter((item) => {
    if (filter === 'outdated') return item.status === 'outdated';
    if (filter === 'wind') return item.model.category === 'Wind';
    return true;
  });

  // Calculate total size
  const totalEstimatedBytes = items.reduce((acc, curr) => acc + curr.estimatedSizeBytes, 0);
  const formattedSize =
    totalEstimatedBytes < 1024 * 1024
      ? `${(totalEstimatedBytes / 1024).toFixed(2)} kB`
      : `${(totalEstimatedBytes / (1024 * 1024)).toFixed(2)} MB`;

  return (
    <div className="absolute top-0 bottom-0 left-0 z-[1100] w-80 bg-[#121620] border-r border-[#1e2638] flex flex-col shadow-2xl text-slate-200 animate-in slide-in-from-left duration-200 select-none">
      {/* Top Header matching image_64e50586.png */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#1b2232]">
        <h2 className="text-base font-bold text-white tracking-tight">Request Hub</h2>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#1e2638] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Forecast Section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
            <span className="flex items-center gap-1.5 cursor-pointer">
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Forecast</span>
              <span className="text-[11px] text-slate-400 font-normal">
                {items.length} selected
              </span>
            </span>
            <button
              type="button"
              onClick={onOpenAddModel}
              title="Ajouter un modèle"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#1e2638] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Model Cards matching the exact ochre card from image_64e50586.png */}
          <div className="space-y-2">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg bg-[#96672d] border border-[#a87434] transition-all relative group shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-white leading-tight">
                      {item.model.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-100/90 mt-1">
                      <span>{item.selectedVariables.length} variables</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.timeFrameDays} days</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {(item.estimatedSizeBytes / 1024).toFixed(2)} kB
                      </span>
                    </div>
                  </div>

                  {/* Outdated Status Badge matching image_64e50586.png */}
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded font-bold shrink-0 bg-[#0284c7] text-white shadow-sm">
                    {item.status === 'outdated' ? 'Outdated' : 'Ready'}
                  </span>
                </div>

                {/* Delete button on hover */}
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  title="Supprimer du panier"
                  className="absolute right-2 bottom-1.5 p-1 text-amber-200/60 hover:text-white transition-colors opacity-0 group-hover:opacity-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            {filteredItems.length === 0 && (
              <div className="text-center py-6 px-4 border border-dashed border-[#222b3d] rounded-xl text-xs text-slate-400 space-y-2">
                <p>Aucun modèle dans cette vue.</p>
                <button
                  type="button"
                  onClick={onOpenAddModel}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-bold text-xs hover:bg-cyan-400 transition-colors inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter un modèle</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Observations Section matching image_64e50586.png */}
        <div className="pt-2 border-t border-[#1b2232] space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 cursor-pointer">
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            <span>Observations</span>
          </div>
          <div className="flex items-center gap-2 p-2.5 rounded-lg text-[11px] text-slate-500">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>This feature is not included in your subscription.</span>
          </div>
        </div>
      </div>

      {/* Bottom Filter Tabs matching image_64e50586.png */}
      <div className="px-3 py-2 border-t border-[#1b2232] flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
              filter === 'all'
                ? 'bg-[#1e2638] text-white border border-[#303d58]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter('outdated')}
            className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
              filter === 'outdated'
                ? 'bg-[#2a2215] text-[#fbbf24] border border-[#92632b]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Outdated
          </button>
          <button
            type="button"
            onClick={() => setFilter('wind')}
            className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
              filter === 'wind'
                ? 'bg-[#1e2638] text-white border border-[#303d58]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Wind
          </button>
        </div>

        <button
          type="button"
          onClick={() => items.forEach((i) => onRemoveItem(i.id))}
          title="Vider le panier"
          className="p-1.5 text-slate-500 hover:text-rose-400 rounded transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Action Footer Bar matching image_64e50586.png */}
      <div className="p-3 border-t border-[#1b2232] bg-[#0d1017] flex items-center justify-between gap-2">
        <div className="relative">
          <span className="text-[10px] text-slate-400 block font-mono">
            {formattedSize} Estimated
          </span>
          <button
            type="button"
            onClick={() => setIsPresetMenuOpen(!isPresetMenuOpen)}
            className="flex items-center gap-1 text-xs text-slate-300 hover:text-white font-medium"
          >
            <span>&star; Select preset</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {isPresetMenuOpen && (
            <div className="absolute bottom-full left-0 mb-1 w-48 bg-[#181f2e] border border-[#2b3750] rounded-lg shadow-xl p-1 z-50 text-xs">
              {[
                'Bretagne & Manche',
                'Golfe de Gascogne',
                'Atlantique Nord',
                'Méditerranée',
                'Offshore Fast Update',
              ].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    onSelectPreset(p);
                    setIsPresetMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-[#232c40] text-slate-200 rounded"
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Big White/Lavender Download button matching image_64e50586.png */}
        <button
          type="button"
          onClick={onDownloadAll}
          disabled={items.length === 0 || isDownloading}
          className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all shadow-md flex items-center gap-1.5 ${
            items.length > 0
              ? 'bg-[#e2e8f0] hover:bg-white text-[#0f172a] cursor-pointer active:scale-95'
              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
          }`}
        >
          {isDownloading ? (
            <div className="w-3 h-3 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5 text-slate-800" />
          )}
          <span>Download ({items.length})</span>
        </button>
      </div>
    </div>
  );
};
