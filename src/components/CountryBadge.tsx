import React from 'react';
import { getCountryName } from '../lib/countries';

interface CountryBadgeProps {
  countryCode?: string | null;
  size?: number;
  className?: string;
}

function renderFlagGraphics(code: string) {
  switch (code) {
    case 'AR':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#74acdf" />
          <rect width="24" height="8" y="8" fill="#ffffff" />
          <rect width="24" height="8" y="16" fill="#74acdf" />
          <circle cx="12" cy="12" r="2.6" fill="#f6b40e" />
        </>
      );
    case 'MX':
      return (
        <>
          <rect width="8" height="24" x="0" fill="#006847" />
          <rect width="8" height="24" x="8" fill="#ffffff" />
          <rect width="8" height="24" x="16" fill="#ce1126" />
          <circle cx="12" cy="12" r="2.5" fill="#7c4a1d" />
          <circle cx="12" cy="12.5" r="1.2" fill="#2e7d32" />
        </>
      );
    case 'ES':
      return (
        <>
          <rect width="24" height="6" y="0" fill="#aa151b" />
          <rect width="24" height="12" y="6" fill="#f1bf00" />
          <rect width="24" height="6" y="18" fill="#aa151b" />
          <rect width="3.5" height="5" x="6.5" y="9.5" rx="1" fill="#aa151b" />
        </>
      );
    case 'CL':
      return (
        <>
          <rect width="24" height="12" y="0" fill="#ffffff" />
          <rect width="24" height="12" y="12" fill="#d52b1e" />
          <rect width="12" height="12" x="0" y="0" fill="#0039a6" />
          <circle cx="6" cy="6" r="2.3" fill="#ffffff" />
        </>
      );
    case 'CO':
      return (
        <>
          <rect width="24" height="12" y="0" fill="#fcd116" />
          <rect width="24" height="6" y="12" fill="#003893" />
          <rect width="24" height="6" y="18" fill="#ce1126" />
        </>
      );
    case 'PE':
      return (
        <>
          <rect width="8" height="24" x="0" fill="#d91023" />
          <rect width="8" height="24" x="8" fill="#ffffff" />
          <rect width="8" height="24" x="16" fill="#d91023" />
        </>
      );
    case 'UY':
      return (
        <>
          <rect width="24" height="24" fill="#ffffff" />
          <rect width="24" height="2.7" y="2.7" fill="#0038a8" />
          <rect width="24" height="2.7" y="8" fill="#0038a8" />
          <rect width="24" height="2.7" y="13.4" fill="#0038a8" />
          <rect width="24" height="2.7" y="18.8" fill="#0038a8" />
          <rect width="10.5" height="10.5" x="0" y="0" fill="#ffffff" />
          <circle cx="5.2" cy="5.2" r="2.7" fill="#fcd116" />
        </>
      );
    case 'VE':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#cf142b" />
          <rect width="24" height="8" y="0" fill="#ffcc00" />
          <rect width="24" height="8" y="8" fill="#00247d" />
          <rect width="24" height="8" y="16" fill="#cf142b" />
          <circle cx="9" cy="12.5" r="0.9" fill="#ffffff" />
          <circle cx="12" cy="11.5" r="0.9" fill="#ffffff" />
          <circle cx="15" cy="12.5" r="0.9" fill="#ffffff" />
        </>
      );
    case 'EC':
      return (
        <>
          <rect width="24" height="12" y="0" fill="#ffdd00" />
          <rect width="24" height="6" y="12" fill="#034ea2" />
          <rect width="24" height="6" y="18" fill="#ed1c24" />
          <circle cx="12" cy="12" r="2.3" fill="#7c4a1d" />
        </>
      );
    case 'BO':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#d52b1e" />
          <rect width="24" height="8" y="8" fill="#f9e300" />
          <rect width="24" height="8" y="16" fill="#007934" />
        </>
      );
    case 'PY':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#d52b1e" />
          <rect width="24" height="8" y="8" fill="#ffffff" />
          <rect width="24" height="8" y="16" fill="#0038a8" />
          <circle cx="12" cy="12" r="2.2" fill="#e5b80b" />
        </>
      );
    case 'CR':
      return (
        <>
          <rect width="24" height="4" y="0" fill="#002b7f" />
          <rect width="24" height="4" y="4" fill="#ffffff" />
          <rect width="24" height="8" y="8" fill="#ce1126" />
          <rect width="24" height="4" y="16" fill="#ffffff" />
          <rect width="24" height="4" y="20" fill="#002b7f" />
        </>
      );
    case 'GT':
      return (
        <>
          <rect width="8" height="24" x="0" fill="#4997d0" />
          <rect width="8" height="24" x="8" fill="#ffffff" />
          <rect width="8" height="24" x="16" fill="#4997d0" />
          <circle cx="12" cy="12" r="2" fill="#2e7d32" />
        </>
      );
    case 'DO':
      return (
        <>
          <rect width="10" height="10" x="0" y="0" fill="#002d62" />
          <rect width="10" height="10" x="14" y="0" fill="#ce1126" />
          <rect width="10" height="10" x="0" y="14" fill="#ce1126" />
          <rect width="10" height="10" x="14" y="14" fill="#002d62" />
          <rect width="24" height="4" y="10" fill="#ffffff" />
          <rect width="4" height="24" x="10" fill="#ffffff" />
        </>
      );
    case 'CU':
      return (
        <>
          <rect width="24" height="4.8" y="0" fill="#002a8f" />
          <rect width="24" height="4.8" y="4.8" fill="#ffffff" />
          <rect width="24" height="4.8" y="9.6" fill="#002a8f" />
          <rect width="24" height="4.8" y="14.4" fill="#ffffff" />
          <rect width="24" height="4.8" y="19.2" fill="#002a8f" />
          <polygon points="0,0 13,12 0,24" fill="#cf142b" />
          <circle cx="4.8" cy="12" r="2" fill="#ffffff" />
        </>
      );
    case 'PA':
      return (
        <>
          <rect width="12" height="12" x="0" y="0" fill="#ffffff" />
          <rect width="12" height="12" x="12" y="0" fill="#d21034" />
          <rect width="12" height="12" x="0" y="12" fill="#005293" />
          <rect width="12" height="12" x="12" y="12" fill="#ffffff" />
          <circle cx="6" cy="6" r="2" fill="#005293" />
          <circle cx="18" cy="18" r="2" fill="#d21034" />
        </>
      );
    case 'SV':
    case 'HN':
    case 'NI':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#0f47af" />
          <rect width="24" height="8" y="8" fill="#ffffff" />
          <rect width="24" height="8" y="16" fill="#0f47af" />
          <circle cx="12" cy="12" r="2.1" fill={code === 'HN' ? '#0073cf' : '#c99700'} />
        </>
      );
    case 'PR':
      return (
        <>
          <rect width="24" height="4.8" y="0" fill="#ed0000" />
          <rect width="24" height="4.8" y="4.8" fill="#ffffff" />
          <rect width="24" height="4.8" y="9.6" fill="#ed0000" />
          <rect width="24" height="4.8" y="14.4" fill="#ffffff" />
          <rect width="24" height="4.8" y="19.2" fill="#ed0000" />
          <polygon points="0,0 13,12 0,24" fill="#0050f0" />
          <circle cx="4.8" cy="12" r="2" fill="#ffffff" />
        </>
      );
    case 'BR':
      return (
        <>
          <rect width="24" height="24" fill="#009c3b" />
          <polygon points="12,3 21,12 12,21 3,12" fill="#ffdf00" />
          <circle cx="12" cy="12" r="4.2" fill="#002776" />
          <path d="M8.5 11.4 Q12 10 15.5 12.2" stroke="#ffffff" strokeWidth="1" fill="none" />
        </>
      );
    case 'US':
      return (
        <>
          <rect width="24" height="24" fill="#b22234" />
          <rect width="24" height="3" y="3" fill="#ffffff" />
          <rect width="24" height="3" y="9" fill="#ffffff" />
          <rect width="24" height="3" y="15" fill="#ffffff" />
          <rect width="24" height="3" y="21" fill="#ffffff" />
          <rect width="12" height="12" x="0" y="0" fill="#3c3b6e" />
          <circle cx="4" cy="4" r="1" fill="#ffffff" />
          <circle cx="8" cy="4" r="1" fill="#ffffff" />
          <circle cx="6" cy="8" r="1" fill="#ffffff" />
        </>
      );
    case 'CA':
      return (
        <>
          <rect width="6" height="24" x="0" fill="#ff0000" />
          <rect width="12" height="24" x="6" fill="#ffffff" />
          <rect width="6" height="24" x="18" fill="#ff0000" />
          <polygon points="12,6 14,11 17,11 14,13 15,17 12,15 9,17 10,13 7,11 10,11" fill="#ff0000" />
        </>
      );
    case 'GB':
      return (
        <>
          <rect width="24" height="24" fill="#012169" />
          <path d="M0 0 L24 24 M24 0 L0 24" stroke="#ffffff" strokeWidth="4" />
          <path d="M0 0 L24 24 M24 0 L0 24" stroke="#c8102e" strokeWidth="2" />
          <rect width="24" height="6" y="9" fill="#ffffff" />
          <rect width="6" height="24" x="9" fill="#ffffff" />
          <rect width="24" height="3.6" y="10.2" fill="#c8102e" />
          <rect width="3.6" height="24" x="10.2" fill="#c8102e" />
        </>
      );
    case 'FR':
      return (
        <>
          <rect width="8" height="24" x="0" fill="#0055a4" />
          <rect width="8" height="24" x="8" fill="#ffffff" />
          <rect width="8" height="24" x="16" fill="#ef4135" />
        </>
      );
    case 'DE':
      return (
        <>
          <rect width="24" height="8" y="0" fill="#000000" />
          <rect width="24" height="8" y="8" fill="#dd0000" />
          <rect width="24" height="8" y="16" fill="#ffce00" />
        </>
      );
    case 'IT':
      return (
        <>
          <rect width="8" height="24" x="0" fill="#009246" />
          <rect width="8" height="24" x="8" fill="#ffffff" />
          <rect width="8" height="24" x="16" fill="#ce2b37" />
        </>
      );
    case 'PT':
      return (
        <>
          <rect width="10" height="24" x="0" fill="#006600" />
          <rect width="14" height="24" x="10" fill="#ff0000" />
          <circle cx="10" cy="12" r="3.5" fill="#ffcc00" />
        </>
      );
    case 'JP':
      return (
        <>
          <rect width="24" height="24" fill="#ffffff" />
          <circle cx="12" cy="12" r="5.5" fill="#bc002d" />
        </>
      );
    default:
      return (
        <>
          <rect width="24" height="24" fill="#1e293b" />
          <circle cx="12" cy="12" r="6" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
        </>
      );
  }
}

export const CountryBadge: React.FC<CountryBadgeProps> = ({
  countryCode,
  size = 18,
  className = '',
}) => {
  const code = (countryCode || '').trim().toUpperCase();
  if (!code) return null;
  const label = getCountryName(code) || code;
  const clipId = React.useId();

  return (
    <span
      title={label}
      aria-label={`País: ${label}`}
      className={`inline-flex items-center justify-center rounded-full overflow-hidden border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.65)] shrink-0 bg-black ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" className="w-full h-full block">
        <defs>
          <clipPath id={clipId}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>{renderFlagGraphics(code)}</g>
      </svg>
    </span>
  );
};
