import type { PlannerData, Preferences } from '../types/planner';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  weekStartsOnMonday: true,
  yearFocusCollapsed: false,
  showTimeline: true,
};

export function createDefaultPlannerData(): PlannerData {
  return {
    tasks: [],
    yearPlans: [],
    dailyNotes: {},
    keepNotes: [],
    preferences: { ...DEFAULT_PREFERENCES },
  };
}
