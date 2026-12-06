import type {
  Category,
  DailyNote,
  KeepNote,
  PlannerBackup,
  PlannerData,
  Preferences,
  Task,
  YearPlan,
} from '../types/planner';
import type { StorageProvider } from './StorageProvider';
import { DEFAULT_CATEGORIES, DEFAULT_PREFERENCES } from './defaults';

export const STORAGE_KEYS = {
  tasks: 'planner:v1:tasks',
  yearPlans: 'planner:v1:yearPlans',
  dailyNotes: 'planner:v1:dailyNotes',
  keepNotes: 'planner:v1:keepNotes',
  categories: 'planner:v1:categories',
  preferences: 'planner:v1:preferences',
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class LocalStorageProvider implements StorageProvider {
  async loadAll(): Promise<PlannerData> {
    const rawTasks = readJson<unknown>(STORAGE_KEYS.tasks, []);
    const rawYearPlans = readJson<unknown>(STORAGE_KEYS.yearPlans, []);
    const rawDailyNotes = readJson<unknown>(STORAGE_KEYS.dailyNotes, {});
    const rawKeepNotes = readJson<unknown>(STORAGE_KEYS.keepNotes, []);

    const hasStoredCategories = window.localStorage.getItem(STORAGE_KEYS.categories) !== null;
    const rawCategories = hasStoredCategories
      ? readJson<unknown>(STORAGE_KEYS.categories, DEFAULT_CATEGORIES)
      : DEFAULT_CATEGORIES.map((category) => ({ ...category }));

    if (!hasStoredCategories) {
      writeJson(STORAGE_KEYS.categories, rawCategories);
    }

    const rawPreferences = readJson<unknown>(STORAGE_KEYS.preferences, {});
    const preferences: Preferences = {
      ...DEFAULT_PREFERENCES,
      ...(isPlainObject(rawPreferences) ? (rawPreferences as Partial<Preferences>) : {}),
    };

    return {
      tasks: Array.isArray(rawTasks) ? (rawTasks as Task[]) : [],
      yearPlans: Array.isArray(rawYearPlans) ? (rawYearPlans as YearPlan[]) : [],
      dailyNotes: isPlainObject(rawDailyNotes)
        ? (rawDailyNotes as Record<string, DailyNote>)
        : {},
      keepNotes: Array.isArray(rawKeepNotes) ? (rawKeepNotes as KeepNote[]) : [],
      categories: Array.isArray(rawCategories)
        ? (rawCategories as Category[])
        : DEFAULT_CATEGORIES.map((category) => ({ ...category })),
      preferences,
    };
  }

  async saveTasks(tasks: Task[]): Promise<void> {
    writeJson(STORAGE_KEYS.tasks, tasks);
  }

  async saveYearPlans(yearPlans: YearPlan[]): Promise<void> {
    writeJson(STORAGE_KEYS.yearPlans, yearPlans);
  }

  async saveDailyNote(note: DailyNote): Promise<void> {
    const raw = readJson<unknown>(STORAGE_KEYS.dailyNotes, {});
    const dailyNotes = isPlainObject(raw) ? { ...(raw as Record<string, DailyNote>) } : {};
    dailyNotes[note.date] = note;
    writeJson(STORAGE_KEYS.dailyNotes, dailyNotes);
  }

  async saveDailyNotes(dailyNotes: Record<string, DailyNote>): Promise<void> {
    writeJson(STORAGE_KEYS.dailyNotes, dailyNotes);
  }

  async saveKeepNotes(keepNotes: KeepNote[]): Promise<void> {
    writeJson(STORAGE_KEYS.keepNotes, keepNotes);
  }

  async saveCategories(categories: Category[]): Promise<void> {
    writeJson(STORAGE_KEYS.categories, categories);
  }

  async savePreferences(preferences: Preferences): Promise<void> {
    writeJson(STORAGE_KEYS.preferences, preferences);
  }

  async replaceAll(data: PlannerData): Promise<void> {
    await Promise.all([
      this.saveTasks(data.tasks),
      this.saveYearPlans(data.yearPlans),
      this.saveDailyNotes(data.dailyNotes),
      this.saveKeepNotes(data.keepNotes),
      this.saveCategories(data.categories),
      this.savePreferences(data.preferences),
    ]);
  }

  async exportBackup(): Promise<PlannerBackup> {
    const data = await this.loadAll();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
  }
}
