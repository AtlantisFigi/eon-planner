import type { Category, PlannerData, Preferences } from '../types/planner';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-work', name: 'Work', color: 'sky', order: 0 },
  { id: 'cat-personal', name: 'Personal', color: 'sand', order: 1 },
  { id: 'cat-health', name: 'Health', color: 'sage', order: 2 },
  { id: 'cat-study', name: 'Study', color: 'lavender', order: 3 },
];

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  weekStartsOnMonday: true,
  yearFocusCollapsed: false,
};

export function createDefaultPlannerData(): PlannerData {
  return {
    tasks: [],
    yearPlans: [],
    dailyNotes: {},
    keepNotes: [],
    categories: DEFAULT_CATEGORIES.map((category) => ({ ...category })),
    preferences: { ...DEFAULT_PREFERENCES },
  };
}
