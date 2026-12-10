export type BoardThemeId = 'classic' | 'wood' | 'ocean' | 'midnight';

export interface BoardTheme {
  id: BoardThemeId;
  nameAr: string;
  light: string;
  dark: string;
  useBoardImage?: boolean;
  lastMoveTint: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  classic: {
    id: 'classic',
    nameAr: 'كلاسيك أخضر',
    light: '#EBECD0',
    dark: '#739552',
    useBoardImage: true,
    lastMoveTint: 'rgba(246, 246, 105, 0.52)',
  },
  wood: {
    id: 'wood',
    nameAr: 'خشبي فاخر',
    light: '#F0D9B5',
    dark: '#B58863',
    useBoardImage: false,
    lastMoveTint: 'rgba(255, 224, 102, 0.50)',
  },
  ocean: {
    id: 'ocean',
    nameAr: 'أزرق احترافي',
    light: '#EAE9D2',
    dark: '#4B7399',
    useBoardImage: false,
    lastMoveTint: 'rgba(130, 200, 255, 0.48)',
  },
  midnight: {
    id: 'midnight',
    nameAr: 'داكن ليلي',
    light: '#C5CBD3',
    dark: '#4F5B66',
    useBoardImage: false,
    lastMoveTint: 'rgba(129, 182, 76, 0.48)',
  },
};

export const BOARD_THEME_LIST: BoardTheme[] = [
  BOARD_THEMES.classic,
  BOARD_THEMES.wood,
  BOARD_THEMES.ocean,
  BOARD_THEMES.midnight,
];
