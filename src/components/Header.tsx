import React from 'react';
import { Wind, BookOpen } from 'lucide-react';

interface HeaderProps {
  onOpenGuide: () => void;
  onOpenAutomation: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenGuide, onOpenAutomation }) => {
  return (
    <header className="sticky top-0 z-[1100] w-full bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-4 sm:px-6 py-3.5">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#"
          className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-100 hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0"
        >
          <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400">
            <Wind className="w-5 h-5" />
          </div>
          <span>AvelBraz Web</span>
        </a>

        {/* Zone 2: 4-5 concise single-line text links */}
        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-400">
          <a
            href="#modeles"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Modèles
          </a>
          <a
            href="#emprise"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Emprise & Carte
          </a>
          <a
            href="#temporel"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Variables & Pas
          </a>
          <a
            href="#calculateur"
            className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Calculateur
          </a>
          <button
            type="button"
            onClick={onOpenAutomation}
            className="hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Automatisation Bord
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenGuide}
            className="px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800/80 hover:bg-slate-700 hover:text-white border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
            <span>Guide Routage & OpenCPN</span>
          </button>
        </div>
      </div>
    </header>
  );
};
