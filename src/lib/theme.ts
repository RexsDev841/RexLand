import type React from 'react';
import type { ThemeConfig } from '../types';

export const DEFAULT_THEME: ThemeConfig = {
  bgColor: '#090b0a',
  surfaceColor: '#121613',
  accentColor: '#22c55e',
  textColor: '#e5ebe6',
  borderColor: '#28332a',
  borderStyle: 'solid',
  borderWidth: 1,
  borderRadius: 3,
  fontFamily: 'sans',
  bgPattern: 'none',
};

export interface ThemePreset {
  id: string;
  name: string;
  theme: ThemeConfig;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'rexland-classic',
    name: 'RexLand Verde 2009',
    theme: { ...DEFAULT_THEME },
  },
  {
    id: 'cuanto-cabron',
    name: 'Cuánto Cabrón 2010',
    theme: {
      bgColor: '#d4d6d3',
      surfaceColor: '#ffffff',
      accentColor: '#6cb328',
      textColor: '#18181b',
      borderColor: '#9ca3af',
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: 0,
      fontFamily: 'sans',
      bgPattern: 'none',
    },
  },
  {
    id: 'paint-lite',
    name: 'Paint Clásico (Bajo Consumo)',
    theme: {
      bgColor: '#c0c0c0',
      surfaceColor: '#ffffff',
      accentColor: '#008000',
      textColor: '#000000',
      borderColor: '#000000',
      borderStyle: 'solid',
      borderWidth: 2,
      borderRadius: 0,
      fontFamily: 'system',
      bgPattern: 'paint-lite',
    },
  },
  {
    id: 'frutiger-aero',
    name: 'Frutiger Aero (Vista / 7)',
    theme: {
      bgColor: '#0c6b9c',
      surfaceColor: '#eff8ff',
      accentColor: '#0ea5e9',
      textColor: '#082f49',
      borderColor: '#7dd3fc',
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: 12,
      fontFamily: 'sans',
      bgPattern: 'aero-bubbles',
    },
  },
  {
    id: 'matrix-crt',
    name: 'Fósforo CRT 2008',
    theme: {
      bgColor: '#030804',
      surfaceColor: '#08130a',
      accentColor: '#00ff41',
      textColor: '#d4f7dc',
      borderColor: '#166534',
      borderStyle: 'ridge',
      borderWidth: 2,
      borderRadius: 2,
      fontFamily: 'mono',
      bgPattern: 'scanlines',
    },
  },
  {
    id: 'amber-terminal',
    name: 'Terminal Ámbar',
    theme: {
      bgColor: '#0d0905',
      surfaceColor: '#181109',
      accentColor: '#f59e0b',
      textColor: '#fef3c7',
      borderColor: '#78350f',
      borderStyle: 'double',
      borderWidth: 3,
      borderRadius: 0,
      fontFamily: 'retro',
      bgPattern: 'grid',
    },
  },
  {
    id: 'web2-cobalt',
    name: 'Portal Web 2.0',
    theme: {
      bgColor: '#070b12',
      surfaceColor: '#0f172a',
      accentColor: '#38bdf8',
      textColor: '#e2e8f0',
      borderColor: '#1e3a8a',
      borderStyle: 'solid',
      borderWidth: 2,
      borderRadius: 8,
      fontFamily: 'sans',
      bgPattern: 'dots',
    },
  },
  {
    id: 'synth-crimson',
    name: 'Cabina 2010',
    theme: {
      bgColor: '#0e070b',
      surfaceColor: '#1a0e14',
      accentColor: '#fb7185',
      textColor: '#ffe4e6',
      borderColor: '#881337',
      borderStyle: 'dashed',
      borderWidth: 2,
      borderRadius: 4,
      fontFamily: 'typewriter',
      bgPattern: 'stripes',
    },
  },
];

export function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return 0;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  if ([r, g, b].some((n) => Number.isNaN(n))) return 0;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isLightColor(hex: string): boolean {
  return hexLuminance(hex) > 0.52;
}

export function getFontStack(fontFamily: string): string {
  switch (fontFamily) {
    case 'system':
      return "Tahoma, 'MS Sans Serif', Arial, sans-serif";
    case 'mono':
      return "'IBM Plex Mono', monospace";
    case 'serif':
      return "'Playfair Display', Georgia, serif";
    case 'retro':
      return "'VT323', monospace";
    case 'typewriter':
      return "'Courier Prime', monospace";
    default:
      return "'Plus Jakarta Sans', sans-serif";
  }
}

export function getPatternStyle(
  bgPattern: string,
  borderColor: string,
  bgColor?: string,
): React.CSSProperties {
  const tint = `${borderColor}44`;
  switch (bgPattern) {
    case 'aero-bubbles':
      return {
        backgroundImage: `radial-gradient(circle at 18% 15%, rgba(167, 243, 208, 0.45) 0%, transparent 42%), radial-gradient(circle at 82% 20%, rgba(125, 211, 252, 0.55) 0%, transparent 46%), linear-gradient(180deg, ${bgColor || '#0c6b9c'} 0%, #38bdf8 48%, #34d399 100%)`,
        backgroundAttachment: 'fixed',
      };
    case 'grid':
      return {
        backgroundImage: `linear-gradient(to right, ${tint} 1px, transparent 1px), linear-gradient(to bottom, ${tint} 1px, transparent 1px)`,
        backgroundSize: '28px 28px',
      };
    case 'scanlines':
      return {
        backgroundImage: `repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.32) 0px, rgba(0, 0, 0, 0.32) 1px, transparent 1px, transparent 3px)`,
      };
    case 'dots':
      return {
        backgroundImage: `radial-gradient(${tint} 1.5px, transparent 1.5px)`,
        backgroundSize: '18px 18px',
      };
    case 'stripes':
      return {
        backgroundImage: `repeating-linear-gradient(-45deg, ${tint} 0px, ${tint} 2px, transparent 2px, transparent 14px)`,
      };
    default:
      return {};
  }
}

export function buildThemeCssVars(
  theme: Partial<ThemeConfig>,
  bgColorOverride?: string,
): React.CSSProperties {
  const merged: ThemeConfig = {
    ...DEFAULT_THEME,
    ...theme,
  };
  const effectiveBg = bgColorOverride || merged.bgColor;
  const pattern = getPatternStyle(merged.bgPattern, merged.borderColor, effectiveBg);

  const surfaceIsLight = isLightColor(merged.surfaceColor);
  const accentIsLight = isLightColor(merged.accentColor);
  const isAero = merged.bgPattern === 'aero-bubbles';
  const isPaintLite = merged.bgPattern === 'paint-lite';
  const isCuantoCabron =
    !isPaintLite &&
    merged.surfaceColor.toLowerCase() === '#ffffff' &&
    merged.accentColor.toLowerCase() === '#6cb328';

  const headerBg = isPaintLite
    ? '#008000'
    : isAero
      ? 'linear-gradient(180deg, rgba(12, 74, 110, 0.88) 0%, rgba(2, 132, 199, 0.78) 52%, rgba(7, 89, 133, 0.86) 100%)'
      : isCuantoCabron
        ? '#222222'
        : merged.surfaceColor;

  const headerSubBg = isPaintLite
    ? '#c0c0c0'
    : isAero
      ? 'rgba(12, 74, 110, 0.55)'
      : isCuantoCabron
        ? '#2d2d2d'
        : surfaceIsLight
          ? '#e5e7eb'
          : 'rgba(0, 0, 0, 0.25)';

  const headerText = isPaintLite || isAero || isCuantoCabron ? '#ffffff' : merged.textColor;
  const subbarText = isPaintLite ? '#000000' : headerText;

  const surfaceCss = isAero ? 'rgba(239, 248, 255, 0.78)' : merged.surfaceColor;
  const inputBg = isPaintLite
    ? '#ffffff'
    : isAero
      ? 'rgba(255, 255, 255, 0.88)'
      : surfaceIsLight
        ? '#f3f4f6'
        : 'rgba(0, 0, 0, 0.45)';
  const mutedBg = isPaintLite
    ? '#e4e4e4'
    : isAero
      ? 'rgba(224, 242, 254, 0.72)'
      : surfaceIsLight
        ? '#f1f3f2'
        : 'rgba(0, 0, 0, 0.34)';
  const divider = isPaintLite
    ? '#808080'
    : isAero
      ? 'rgba(14, 165, 233, 0.26)'
      : surfaceIsLight
        ? 'rgba(15, 23, 42, 0.14)'
        : 'rgba(255, 255, 255, 0.1)';
  const btnText = isPaintLite ? '#ffffff' : accentIsLight ? '#051b09' : '#ffffff';

  return {
    '--rex-bg': effectiveBg,
    '--rex-surface': surfaceCss,
    '--rex-accent': merged.accentColor,
    '--rex-text': merged.textColor,
    '--rex-border': merged.borderColor,
    '--rex-border-style': merged.borderStyle,
    '--rex-border-width': `${merged.borderWidth}px`,
    '--rex-radius': `${merged.borderRadius}px`,
    '--rex-font': getFontStack(merged.fontFamily),
    '--rex-header-bg': headerBg,
    '--rex-header-subbg': headerSubBg,
    '--rex-header-text': headerText,
    '--rex-subbar-text': subbarText,
    '--rex-input-bg': inputBg,
    '--rex-muted-bg': mutedBg,
    '--rex-divider': divider,
    '--rex-btn-text': btnText,
    backgroundColor: effectiveBg,
    color: merged.textColor,
    fontFamily: getFontStack(merged.fontFamily),
    ...pattern,
  } as React.CSSProperties;
}

export function extractThemeFromUser(u: Partial<ThemeConfig> | null | undefined): ThemeConfig {
  if (!u) return { ...DEFAULT_THEME };
  return {
    bgColor: u.bgColor || DEFAULT_THEME.bgColor,
    surfaceColor: u.surfaceColor || DEFAULT_THEME.surfaceColor,
    accentColor: u.accentColor || DEFAULT_THEME.accentColor,
    textColor: u.textColor || DEFAULT_THEME.textColor,
    borderColor: u.borderColor || DEFAULT_THEME.borderColor,
    borderStyle: u.borderStyle || DEFAULT_THEME.borderStyle,
    borderWidth: typeof u.borderWidth === 'number' ? u.borderWidth : DEFAULT_THEME.borderWidth,
    borderRadius: typeof u.borderRadius === 'number' ? u.borderRadius : DEFAULT_THEME.borderRadius,
    fontFamily: u.fontFamily || DEFAULT_THEME.fontFamily,
    bgPattern: u.bgPattern || DEFAULT_THEME.bgPattern,
  };
}
