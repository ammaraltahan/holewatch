export interface AppPalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  emerald: string;
  emeraldBg: string;
  emeraldBorder: string;
  crimson: string;
  crimsonBg: string;
  crimsonBorder: string;
  amber: string;
  amberBg: string;
  amberBorder: string;
  primaryBtn: string;
  primaryBtnText: string;
  tabBarBg: string;
}

export const LIGHT_PALETTE: AppPalette = {
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F5F9',
  border: '#E2E8F0',
  text: '#0F172A',
  textMuted: '#475569',
  textSubtle: '#64748B',
  emerald: '#059669',
  emeraldBg: '#ECFDF5',
  emeraldBorder: '#A7F3D0',
  crimson: '#E11D48',
  crimsonBg: '#FFF1F2',
  crimsonBorder: '#FECDD3',
  amber: '#D97706',
  amberBg: '#FFFBEB',
  amberBorder: '#FDE68A',
  primaryBtn: '#0F172A',
  primaryBtnText: '#FFFFFF',
  tabBarBg: '#FFFFFF',
};

export const DARK_PALETTE: AppPalette = {
  bg: '#090D16',
  surface: '#111827',
  surfaceAlt: '#1E293B',
  border: '#1F2937',
  text: '#F8FAFC',
  textMuted: '#CBD5E1',
  textSubtle: '#94A3B8',
  emerald: '#34D399',
  emeraldBg: '#064E3B',
  emeraldBorder: '#065F46',
  crimson: '#FB7185',
  crimsonBg: '#4C0519',
  crimsonBorder: '#881337',
  amber: '#FBBF24',
  amberBg: '#451A03',
  amberBorder: '#78350F',
  primaryBtn: '#10B981',
  primaryBtnText: '#052E16',
  tabBarBg: '#0F172A',
};
