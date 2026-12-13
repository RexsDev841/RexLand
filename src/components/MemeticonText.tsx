import React from 'react';
import { MEMETICON_MAP } from '../lib/memeticons';

interface MemeticonTextProps {
  text: string;
  size?: 'sm' | 'md';
  className?: string;
}

const MEME_TOKEN_REGEX = /(\[meme:[a-z0-9_]+\])/gi;

export const MemeticonText: React.FC<MemeticonTextProps> = ({
  text,
  size = 'md',
  className = '',
}) => {
  const parts = text.split(MEME_TOKEN_REGEX);
  const imgSizeClass = size === 'sm' ? 'h-8 w-8' : 'h-11 w-11';

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('[meme:') && part.endsWith(']')) {
          const code = part.slice(6, -1).toLowerCase();
          const def = MEMETICON_MAP.get(code);
          if (def) {
            return (
              <img
                key={`${code}-${idx}`}
                src={def.src}
                alt={def.label}
                title={def.label}
                loading="lazy"
                className={`inline-block ${imgSizeClass} object-contain align-middle mx-0.5 my-0.5 rounded-[2px] bg-white/95 p-0.5 border border-black/30`}
              />
            );
          }
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
