import React from 'react';
import { CountryBadge } from './CountryBadge';

interface AvatarBoxProps {
  displayName: string;
  avatarUrl?: string;
  avatarColor?: string;
  countryCode?: string | null;
  roundedFull?: boolean;
  sizeClass?: string;
  textClass?: string;
  badgeSize?: number;
}

export const AvatarBox: React.FC<AvatarBoxProps> = ({
  displayName,
  avatarUrl,
  avatarColor = '#16a34a',
  countryCode,
  roundedFull = false,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
  badgeSize = 15,
}) => {
  const initial = (displayName || '?').slice(0, 1).toUpperCase();
  const radiusClass = roundedFull ? 'rounded-full' : 'rounded-sm';

  return (
    <div className={`relative inline-flex shrink-0 ${sizeClass}`}>
      <div
        className={`w-full h-full ${radiusClass} overflow-hidden flex items-center justify-center font-bold text-black border border-white/25`}
        style={{ backgroundColor: avatarUrl ? '#000' : avatarColor }}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className={textClass}>{initial}</span>
        )}
      </div>
      {countryCode ? (
        <CountryBadge
          countryCode={countryCode}
          size={badgeSize}
          className="absolute -top-1 -right-1 z-10"
        />
      ) : null}
    </div>
  );
};
