import React, { useMemo, useState } from 'react';
import { Search, Smile, X } from 'lucide-react';
import { MEMETICONS, type MemeticonDef } from '../lib/memeticons';

interface MemeticonPickerProps {
  onSelect: (memeticon: MemeticonDef) => void;
  onClose?: () => void;
}

export const MemeticonPicker: React.FC<MemeticonPickerProps> = ({ onSelect, onClose }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MEMETICONS;
    return MEMETICONS.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.keywords.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="p-3 rex-subpanel rex-themed-border rex-bevel space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold rex-accent-text">
          <Smile className="w-3.5 h-3.5" />
          <span>Memeticones ({MEMETICONS.length})</span>
        </div>

        <div className="flex items-center gap-1.5 flex-1 max-w-xs">
          <div className="relative flex-1">
            <Search className="w-3 h-3 opacity-60 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar meme (troll, wojak, chad...)"
              className="w-full pl-6 pr-2 py-1 rex-input text-[11px] focus:outline-none"
            />
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de memeticones"
              className="p-1 rex-dark-btn rex-themed-border cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-[11px] opacity-70 py-3 text-center">
          No hay memeticones que coincidan con "{query}".
        </p>
      ) : (
        <div className="max-h-56 overflow-y-auto grid grid-cols-6 sm:grid-cols-9 md:grid-cols-11 gap-1.5 pr-1">
          {filtered.map((meme) => (
            <button
              key={meme.code}
              type="button"
              title={`${meme.label} ([meme:${meme.code}])`}
              onClick={() => onSelect(meme)}
              className="p-1 bg-white hover:bg-white border border-black/25 hover:border-[#22c55e] rounded-[2px] flex items-center justify-center aspect-square cursor-pointer transition-transform hover:scale-105"
            >
              <img
                src={meme.src}
                alt={meme.label}
                loading="lazy"
                className="w-full h-full object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
