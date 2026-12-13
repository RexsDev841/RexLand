import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  ratingSum: number;
  ratingCount: number;
  userRating?: number;
  onRate: (stars: number) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export const StarRating: React.FC<StarRatingProps> = ({
  ratingSum,
  ratingCount,
  userRating = 0,
  onRate,
  size = 'sm',
  disabled = false,
}) => {
  const [hoverStar, setHoverStar] = useState<number>(0);

  const avg = ratingCount > 0 ? ratingSum / ratingCount : 0;
  const displayStars = hoverStar > 0 ? hoverStar : userRating > 0 ? userRating : Math.round(avg);
  const starSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <div
      className="inline-flex items-center gap-2 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="inline-flex items-center gap-0.5"
        onMouseLeave={() => setHoverStar(0)}
        role="group"
        aria-label="Calificación de 1 a 5 estrellas"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= displayStars;
          const isUserSelected = hoverStar === 0 && userRating > 0 && star <= userRating;
          return (
            <button
              key={star}
              type="button"
              disabled={disabled}
              title={`Calificar con ${star} ${star === 1 ? 'estrella' : 'estrellas'}`}
              aria-label={`Calificar con ${star} ${star === 1 ? 'estrella' : 'estrellas'}`}
              onMouseEnter={() => setHoverStar(star)}
              onClick={(e) => {
                e.stopPropagation();
                onRate(star);
              }}
              className="p-0.5 transition-transform duration-100 hover:scale-110 cursor-pointer disabled:opacity-50"
            >
              <Star
                className={`${starSize} transition-colors ${
                  filled
                    ? isUserSelected || hoverStar > 0
                      ? 'fill-[#4ade80] text-[#4ade80]'
                      : 'fill-[#22c55e] text-[#22c55e]'
                    : 'text-[#48544a] fill-transparent hover:text-[#22c55e]/70'
                }`}
              />
            </button>
          );
        })}
      </div>

      <span className="text-[11px] font-mono-nums text-[#95a497] whitespace-nowrap">
        <span className="text-[#e5ebe6] font-semibold">
          {ratingCount > 0 ? avg.toFixed(1) : '—'}
        </span>
        <span className="text-[#627064] ml-1">({ratingCount})</span>
        {userRating > 0 && (
          <span className="text-[#4ade80] ml-1.5">· Tu voto: {userRating}★</span>
        )}
      </span>
    </div>
  );
};
