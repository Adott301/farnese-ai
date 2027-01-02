export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export function getEasternSeason(date: Date = new Date()): Season {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const md = month * 100 + day;

  if (md >= 204 && md <= 504) return 'spring';
  if (md >= 505 && md <= 806) return 'summer';
  if (md >= 807 && md <= 1106) return 'autumn';
  return 'winter';
}

export interface SeasonalThemeConfig {
  id: Season;
  labelVi: string;
  labelEn: string;
  gradientClass: string;
  glowClass: string;
}

export const SEASONAL_THEMES: Record<Season, SeasonalThemeConfig> = {
  spring: {
    id: 'spring',
    labelVi: 'Xuân',
    labelEn: 'Spring',
    gradientClass: 'from-pink-300 via-green-300 to-rose-400',
    glowClass: 'shadow-[0_0_28px_-4px_rgba(244,114,182,0.45)]',
  },
  summer: {
    id: 'summer',
    labelVi: 'Hạ',
    labelEn: 'Summer',
    gradientClass: 'from-yellow-300 via-orange-400 to-sky-500',
    glowClass: 'shadow-[0_0_28px_-4px_rgba(251,146,60,0.45)]',
  },
  autumn: {
    id: 'autumn',
    labelVi: 'Thu',
    labelEn: 'Autumn',
    gradientClass: 'from-orange-500 via-amber-600 to-red-500',
    glowClass: 'shadow-[0_0_28px_-4px_rgba(234,88,12,0.45)]',
  },
  winter: {
    id: 'winter',
    labelVi: 'Đông',
    labelEn: 'Winter',
    gradientClass: 'from-blue-300 via-cyan-300 to-indigo-400',
    glowClass: 'shadow-[0_0_28px_-4px_rgba(56,189,248,0.45)]',
  },
};
