import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseServices } from '../firebase/config';
import type {
  DailyNote,
  KeepNote,
  PlannerBackup,
  PlannerData,
  Preferences,
  Task,
  YearPlan,
} from '../types/planner';
import { DEFAULT_PREFERENCES } from './defaults';
import { STORAGE_KEYS } from './LocalStorageProvider';
import type { StorageProvider } from './StorageProvider';
import { normalizeFolderList } from '../utils/noteFolders';

const BATCH_LIMIT = 450;

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry !== undefined) {
        result[key] = stripUndefined(entry);
      }
    }
    return result as T;
  }
  return value;
}

function mirrorPreferencesLocally(preferences: Preferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function normalizePreferences(raw: unknown): Preferences {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    return {
      ...DEFAULT_PREFERENCES,
      ...(raw as Partial<Preferences>),
    };
  }
  return { ...DEFAULT_PREFERENCES };
}

function normalizeNoteFoldersDoc(raw: unknown): string[] {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    const folders = (raw as { folders?: unknown }).folders;
    if (Array.isArray(folders)) {
      return normalizeFolderList(folders.filter((item): item is string => typeof item === 'string'));
    }
  }
  return [];
}

type BatchOp =
  | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
  | { type: 'delete'; ref: DocumentReference };

export class FirebaseStorageProvider implements StorageProvider {
  private readonly uid: string;
  private lastTasks = new Map<string, string>();
  private lastYearPlans = new Map<string, string>();
  private lastDailyNotes = new Map<string, string>();
  private lastKeepNotes = new Map<string, string>();
  private lastNoteFoldersJson: string | null = null;
  private lastPreferencesJson: string | null = null;

  constructor(uid: string) {
    this.uid = uid;
  }

  private getDb(): Firestore {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase is not configured.');
    }
    return services.db;
  }

  private userCollection(name: 'tasks' | 'yearPlans' | 'dailyNotes' | 'keepNotes') {
    return collection(this.getDb(), 'users', this.uid, name);
  }

  private userDoc(
    colName: 'tasks' | 'yearPlans' | 'dailyNotes' | 'keepNotes' | 'meta',
    docId: string,
  ) {
    return doc(this.getDb(), 'users', this.uid, colName, docId);
  }

  private async commitOps(ops: BatchOp[]): Promise<void> {
    if (ops.length === 0) return;
    const db = this.getDb();
    for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
      const chunk = ops.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.type === 'set') {
          batch.set(op.ref, op.data);
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
    }
  }

  private buildIdSyncOps<T extends { id: string }>(
    colName: 'tasks' | 'yearPlans' | 'keepNotes',
    items: T[],
    cache: Map<string, string>,
  ): { ops: BatchOp[]; nextCache: Map<string, string> } {
    const nextCache = new Map<string, string>();
    const ops: BatchOp[] = [];

    for (const item of items) {
      const cleaned = stripUndefined(item);
      const json = JSON.stringify(cleaned);
      nextCache.set(item.id, json);
      if (cache.get(item.id) !== json) {
        ops.push({
          type: 'set',
          ref: this.userDoc(colName, item.id),
          data: cleaned as unknown as Record<string, unknown>,
        });
      }
    }

    for (const existingId of cache.keys()) {
      if (!nextCache.has(existingId)) {
        ops.push({
          type: 'delete',
          ref: this.userDoc(colName, existingId),
        });
      }
    }

    return { ops, nextCache };
  }

  private buildDailyNotesSyncOps(
    dailyNotes: Record<string, DailyNote>,
  ): { ops: BatchOp[]; nextCache: Map<string, string> } {
    const nextCache = new Map<string, string>();
    const ops: BatchOp[] = [];

    for (const [dateKey, note] of Object.entries(dailyNotes)) {
      const cleaned = stripUndefined({ ...note, date: dateKey });
      const json = JSON.stringify(cleaned);
      nextCache.set(dateKey, json);
      if (this.lastDailyNotes.get(dateKey) !== json) {
        ops.push({
          type: 'set',
          ref: this.userDoc('dailyNotes', dateKey),
          data: cleaned as unknown as Record<string, unknown>,
        });
      }
    }

    for (const existingDate of this.lastDailyNotes.keys()) {
      if (!nextCache.has(existingDate)) {
        ops.push({
          type: 'delete',
          ref: this.userDoc('dailyNotes', existingDate),
        });
      }
    }

    return { ops, nextCache };
  }

  private async syncById<T extends { id: string }>(
    colName: 'tasks' | 'yearPlans' | 'keepNotes',
    items: T[],
    cache: Map<string, string>,
  ): Promise<void> {
    const { ops, nextCache } = this.buildIdSyncOps(colName, items, cache);
    await this.commitOps(ops);
    cache.clear();
    for (const [id, json] of nextCache.entries()) {
      cache.set(id, json);
    }
  }

  async loadAll(): Promise<PlannerData> {
    const [tasksSnap, yearPlansSnap, dailyNotesSnap, keepNotesSnap, noteFoldersSnap, prefsSnap] =
      await Promise.all([
        getDocs(this.userCollection('tasks')),
        getDocs(this.userCollection('yearPlans')),
        getDocs(this.userCollection('dailyNotes')),
        getDocs(this.userCollection('keepNotes')),
        getDoc(this.userDoc('meta', 'noteFolders')),
        getDoc(this.userDoc('meta', 'preferences')),
      ]);

    const tasks: Task[] = [];
    this.lastTasks.clear();
    for (const docSnap of tasksSnap.docs) {
      const task = stripUndefined({ ...(docSnap.data() as Task), id: docSnap.id });
      if (typeof task.date === 'string') {
        tasks.push(task);
        this.lastTasks.set(task.id, JSON.stringify(task));
      }
    }

    const yearPlans: YearPlan[] = [];
    this.lastYearPlans.clear();
    for (const docSnap of yearPlansSnap.docs) {
      const plan = stripUndefined({ ...(docSnap.data() as YearPlan), id: docSnap.id });
      yearPlans.push(plan);
      this.lastYearPlans.set(plan.id, JSON.stringify(plan));
    }

    const dailyNotes: Record<string, DailyNote> = {};
    this.lastDailyNotes.clear();
    for (const docSnap of dailyNotesSnap.docs) {
      const note = stripUndefined({ ...(docSnap.data() as DailyNote), date: docSnap.id });
      dailyNotes[note.date] = note;
      this.lastDailyNotes.set(note.date, JSON.stringify(note));
    }

    const keepNotes: KeepNote[] = [];
    this.lastKeepNotes.clear();
    for (const docSnap of keepNotesSnap.docs) {
      const note = stripUndefined({ ...(docSnap.data() as KeepNote), id: docSnap.id });
      keepNotes.push(note);
      this.lastKeepNotes.set(note.id, JSON.stringify(note));
    }

    const noteFolders = normalizeNoteFoldersDoc(
      noteFoldersSnap.exists() ? noteFoldersSnap.data() : undefined,
    );
    this.lastNoteFoldersJson = noteFoldersSnap.exists() ? JSON.stringify(noteFolders) : null;

    const preferences = normalizePreferences(prefsSnap.exists() ? prefsSnap.data() : undefined);
    this.lastPreferencesJson = prefsSnap.exists() ? JSON.stringify(preferences) : null;
    mirrorPreferencesLocally(preferences);

    return {
      tasks,
      yearPlans,
      dailyNotes,
      keepNotes,
      noteFolders,
      preferences,
    };
  }

  async saveTasks(tasks: Task[]): Promise<void> {
    await this.syncById('tasks', tasks, this.lastTasks);
  }

  async saveYearPlans(yearPlans: YearPlan[]): Promise<void> {
    await this.syncById('yearPlans', yearPlans, this.lastYearPlans);
  }

  async saveDailyNote(note: DailyNote): Promise<void> {
    const cleaned = stripUndefined(note);
    const json = JSON.stringify(cleaned);
    if (this.lastDailyNotes.get(cleaned.date) === json) {
      return;
    }
    await setDoc(
      this.userDoc('dailyNotes', cleaned.date),
      cleaned as unknown as Record<string, unknown>,
    );
    this.lastDailyNotes.set(cleaned.date, json);
  }

  async saveDailyNotes(dailyNotes: Record<string, DailyNote>): Promise<void> {
    const { ops, nextCache } = this.buildDailyNotesSyncOps(dailyNotes);
    await this.commitOps(ops);
    this.lastDailyNotes = nextCache;
  }

  async saveKeepNotes(keepNotes: KeepNote[]): Promise<void> {
    await this.syncById('keepNotes', keepNotes, this.lastKeepNotes);
  }

  async saveKeepAndDailyNotes(
    keepNotes: KeepNote[],
    dailyNotes: Record<string, DailyNote>,
  ): Promise<void> {
    const keepSync = this.buildIdSyncOps('keepNotes', keepNotes, this.lastKeepNotes);
    const dailySync = this.buildDailyNotesSyncOps(dailyNotes);
    await this.commitOps([...keepSync.ops, ...dailySync.ops]);
    this.lastKeepNotes = keepSync.nextCache;
    this.lastDailyNotes = dailySync.nextCache;
  }

  async saveNoteFolders(noteFolders: string[]): Promise<void> {
    const normalized = normalizeFolderList(noteFolders);
    const json = JSON.stringify(normalized);
    if (this.lastNoteFoldersJson === json) {
      return;
    }
    await setDoc(this.userDoc('meta', 'noteFolders'), { folders: normalized });
    this.lastNoteFoldersJson = json;
  }

  async savePreferences(preferences: Preferences): Promise<void> {
    const cleaned = stripUndefined(preferences);
    mirrorPreferencesLocally(cleaned);
    const json = JSON.stringify(cleaned);
    if (this.lastPreferencesJson === json) {
      return;
    }
    await setDoc(
      this.userDoc('meta', 'preferences'),
      cleaned as unknown as Record<string, unknown>,
    );
    this.lastPreferencesJson = json;
  }

  async replaceAll(data: PlannerData): Promise<void> {
    await Promise.all([
      this.saveTasks(data.tasks),
      this.saveYearPlans(data.yearPlans),
      this.saveDailyNotes(data.dailyNotes),
      this.saveKeepNotes(data.keepNotes),
      this.saveNoteFolders(data.noteFolders),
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

  subscribe(onData: (data: PlannerData) => void): () => void {
    const state: PlannerData = {
      tasks: [],
      yearPlans: [],
      dailyNotes: {},
      keepNotes: [],
      noteFolders: [],
      preferences: { ...DEFAULT_PREFERENCES },
    };

    const ready = {
      tasks: false,
      yearPlans: false,
      dailyNotes: false,
      keepNotes: false,
      noteFolders: false,
      preferences: false,
    };

    const emitIfReady = () => {
      if (
        ready.tasks &&
        ready.yearPlans &&
        ready.dailyNotes &&
        ready.keepNotes &&
        ready.noteFolders &&
        ready.preferences
      ) {
        onData({
          tasks: state.tasks,
          yearPlans: state.yearPlans,
          dailyNotes: state.dailyNotes,
          keepNotes: state.keepNotes,
          noteFolders: state.noteFolders,
          preferences: state.preferences,
        });
      }
    };

    const unsubTasks = onSnapshot(this.userCollection('tasks'), (snap) => {
      const nextTasks: Task[] = [];
      const nextCache = new Map<string, string>();
      for (const docSnap of snap.docs) {
        const task = stripUndefined({ ...(docSnap.data() as Task), id: docSnap.id });
        if (typeof task.date === 'string') {
          nextTasks.push(task);
          nextCache.set(task.id, JSON.stringify(task));
        }
      }
      this.lastTasks = nextCache;
      state.tasks = nextTasks;
      ready.tasks = true;
      emitIfReady();
    });

    const unsubYearPlans = onSnapshot(this.userCollection('yearPlans'), (snap) => {
      const nextPlans: YearPlan[] = [];
      const nextCache = new Map<string, string>();
      for (const docSnap of snap.docs) {
        const plan = stripUndefined({ ...(docSnap.data() as YearPlan), id: docSnap.id });
        nextPlans.push(plan);
        nextCache.set(plan.id, JSON.stringify(plan));
      }
      this.lastYearPlans = nextCache;
      state.yearPlans = nextPlans;
      ready.yearPlans = true;
      emitIfReady();
    });

    const unsubDailyNotes = onSnapshot(this.userCollection('dailyNotes'), (snap) => {
      const nextDailyNotes: Record<string, DailyNote> = {};
      const nextCache = new Map<string, string>();
      for (const docSnap of snap.docs) {
        const note = stripUndefined({ ...(docSnap.data() as DailyNote), date: docSnap.id });
        nextDailyNotes[note.date] = note;
        nextCache.set(note.date, JSON.stringify(note));
      }
      this.lastDailyNotes = nextCache;
      state.dailyNotes = nextDailyNotes;
      ready.dailyNotes = true;
      emitIfReady();
    });

    const unsubKeepNotes = onSnapshot(this.userCollection('keepNotes'), (snap) => {
      const nextKeepNotes: KeepNote[] = [];
      const nextCache = new Map<string, string>();
      for (const docSnap of snap.docs) {
        const note = stripUndefined({ ...(docSnap.data() as KeepNote), id: docSnap.id });
        nextKeepNotes.push(note);
        nextCache.set(note.id, JSON.stringify(note));
      }
      this.lastKeepNotes = nextCache;
      state.keepNotes = nextKeepNotes;
      ready.keepNotes = true;
      emitIfReady();
    });

    const unsubNoteFolders = onSnapshot(this.userDoc('meta', 'noteFolders'), (docSnap) => {
      const folders = normalizeNoteFoldersDoc(docSnap.exists() ? docSnap.data() : undefined);
      this.lastNoteFoldersJson = docSnap.exists() ? JSON.stringify(folders) : null;
      state.noteFolders = folders;
      ready.noteFolders = true;
      emitIfReady();
    });

    const unsubPrefs = onSnapshot(this.userDoc('meta', 'preferences'), (docSnap) => {
      const prefs = normalizePreferences(docSnap.exists() ? docSnap.data() : undefined);
      this.lastPreferencesJson = docSnap.exists() ? JSON.stringify(prefs) : null;
      mirrorPreferencesLocally(prefs);
      state.preferences = prefs;
      ready.preferences = true;
      emitIfReady();
    });

    return () => {
      unsubTasks();
      unsubYearPlans();
      unsubDailyNotes();
      unsubKeepNotes();
      unsubNoteFolders();
      unsubPrefs();
    };
  }
}
