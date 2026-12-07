import type {
  DailyNote,
  KeepNote,
  PlannerBackup,
  PlannerData,
  Preferences,
  Task,
  YearPlan,
} from '../types/planner';

export interface StorageProvider {
  loadAll(): Promise<PlannerData>;
  saveTasks(tasks: Task[]): Promise<void>;
  saveYearPlans(yearPlans: YearPlan[]): Promise<void>;
  saveDailyNote(note: DailyNote): Promise<void>;
  saveDailyNotes(dailyNotes: Record<string, DailyNote>): Promise<void>;
  saveKeepNotes(keepNotes: KeepNote[]): Promise<void>;
  saveKeepAndDailyNotes(
    keepNotes: KeepNote[],
    dailyNotes: Record<string, DailyNote>,
  ): Promise<void>;
  saveNoteFolders(noteFolders: string[]): Promise<void>;
  savePreferences(preferences: Preferences): Promise<void>;
  replaceAll(data: PlannerData): Promise<void>;
  exportBackup(): Promise<PlannerBackup>;
  subscribe?(onData: (data: PlannerData) => void): () => void;
}
