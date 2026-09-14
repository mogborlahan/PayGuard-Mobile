//  PayGuard Design System 
// Refined palette matching the web app's design-taste-frontend system:
// deeper dark base, unified radius scale, tinted shadows, premium feel.

export const Colors = {
  // Brand
  primary: '#080c18',
  accent: '#d4af37',
  accentHover: '#e6c84a',
  accentLight: 'rgba(212, 175, 55, 0.10)',
  accentTrack: 'rgba(212, 175, 55, 0.30)',

  // Status (aligned with web app semantic colors)
  success: '#22c55e',
  successLight: 'rgba(34, 197, 94, 0.10)',
  warning: '#f59e0b',
  warningLight: 'rgba(245, 158, 11, 0.10)',
  danger: '#f87171',
  dangerLight: 'rgba(248, 113, 113, 0.10)',
  dangerBtn: '#ef4444',
  dangerDeep: '#dc2626',
  info: '#60a5fa',
  infoLight: 'rgba(96, 165, 250, 0.10)',
  infoBtn: '#3b82f6',
  pink: '#f472b6',
  pinkLight: 'rgba(244, 114, 182, 0.10)',
  pinkBtn: '#ec4899',
  escrow: '#7C3AED',
  escrowLight: 'rgba(124, 58, 237, 0.10)',

  // Light theme palette — refined depth
  light: {
    bg: '#f8fafc' as string,
    bgSecondary: '#f1f5f9' as string,
    surface: '#ffffff' as string,
    surfaceHover: '#f8fafc' as string,
    border: '#e2e8f0' as string,
    borderLight: '#f1f5f9' as string,
    text: '#0f172a' as string,
    textSecondary: '#475569' as string,
    textMuted: '#6b7280' as string,
    textInverse: '#ffffff' as string,
    inputBg: '#ffffff' as string,
    inputBorder: '#e2e8f0' as string,
    onAccent: '#000000' as string,
    scrim: 'rgba(15, 23, 42, 0.55)' as string,
    skeleton: '#e2e8f0' as string,
  },

  // Dark theme palette — deep fintech dark, no pure black
  dark: {
    bg: '#080c18' as string,
    bgSecondary: '#0f1525' as string,
    surface: '#0f1525' as string,
    surfaceHover: '#161e30' as string,
    border: '#1e2a45' as string,
    borderLight: '#2a3a5c' as string,
    text: '#f0f4fc' as string,
    textSecondary: '#8899b4' as string,
    textMuted: '#7a8ba8' as string,
    textInverse: '#080c18' as string,
    inputBg: '#0d1117' as string,
    inputBorder: '#30363d' as string,
    onAccent: '#000000' as string,
    scrim: 'rgba(0, 0, 0, 0.7)' as string,
    skeleton: '#161e30' as string,
  },
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
  '6xl': 64,
} as const;

export const Radius = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  modal: 16,
  sheet: 20,
  pill: 9999,
} as const;

export const FontFamily = {
  regular: 'Comfortaa-Regular',
  medium: 'Comfortaa-Medium',
  bold: 'Comfortaa-Bold',
  mono: 'JetBrainsMono-Regular, SF Mono, JetBrains Mono, Fira Code, monospace',
  /** Brand logo font — "pg" mark + "payguard" wordmark. Gibed ships one
   * weight; do not pair it with fontWeight > '400' (synthetic bolding). */
  brand: 'Gibed-Regular',
} as const;

export const FontSize = {
  xs2: 11,
  xs: 12,
  sm: 13,
  md: 14,
  lg: 15,
  xl: 16,
  '2xl': 18,
  '3xl': 20,
  '4xl': 24,
  '5xl': 28,
  '6xl': 32,
  '7xl': 40,
} as const;

export const Shadow = {
  sm: {
    shadowColor: '#080c18',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 2,
  },
  md: {
    shadowColor: '#080c18',
    shadowOffset: {width: 0, height: 6},
    shadowOpacity: 0.20,
    shadowRadius: 24,
    elevation: 4,
  },
  lg: {
    shadowColor: '#080c18',
    shadowOffset: {width: 0, height: 12},
    shadowOpacity: 0.30,
    shadowRadius: 40,
    elevation: 8,
  },
} as const;


/** Minimum recommended touch target is 44dp (Android/iOS). Compact controls
 * (28-32dp min-height) rely on this hitSlop so the effective tap area stays
 * >= 44dp: 28dp + 8 + 8 = 44dp, 32dp + 8 + 8 = 48dp */
export const TouchSlop = {
  compact: {top: 8, bottom: 8, left: 4, right: 4},
} as const;
/** The shape of a theme palette (light or dark) */
export type ThemeTokens = typeof Colors.light;
/** @deprecated Use ThemeTokens instead */
export type ThemeColors = typeof Colors.light;
