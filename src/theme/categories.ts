import type { CategoryColorToken } from '../types/planner';

export interface CategoryPalette {
  label: string;
  bg: string;
  text: string;
  dot: string;
  border: string;
}

export const CATEGORY_PALETTES: Record<CategoryColorToken, CategoryPalette> = {
  sky: {
    label: 'Sky',
    bg: 'bg-[#E9F1F6] dark:bg-[#1F2D37]',
    text: 'text-[#31556D] dark:text-[#A5C6DC]',
    dot: 'bg-[#5A8AA8] dark:bg-[#7FB0CF]',
    border: 'border-[#D2E2EC] dark:border-[#2C404E]',
  },
  sand: {
    label: 'Sand',
    bg: 'bg-[#F5EFE2] dark:bg-[#312A1F]',
    text: 'text-[#6A5736] dark:text-[#DBC8A4]',
    dot: 'bg-[#B39359] dark:bg-[#CBB07A]',
    border: 'border-[#E7DBC4] dark:border-[#453B2B]',
  },
  sage: {
    label: 'Sage',
    bg: 'bg-[#EBF2EC] dark:bg-[#202E23]',
    text: 'text-[#38593F] dark:text-[#A8CBB0]',
    dot: 'bg-[#638C6C] dark:bg-[#82B08C]',
    border: 'border-[#D4E4D7] dark:border-[#2F4334]',
  },
  lavender: {
    label: 'Lavender',
    bg: 'bg-[#F1ECF6] dark:bg-[#2B2435]',
    text: 'text-[#55426B] dark:text-[#C8B7DF]',
    dot: 'bg-[#866DA6] dark:bg-[#A68EC7]',
    border: 'border-[#DFD5EB] dark:border-[#3E344D]',
  },
  rose: {
    label: 'Rose',
    bg: 'bg-[#F7EBEB] dark:bg-[#342325]',
    text: 'text-[#6E3F44] dark:text-[#DFB3B7]',
    dot: 'bg-[#AE6B72] dark:bg-[#CA8A91]',
    border: 'border-[#EAD4D6] dark:border-[#4A3134]',
  },
  peach: {
    label: 'Peach',
    bg: 'bg-[#F8EDE6] dark:bg-[#34261E]',
    text: 'text-[#734932] dark:text-[#E2BBA4]',
    dot: 'bg-[#BD7A56] dark:bg-[#D59876]',
    border: 'border-[#ECD9CE] dark:border-[#4B362A]',
  },
  mint: {
    label: 'Mint',
    bg: 'bg-[#E8F3F0] dark:bg-[#1E2E2B]',
    text: 'text-[#315B53] dark:text-[#A3CEC5]',
    dot: 'bg-[#549185] dark:bg-[#77B5A9]',
    border: 'border-[#D0E5DF] dark:border-[#2C433E]',
  },
  stone: {
    label: 'Stone',
    bg: 'bg-[#EFECE6] dark:bg-[#2B2926]',
    text: 'text-[#59534B] dark:text-[#C5BEB4]',
    dot: 'bg-[#8D857B] dark:bg-[#A59D92]',
    border: 'border-[#DFDAD1] dark:border-[#3D3A35]',
  },
};

export function getCategoryPalette(token: string): CategoryPalette {
  if (token in CATEGORY_PALETTES) {
    return CATEGORY_PALETTES[token as CategoryColorToken];
  }
  return CATEGORY_PALETTES.stone;
}
