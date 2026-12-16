import React, { useState } from 'react';
import { RequestItem, ModelCategory } from '../types/squid';
import { Sun, Plus, Trash2, Eye, EyeOff, Wind, Compass, Thermometer, Gauge, ChevronDown, ChevronUp } from 'lucide-react';

interface ForecastCarouselProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  items: RequestItem[];
  activeItemId: string | null;
  onSelectActiveItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onOpenAddModel: () => void;
  onToggleLayer: (itemId: string, layerKey: keyof RequestItem['activeLayers']) => void;
  onToggleVisibility: (itemId: string) => void;
}

export const ForecastCarousel: React.FC<ForecastCarouselProps> = ({
  isOpen,
  onToggleOpen,
  items,
  activeItemId,
  onSelectActiveItem,
  onRemoveItem,
  onOpenAddModel,
  onToggleLayer,
  onToggleVisibility,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('All');

  if (!isOpen) return null;

  const filteredItems = items.filter((item) => {
    if (activeCategory === 'All') return true;
    return item.model.category === activeCategory;
  });

  const activeItem = items.find((i) => i.id === activeItemId) || items[0];

  return (
    <div className="absolute bottom-16 left-0 right-0 z-[1050] max-w-xl mx-auto px-4 pointer-events-auto">
      <div className="bg-[#121620]/95 backdrop-blur-md border border-[#2b3750] rounded-2xl shadow-2xl overflow-hidden text-slate-200">
        {/* Header bar matching image_b930c02b.png */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1e2638]">
          {/* Title */}
          <div className="flex items-center gap-2">
            <Sun className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold text-white tracking-wide">Forecasts</h3>
          </div>

          {/* Category Tabs: All, Wind, Current, Wave */}
          <div className="flex items-center gap-1">
            {['All', 'Wind', 'Current', 'Wave'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 text-xs rounded-md font-semibold transition-colors ${
                  activeCategory === cat
                    ? 'bg-[#1b2336] text-white border border-[#2e3b56]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Right Action buttons: Trash, + Add model, Collapse chevron */}
          <div className="flex items-center gap-2">
            {activeItem && (
              <button
                type="button"
                onClick={() => onRemoveItem(activeItem.id)}
                title="Supprimer la prévision"
                className="p-1.5 rounded-lg bg-[#182030] text-slate-400 hover:text-rose-400 border border-[#2b3750] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAddModel}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-950 font-bold text-xs hover:bg-slate-200 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add model</span>
            </button>

            <button
              type="button"
              onClick={onToggleOpen}
              className="p-1 text-slate-400 hover:text-white transition-colors"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Carousel Content */}
        <div className="p-3">
          {filteredItems.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400 space-y-2">
              <p>Aucune prévision chargée dans cette catégorie.</p>
              <button
                type="button"
                onClick={onOpenAddModel}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-bold hover:bg-cyan-400 inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter un modèle</span>
              </button>
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-thin">
              {filteredItems.map((item) => {
                const isSelected = item.id === (activeItem?.id || '');

                return (
                  <div
                    key={item.id}
                    onClick={() => onSelectActiveItem(item.id)}
                    className={`relative p-3 rounded-xl border transition-all cursor-pointer min-w-[280px] sm:min-w-[320px] flex-1 ${
                      isSelected
                        ? 'border-[#f59e0b] shadow-lg ring-1 ring-[#f59e0b]/40'
                        : 'border-[#26334d] hover:border-[#3b4c70] opacity-80'
                    }`}
                    style={{
                      backgroundColor: item.model.color || '#8c622b',
                      backgroundImage: 'linear-gradient(135deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.65) 100%)',
                    }}
                  >
                    {/* Top Row: Title, Outdated badge, Eye visibility toggle */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-white drop-shadow-sm">
                          {item.model.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.status === 'outdated' && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded font-bold bg-[#0284c7] text-white shadow-sm">
                            Outdated
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleVisibility(item.id);
                          }}
                          title={item.visible ? 'Masquer du tracé' : 'Afficher sur la carte'}
                          className="p-1 rounded text-white/80 hover:text-white transition-colors"
                        >
                          {item.visible ? (
                            <Eye className="w-4 h-4" />
                          ) : (
                            <EyeOff className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Variable Layer Toggle Pills (faithful to image_b930c02b.png) */}
                    <div className="flex items-center gap-1.5 mt-3 pt-2 border-t border-white/10">
                      {/* 1. Wind Heatmap */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayer(item.id, 'windHeatmap');
                        }}
                        title="Vitesse du vent (gradient coloré)"
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${
                          item.activeLayers.windHeatmap
                            ? 'bg-black/50 border-white/50 text-white shadow-inner ring-1 ring-cyan-400'
                            : 'bg-black/30 border-transparent text-white/40 opacity-50 hover:opacity-100'
                        }`}
                      >
                        <Wind className="w-3.5 h-3.5" />
                        <div className="w-4 h-2.5 rounded-sm bg-gradient-to-r from-blue-500 via-emerald-400 to-rose-500" />
                      </button>

                      {/* 2. Wind Streamlines */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayer(item.id, 'windStreamlines');
                        }}
                        title="Lignes de courant du vent (particules animées)"
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${
                          item.activeLayers.windStreamlines
                            ? 'bg-black/50 border-white/50 text-white shadow-inner ring-1 ring-cyan-400'
                            : 'bg-black/30 border-transparent text-white/40 opacity-50 hover:opacity-100'
                        }`}
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <div className="w-4 h-2.5 rounded-sm bg-slate-900 border border-white/30" />
                      </button>

                      {/* 3. Wind Gust */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayer(item.id, 'windGust');
                        }}
                        title="Rafales de vent"
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${
                          item.activeLayers.windGust
                            ? 'bg-black/50 border-white/50 text-white shadow-inner ring-1 ring-cyan-400'
                            : 'bg-black/30 border-transparent text-white/40 opacity-50 hover:opacity-100'
                        }`}
                      >
                        <span className="text-[10px] font-bold">🚩</span>
                        <div className="w-4 h-2.5 rounded-sm bg-gradient-to-r from-amber-500 to-rose-600" />
                      </button>

                      {/* 4. Temperature */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayer(item.id, 'temperature');
                        }}
                        title="Température de l'air"
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${
                          item.activeLayers.temperature
                            ? 'bg-black/50 border-white/50 text-white shadow-inner ring-1 ring-cyan-400'
                            : 'bg-black/30 border-transparent text-white/40 opacity-50 hover:opacity-100'
                        }`}
                      >
                        <Thermometer className="w-3.5 h-3.5" />
                        <div className="w-4 h-2.5 rounded-sm bg-gradient-to-r from-cyan-400 to-amber-500" />
                      </button>

                      {/* 5. Pressure Isobars */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayer(item.id, 'pressureIsobars');
                        }}
                        title="Isobares de pression au niveau de la mer"
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${
                          item.activeLayers.pressureIsobars
                            ? 'bg-black/50 border-white/50 text-white shadow-inner ring-1 ring-cyan-400'
                            : 'bg-black/30 border-transparent text-white/40 opacity-50 hover:opacity-100'
                        }`}
                      >
                        <Gauge className="w-3.5 h-3.5" />
                        <span className="text-[10px] font-mono font-bold">hPa</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
