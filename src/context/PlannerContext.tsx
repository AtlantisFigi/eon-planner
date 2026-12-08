import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createDefaultPlannerData,
  localStorageProvider,
  STORAGE_KEYS,
  type StorageProvider,
} from '../storage';
import type {
  DailyNote,
  KeepNote,
  NavTab,
  PlannerBackup,
  PlannerData,
  Preferences,
  RecurrenceRule,
  Task,
  YearPlan,
} from '../types/planner';
import { mergePlannerData, syncDailyAndKeepNotes } from '../utils/backup';
import { createId, getTodayKey } from '../utils/date';
import {
  getParentFolder,
  isFolderOrDescendant,
  normalizeFolderList,
  normalizeFolderPath,
  renameFolderPath,
} from '../utils/noteFolders';
import {
  extractLinkedTaskItemsFromMarkdown,
  syncTaskIntoMarkdown,
  unlinkTaskFromMarkdown,
} from '../utils/noteMarkdown';
import { replaceMentionTitleInText } from '../utils/noteMentions';
import { isCalendarEvent } from '../utils/recurrence';

export interface CreateTaskInput {
  title: string;
  date: string;
  notes?: string;
  completed?: boolean;
  allDay?: boolean;
  startTime?: string;
  durationMinutes?: number;
  recurrence?: RecurrenceRule;
  sourceNoteId?: string;
}

export type UpdateTaskPatch = Partial<
  Pick<
    Task,
    | 'title'
    | 'notes'
    | 'date'
    | 'completed'
    | 'order'
    | 'allDay'
    | 'startTime'
    | 'durationMinutes'
    | 'recurrence'
    | 'excludedDates'
    | 'sourceNoteId'
  >
>;

export type PlannerViewCommand =
  | { kind: 'focus-tasks-day' }
  | { kind: 'focus-calendar-day' }
  | { kind: 'open-task-modal'; taskId: string; occurrenceDate: string }
  | { kind: 'create-todo-modal'; date: string; initialTitle?: string }
  | { kind: 'open-event-modal'; taskId: string; occurrenceDate: string }
  | { kind: 'create-event-modal'; date: string; startTime?: string; initialTitle?: string };

interface PlannerContextValue {
  data: PlannerData;
  isLoaded: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  activeNoteId: string | null;
  setActiveNoteId: (id: string | null) => void;
  openNote: (noteId: string) => void;
  openTaskDate: (task: Task) => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  isCommandPaletteOpen: boolean;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleCommandPalette: () => void;
  pendingViewCommand: PlannerViewCommand | null;
  consumeViewCommand: () => void;
  jumpToDate: (dateKey: string, targetTab?: 'tasks' | 'calendar') => void;
  openTaskModal: (task: Task, occurrenceDate?: string) => void;
  openCreateModal: (
    kind: 'todo' | 'event',
    options?: { date?: string; startTime?: string; initialTitle?: string },
  ) => void;
  openYearPlan: (year: number) => void;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleYearFocus: () => Promise<void>;
  toggleTimeline: () => Promise<void>;
  addTask: (input: CreateTaskInput) => Promise<Task | null>;
  updateTask: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  toggleTaskCompleted: (id: string, occurrenceDate?: string) => Promise<void>;
  skipTaskOccurrence: (id: string, occurrenceDate: string) => Promise<void>;
  moveTaskToDate: (id: string, targetDate: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  reorderTasks: (date: string, orderedTaskIds: string[]) => Promise<void>;
  rolloverTasksToDate: (taskIds: string[], targetDate: string) => Promise<void>;
  saveDailyNote: (date: string, content: string) => Promise<void>;
  addYearPlan: (year: number, initial?: { title?: string; description?: string }) => Promise<YearPlan>;
  updateYearPlan: (
    id: string,
    patch: Partial<Pick<YearPlan, 'title' | 'description' | 'order'>>,
  ) => Promise<void>;
  deleteYearPlan: (id: string) => Promise<void>;
  reorderYearPlans: (year: number, orderedIds: string[]) => Promise<void>;
  addNote: (initial?: { title?: string; content?: string; folder?: string }) => Promise<KeepNote>;
  updateNote: (
    id: string,
    patch: Partial<Pick<KeepNote, 'title' | 'content' | 'pinned' | 'folder'>>,
  ) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  restoreNote: (note: KeepNote, dailyNote?: DailyNote) => Promise<void>;
  createNoteFolder: (folderPath: string) => Promise<string | null>;
  renameNoteFolder: (oldPath: string, newPath: string) => Promise<string | null>;
  deleteNoteFolder: (
    folderPath: string,
    mode: 'move-to-root' | 'delete-notes',
  ) => Promise<void>;
  exportBackup: () => Promise<PlannerBackup>;
  importBackup: (incoming: PlannerData, mode: 'merge' | 'replace') => Promise<PlannerData>;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

interface PlannerProviderProps {
  children: ReactNode;
  storage?: StorageProvider;
}

function cleanOptionalTaskFields(task: Task): Task {
  const cleaned: Task = {
    id: task.id,
    title: task.title,
    date: task.date,
    completed: task.completed,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };

  if (task.notes !== undefined && task.notes.trim() !== '') {
    cleaned.notes = task.notes;
  }
  if (task.completedDates !== undefined && task.completedDates.length > 0) {
    cleaned.completedDates = task.completedDates;
  }
  if (task.excludedDates !== undefined && task.excludedDates.length > 0) {
    cleaned.excludedDates = task.excludedDates;
  }
  if (typeof task.order === 'number') {
    cleaned.order = task.order;
  }
  if (task.allDay) {
    cleaned.allDay = true;
  } else if (task.startTime !== undefined && task.startTime !== '') {
    cleaned.startTime = task.startTime;
    cleaned.durationMinutes = task.durationMinutes ?? 60;
  }
  if (task.recurrence !== undefined) {
    cleaned.recurrence = {
      frequency: task.recurrence.frequency,
      ...(typeof task.recurrence.interval === 'number'
        ? { interval: task.recurrence.interval }
        : {}),
      ...(task.recurrence.endDate ? { endDate: task.recurrence.endDate } : {}),
    };
  }
  if (task.sourceNoteId !== undefined && task.sourceNoteId.trim() !== '') {
    cleaned.sourceNoteId = task.sourceNoteId.trim();
  }

  return cleaned;
}

function getNextTodoOrder(tasks: Task[], date: string): number {
  let maxOrder = -1;
  for (const task of tasks) {
    if (task.date === date && !isCalendarEvent(task)) {
      if (typeof task.order === 'number') {
        maxOrder = Math.max(maxOrder, task.order);
      } else {
        maxOrder = Math.max(maxOrder, 0);
      }
    }
  }
  return maxOrder + 1;
}

function getDailyNoteId(date: string): string {
  return `daily-${date}`;
}

function isLinkedToDailyDate(note: KeepNote, date: string): boolean {
  return note.dailyDate === date || note.id === getDailyNoteId(date);
}

function getLinkedDailyDate(note: KeepNote): string | undefined {
  if (note.dailyDate) return note.dailyDate;
  if (note.id.startsWith('daily-')) return note.id.slice('daily-'.length);
  return undefined;
}

export function PlannerProvider({
  children,
  storage = localStorageProvider,
}: PlannerProviderProps) {
  const [data, setData] = useState<PlannerData>(() => createDefaultPlannerData());
  const dataRef = useRef<PlannerData>(data);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('tasks');
  const activeTabRef = useRef<NavTab>(activeTab);
  activeTabRef.current = activeTab;
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [pendingViewCommand, setPendingViewCommand] = useState<PlannerViewCommand | null>(null);
  const lastNonEmptyTitleRef = useRef<Map<string, string>>(new Map());

  const openCommandPalette = useCallback(() => setIsCommandPaletteOpen(true), []);
  const closeCommandPalette = useCallback(() => setIsCommandPaletteOpen(false), []);
  const toggleCommandPalette = useCallback(
    () => setIsCommandPaletteOpen((prev) => !prev),
    [],
  );
  const consumeViewCommand = useCallback(() => setPendingViewCommand(null), []);

  const openNote = useCallback((noteId: string) => {
    setActiveNoteId(noteId);
    setActiveTab('notes');
  }, []);

  const openTaskDate = useCallback((task: Task) => {
    setSelectedDate(task.date);
    setActiveTab(isCalendarEvent(task) ? 'calendar' : 'tasks');
  }, []);

  const jumpToDate = useCallback((dateKey: string, targetTab?: 'tasks' | 'calendar') => {
    const dest = targetTab ?? (activeTabRef.current === 'calendar' ? 'calendar' : 'tasks');
    setSelectedDate(dateKey);
    setActiveTab(dest);
    setPendingViewCommand({
      kind: dest === 'calendar' ? 'focus-calendar-day' : 'focus-tasks-day',
    });
  }, []);

  const openTaskModal = useCallback((task: Task, occurrenceDate?: string) => {
    const occDate = occurrenceDate ?? task.date;
    const isEvent = isCalendarEvent(task);
    setSelectedDate(occDate);
    setActiveTab(isEvent ? 'calendar' : 'tasks');
    setPendingViewCommand({
      kind: isEvent ? 'open-event-modal' : 'open-task-modal',
      taskId: task.id,
      occurrenceDate: occDate,
    });
  }, []);

  const openCreateModal = useCallback(
    (
      kind: 'todo' | 'event',
      options?: { date?: string; startTime?: string; initialTitle?: string },
    ) => {
      const date = options?.date ?? getTodayKey();
      setSelectedDate(date);
      setActiveTab(kind === 'event' ? 'calendar' : 'tasks');
      setPendingViewCommand(
        kind === 'event'
          ? {
              kind: 'create-event-modal',
              date,
              startTime: options?.startTime,
              initialTitle: options?.initialTitle,
            }
          : {
              kind: 'create-todo-modal',
              date,
              initialTitle: options?.initialTitle,
            },
      );
    },
    [],
  );

  const openYearPlan = useCallback((year: number) => {
    setSelectedYear(year);
    setActiveTab('year');
  }, []);

  useEffect(() => {
    let active = true;
    let hasCheckedLegacyDailyNotes = false;
    lastNonEmptyTitleRef.current.clear();
    setIsLoaded(false);

    const applyLoadedData = (loaded: PlannerData) => {
      if (!active) return;

      const missingDailyKeepNotes: KeepNote[] = [];
      if (!hasCheckedLegacyDailyNotes) {
        hasCheckedLegacyDailyNotes = true;
        for (const dn of Object.values(loaded.dailyNotes)) {
          if (dn.content.trim() === '') continue;
          const alreadyLinked = loaded.keepNotes.some((kn) => isLinkedToDailyDate(kn, dn.date));
          if (!alreadyLinked) {
            missingDailyKeepNotes.push({
              id: getDailyNoteId(dn.date),
              dailyDate: dn.date,
              title: dn.date,
              mode: 'text',
              content: dn.content,
              color: 'default',
              pinned: false,
              createdAt: dn.updatedAt,
              updatedAt: dn.updatedAt,
            });
          }
        }
      }

      const finalData: PlannerData =
        missingDailyKeepNotes.length > 0
          ? {
              ...loaded,
              keepNotes: [...missingDailyKeepNotes, ...loaded.keepNotes],
            }
          : loaded;

      dataRef.current = finalData;
      setData(finalData);
      setIsLoaded(true);

      if (missingDailyKeepNotes.length > 0) {
        void storage.saveKeepNotes(finalData.keepNotes);
      }
    };

    if (storage.subscribe) {
      const unsubscribe = storage.subscribe(applyLoadedData);
      return () => {
        active = false;
        unsubscribe();
      };
    }

    void storage.loadAll().then(applyLoadedData);
    return () => {
      active = false;
    };
  }, [storage]);

  useEffect(() => {
    const mode = data.preferences.theme;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const isDark = mode === 'dark' || (mode === 'system' && mql.matches);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply();
    if (mode !== 'system') return;
    mql.addEventListener('change', apply);
    return () => mql.removeEventListener('change', apply);
  }, [data.preferences.theme]);

  const commitTasks = useCallback(
    async (nextTasks: Task[]) => {
      const nextData: PlannerData = {
        ...dataRef.current,
        tasks: nextTasks,
      };
      dataRef.current = nextData;
      setData(nextData);
      await storage.saveTasks(nextTasks);
    },
    [storage],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      const nextPreferences: Preferences = {
        ...dataRef.current.preferences,
        ...patch,
      };
      const nextData: PlannerData = {
        ...dataRef.current,
        preferences: nextPreferences,
      };
      dataRef.current = nextData;
      setData(nextData);
      try {
        window.localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(nextPreferences));
      } catch {
        // Ignore storage write errors
      }
      await storage.savePreferences(nextPreferences);
    },
    [storage],
  );

  const toggleTheme = useCallback(async () => {
    const nextTheme = dataRef.current.preferences.theme === 'dark' ? 'light' : 'dark';
    await updatePreferences({ theme: nextTheme });
  }, [updatePreferences]);

  const toggleYearFocus = useCallback(async () => {
    await updatePreferences({
      yearFocusCollapsed: !dataRef.current.preferences.yearFocusCollapsed,
    });
  }, [updatePreferences]);

  const toggleTimeline = useCallback(async () => {
    await updatePreferences({
      showTimeline: !dataRef.current.preferences.showTimeline,
    });
  }, [updatePreferences]);

  const commitTasksWithNoteSync = useCallback(
    async (
      nextTasks: Task[],
      noteSync?: {
        taskId: string;
        mode: 'sync' | 'unlink';
        checked?: boolean;
        title?: string;
      },
    ) => {
      if (!noteSync) {
        await commitTasks(nextTasks);
        return;
      }

      const now = new Date().toISOString();
      let notesChanged = false;
      let dailyNotesChanged = false;
      const nextDailyNotes: Record<string, DailyNote> = { ...dataRef.current.dailyNotes };

      const nextNotes = dataRef.current.keepNotes.map((note) => {
        if (!note.content.includes(noteSync.taskId)) return note;
        const updatedContent =
          noteSync.mode === 'unlink'
            ? unlinkTaskFromMarkdown(note.content, noteSync.taskId)
            : syncTaskIntoMarkdown(note.content, noteSync.taskId, {
                checked: noteSync.checked,
                title: noteSync.title,
              });
        if (updatedContent === note.content) return note;

        notesChanged = true;
        const linkedDate = getLinkedDailyDate(note);
        if (linkedDate) {
          nextDailyNotes[linkedDate] = {
            date: linkedDate,
            content: updatedContent,
            updatedAt: now,
          };
          dailyNotesChanged = true;
        }
        return {
          ...note,
          content: updatedContent,
          updatedAt: now,
        };
      });

      if (!notesChanged) {
        await commitTasks(nextTasks);
        return;
      }

      const nextData: PlannerData = {
        ...dataRef.current,
        tasks: nextTasks,
        keepNotes: nextNotes,
        ...(dailyNotesChanged ? { dailyNotes: nextDailyNotes } : {}),
      };
      dataRef.current = nextData;
      setData(nextData);

      const writes: Promise<void>[] = [
        storage.saveTasks(nextTasks),
        dailyNotesChanged
          ? storage.saveKeepAndDailyNotes(nextNotes, nextDailyNotes)
          : storage.saveKeepNotes(nextNotes),
      ];
      await Promise.all(writes);
    },
    [commitTasks, storage],
  );

  const addTask = useCallback(
    async (input: CreateTaskInput): Promise<Task | null> => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return null;

      const now = new Date().toISOString();
      const isTodo = !input.allDay && !input.startTime;
      const nextOrder = isTodo ? getNextTodoOrder(dataRef.current.tasks, input.date) : undefined;

      const newTask = cleanOptionalTaskFields({
        id: createId('task'),
        title: trimmedTitle,
        notes: input.notes?.trim() || undefined,
        date: input.date,
        completed: Boolean(input.completed),
        order: nextOrder,
        allDay: input.allDay || undefined,
        startTime: input.allDay ? undefined : input.startTime || undefined,
        durationMinutes:
          !input.allDay && input.startTime ? (input.durationMinutes ?? 60) : undefined,
        recurrence: input.recurrence,
        sourceNoteId: input.sourceNoteId,
        createdAt: now,
        updatedAt: now,
      });

      const nextTasks = [...dataRef.current.tasks, newTask];
      await commitTasks(nextTasks);
      return newTask;
    },
    [commitTasks],
  );

  const updateTask = useCallback(
    async (id: string, patch: UpdateTaskPatch) => {
      const now = new Date().toISOString();
      const clearingRecurrence = 'recurrence' in patch && !patch.recurrence;
      let syncedTitle: string | undefined;
      let syncedChecked: boolean | undefined;

      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.id !== id) return task;
        const nextTitle = patch.title !== undefined ? patch.title.trim() || task.title : task.title;
        if (patch.title !== undefined && nextTitle !== task.title) {
          syncedTitle = nextTitle;
        }
        if (patch.completed !== undefined && patch.completed !== task.completed) {
          syncedChecked = patch.completed;
        }
        return cleanOptionalTaskFields({
          ...task,
          ...patch,
          ...(clearingRecurrence ? { excludedDates: undefined } : {}),
          title: nextTitle,
          updatedAt: now,
        });
      });

      if (syncedTitle !== undefined || syncedChecked !== undefined) {
        await commitTasksWithNoteSync(nextTasks, {
          taskId: id,
          mode: 'sync',
          title: syncedTitle,
          checked: syncedChecked,
        });
      } else {
        await commitTasks(nextTasks);
      }
    },
    [commitTasks, commitTasksWithNoteSync],
  );

  const toggleTaskCompleted = useCallback(
    async (id: string, occurrenceDate?: string) => {
      const now = new Date().toISOString();
      let syncedChecked: boolean | undefined;

      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.id !== id) return task;
        if (task.recurrence && occurrenceDate) {
          const existing = task.completedDates ?? [];
          const hasDate = existing.includes(occurrenceDate);
          const nextCompletedDates = hasDate
            ? existing.filter((d) => d !== occurrenceDate)
            : [...existing, occurrenceDate].sort();
          syncedChecked = !hasDate;
          return cleanOptionalTaskFields({
            ...task,
            completedDates: nextCompletedDates,
            updatedAt: now,
          });
        }
        const nextCompleted = !task.completed;
        syncedChecked = nextCompleted;
        return {
          ...task,
          completed: nextCompleted,
          updatedAt: now,
        };
      });

      await commitTasksWithNoteSync(
        nextTasks,
        syncedChecked !== undefined
          ? { taskId: id, mode: 'sync', checked: syncedChecked }
          : undefined,
      );
    },
    [commitTasksWithNoteSync],
  );

  const skipTaskOccurrence = useCallback(
    async (id: string, occurrenceDate: string) => {
      const now = new Date().toISOString();
      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.id !== id) return task;
        const existing = task.excludedDates ?? [];
        if (existing.includes(occurrenceDate)) return task;
        return cleanOptionalTaskFields({
          ...task,
          excludedDates: [...existing, occurrenceDate].sort(),
          updatedAt: now,
        });
      });
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const moveTaskToDate = useCallback(
    async (id: string, targetDate: string) => {
      const source = dataRef.current.tasks.find((task) => task.id === id);
      if (!source || source.date === targetDate || source.recurrence) return;

      const now = new Date().toISOString();
      const nextOrder = isCalendarEvent(source)
        ? undefined
        : getNextTodoOrder(dataRef.current.tasks, targetDate);

      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.id !== id) return task;
        return cleanOptionalTaskFields({
          ...task,
          date: targetDate,
          order: nextOrder,
          updatedAt: now,
        });
      });
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const nextTasks = dataRef.current.tasks.filter((task) => task.id !== id);
      await commitTasksWithNoteSync(nextTasks, { taskId: id, mode: 'unlink' });
    },
    [commitTasksWithNoteSync],
  );

  const reorderTasks = useCallback(
    async (_date: string, orderedTaskIds: string[]) => {
      const orderMap = new Map(orderedTaskIds.map((id, index) => [id, index]));
      const now = new Date().toISOString();
      const nextTasks = dataRef.current.tasks.map((task) => {
        if (isCalendarEvent(task)) return task;
        const nextOrder = orderMap.get(task.id);
        if (nextOrder === undefined || task.order === nextOrder) {
          return task;
        }
        return {
          ...task,
          order: nextOrder,
          updatedAt: now,
        };
      });
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const rolloverTasksToDate = useCallback(
    async (taskIds: string[], targetDate: string) => {
      if (taskIds.length === 0) return;
      const idSet = new Set(taskIds);
      const now = new Date().toISOString();
      let nextOrder = getNextTodoOrder(dataRef.current.tasks, targetDate);

      const nextTasks = dataRef.current.tasks.map((task) => {
        if (!idSet.has(task.id)) return task;
        const assignedOrder = nextOrder;
        nextOrder += 1;
        return cleanOptionalTaskFields({
          ...task,
          date: targetDate,
          order: assignedOrder,
          allDay: undefined,
          startTime: undefined,
          updatedAt: now,
        });
      });
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const saveDailyNote = useCallback(
    async (date: string, content: string) => {
      const now = new Date().toISOString();
      const note: DailyNote = {
        date,
        content,
        updatedAt: now,
      };
      const nextDailyNotes = {
        ...dataRef.current.dailyNotes,
        [date]: note,
      };

      const existing = dataRef.current.keepNotes.find((kn) => isLinkedToDailyDate(kn, date));
      let nextKeepNotes = dataRef.current.keepNotes;
      let keepNotesChanged = false;

      if (!existing) {
        if (content.trim() !== '') {
          const newKeepNote: KeepNote = {
            id: getDailyNoteId(date),
            dailyDate: date,
            title: date,
            mode: 'text',
            content,
            color: 'default',
            pinned: false,
            createdAt: now,
            updatedAt: now,
          };
          nextKeepNotes = [newKeepNote, ...dataRef.current.keepNotes];
          keepNotesChanged = true;
        }
      } else if (content.trim() === '' && !existing.pinned && existing.title === date) {
        nextKeepNotes = dataRef.current.keepNotes.filter((kn) => kn.id !== existing.id);
        delete nextDailyNotes[date];
        keepNotesChanged = true;
      } else if (existing.content !== content) {
        nextKeepNotes = dataRef.current.keepNotes.map((kn) =>
          kn.id === existing.id
            ? {
                ...kn,
                content,
                updatedAt: now,
              }
            : kn,
        );
        keepNotesChanged = true;
      }

      const nextData: PlannerData = {
        ...dataRef.current,
        dailyNotes: nextDailyNotes,
        keepNotes: nextKeepNotes,
      };
      dataRef.current = nextData;
      setData(nextData);

      if (keepNotesChanged) {
        await storage.saveKeepAndDailyNotes(nextKeepNotes, nextDailyNotes);
      } else {
        await storage.saveDailyNote(note);
      }
    },
    [storage],
  );

  const commitYearPlans = useCallback(
    async (nextYearPlans: YearPlan[]) => {
      const nextData: PlannerData = {
        ...dataRef.current,
        yearPlans: nextYearPlans,
      };
      dataRef.current = nextData;
      setData(nextData);
      await storage.saveYearPlans(nextYearPlans);
    },
    [storage],
  );

  const addYearPlan = useCallback(
    async (year: number, initial?: { title?: string; description?: string }): Promise<YearPlan> => {
      const existingForYear = dataRef.current.yearPlans.filter((plan) => plan.year === year);
      const maxOrder = existingForYear.reduce((max, plan) => Math.max(max, plan.order), -1);
      const now = new Date().toISOString();
      const newPlan: YearPlan = {
        id: createId('year'),
        year,
        title: initial?.title ?? '',
        description: initial?.description ?? '',
        order: maxOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      await commitYearPlans([...dataRef.current.yearPlans, newPlan]);
      return newPlan;
    },
    [commitYearPlans],
  );

  const updateYearPlan = useCallback(
    async (
      id: string,
      patch: Partial<Pick<YearPlan, 'title' | 'description' | 'order'>>,
    ) => {
      const now = new Date().toISOString();
      const nextPlans = dataRef.current.yearPlans.map((plan) =>
        plan.id === id
          ? {
              ...plan,
              ...patch,
              updatedAt: now,
            }
          : plan,
      );
      await commitYearPlans(nextPlans);
    },
    [commitYearPlans],
  );

  const deleteYearPlan = useCallback(
    async (id: string) => {
      const nextPlans = dataRef.current.yearPlans.filter((plan) => plan.id !== id);
      await commitYearPlans(nextPlans);
    },
    [commitYearPlans],
  );

  const reorderYearPlans = useCallback(
    async (year: number, orderedIds: string[]) => {
      const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
      const now = new Date().toISOString();
      const nextPlans = dataRef.current.yearPlans.map((plan) => {
        if (plan.year !== year) return plan;
        const nextOrder = orderMap.get(plan.id);
        if (nextOrder === undefined || plan.order === nextOrder) {
          return plan;
        }
        return {
          ...plan,
          order: nextOrder,
          updatedAt: now,
        };
      });
      await commitYearPlans(nextPlans);
    },
    [commitYearPlans],
  );

  const commitNotes = useCallback(
    async (nextNotes: KeepNote[]) => {
      const nextData: PlannerData = {
        ...dataRef.current,
        keepNotes: nextNotes,
      };
      dataRef.current = nextData;
      setData(nextData);
      await storage.saveKeepNotes(nextNotes);
    },
    [storage],
  );

  const addNote = useCallback(
    async (initial?: { title?: string; content?: string; folder?: string }): Promise<KeepNote> => {
      const now = new Date().toISOString();
      const normalizedFolder = normalizeFolderPath(initial?.folder);
      const newNote: KeepNote = {
        id: createId('note'),
        title: initial?.title ?? '',
        mode: 'text',
        content: initial?.content ?? '',
        color: 'default',
        pinned: false,
        ...(normalizedFolder ? { folder: normalizedFolder } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const nextNotes = [newNote, ...dataRef.current.keepNotes];
      if (normalizedFolder && !dataRef.current.noteFolders.includes(normalizedFolder)) {
        const nextFolders = normalizeFolderList([...dataRef.current.noteFolders, normalizedFolder]);
        const nextData: PlannerData = {
          ...dataRef.current,
          keepNotes: nextNotes,
          noteFolders: nextFolders,
        };
        dataRef.current = nextData;
        setData(nextData);
        await Promise.all([
          storage.saveKeepNotes(nextNotes),
          storage.saveNoteFolders(nextFolders),
        ]);
        return newNote;
      }
      await commitNotes(nextNotes);
      return newNote;
    },
    [commitNotes, storage],
  );

  const updateNote = useCallback(
    async (
      id: string,
      patch: Partial<Pick<KeepNote, 'title' | 'content' | 'pinned' | 'folder'>>,
    ) => {
      const now = new Date().toISOString();
      const currentNotes = dataRef.current.keepNotes;
      const target = currentNotes.find((note) => note.id === id);

      let oldTitle = '';
      let newTitle = '';
      if (target && patch.title !== undefined) {
        oldTitle = target.title.trim() || lastNonEmptyTitleRef.current.get(id) || '';
        newTitle = patch.title.trim();
        if (newTitle === '' && oldTitle !== '') {
          lastNonEmptyTitleRef.current.set(id, oldTitle);
        } else if (newTitle !== '') {
          lastNonEmptyTitleRef.current.delete(id);
        }
      }

      const hasFolderPatch = 'folder' in patch;
      const normalizedPatchFolder = hasFolderPatch ? normalizeFolderPath(patch.folder) : undefined;

      let nextNotes = currentNotes.map((note) => {
        if (note.id !== id) return note;
        const updated: KeepNote = {
          ...note,
          ...patch,
          updatedAt: now,
        };
        if (hasFolderPatch) {
          if (normalizedPatchFolder) {
            updated.folder = normalizedPatchFolder;
          } else {
            delete updated.folder;
          }
        }
        return updated;
      });
      const nextDailyNotes: Record<string, DailyNote> = { ...dataRef.current.dailyNotes };
      let nextTasks = dataRef.current.tasks;
      let dailyNotesChanged = false;
      let tasksChanged = false;

      const linkedDate = target ? getLinkedDailyDate(target) : undefined;
      if (linkedDate && patch.content !== undefined) {
        nextDailyNotes[linkedDate] = {
          date: linkedDate,
          content: patch.content,
          updatedAt: now,
        };
        dailyNotesChanged = true;
      }

      if (target && patch.title !== undefined && oldTitle !== '' && newTitle !== '' && oldTitle !== newTitle) {
        nextNotes = nextNotes.map((other) => {
          if (other.id === id) return other;
          const updatedContent = replaceMentionTitleInText(
            other.content,
            id,
            oldTitle,
            newTitle,
            currentNotes,
          );
          if (updatedContent === other.content) return other;

          const otherLinkedDate = getLinkedDailyDate(other);
          if (otherLinkedDate) {
            nextDailyNotes[otherLinkedDate] = {
              date: otherLinkedDate,
              content: updatedContent,
              updatedAt: now,
            };
            dailyNotesChanged = true;
          }

          return {
            ...other,
            content: updatedContent,
            updatedAt: now,
          };
        });

        for (const [dateKey, dailyNote] of Object.entries(nextDailyNotes)) {
          const updatedContent = replaceMentionTitleInText(
            dailyNote.content,
            id,
            oldTitle,
            newTitle,
            currentNotes,
          );
          if (updatedContent !== dailyNote.content) {
            nextDailyNotes[dateKey] = {
              ...dailyNote,
              content: updatedContent,
              updatedAt: now,
            };
            dailyNotesChanged = true;
          }
        }

        nextTasks = dataRef.current.tasks.map((task) => {
          if (!task.notes) return task;
          const updatedTaskNotes = replaceMentionTitleInText(
            task.notes,
            id,
            oldTitle,
            newTitle,
            currentNotes,
          );
          if (updatedTaskNotes === task.notes) return task;
          tasksChanged = true;
          return {
            ...task,
            notes: updatedTaskNotes,
            updatedAt: now,
          };
        });
      }

      if (patch.content !== undefined) {
        const previousLinkedIds = new Set(
          target ? extractLinkedTaskItemsFromMarkdown(target.content).map((item) => item.taskId) : [],
        );
        const currentLinkedItems = extractLinkedTaskItemsFromMarkdown(patch.content);
        const currentLinkedById = new Map(currentLinkedItems.map((item) => [item.taskId, item]));
        const todayKey = getTodayKey();

        nextTasks = nextTasks.map((task) => {
          const linkedItem = currentLinkedById.get(task.id);
          if (linkedItem) {
            const nextTitle = linkedItem.text || task.title;
            const titleDiffers = nextTitle !== task.title;

            if (task.recurrence) {
              const targetOccDate = todayKey >= task.date ? todayKey : task.date;
              const existingDates = task.completedDates ?? [];
              const isCompletedForOcc = existingDates.includes(targetOccDate);
              const completionDiffers = linkedItem.checked !== isCompletedForOcc;
              if (!titleDiffers && !completionDiffers) return task;
              tasksChanged = true;
              const nextCompletedDates = linkedItem.checked
                ? Array.from(new Set([...existingDates, targetOccDate])).sort()
                : existingDates.filter((d) => d !== targetOccDate);
              return cleanOptionalTaskFields({
                ...task,
                title: nextTitle,
                completedDates: nextCompletedDates,
                updatedAt: now,
              });
            }

            const completionDiffers = linkedItem.checked !== task.completed;
            if (!titleDiffers && !completionDiffers) return task;
            tasksChanged = true;
            return {
              ...task,
              title: nextTitle,
              completed: linkedItem.checked,
              updatedAt: now,
            };
          }

          if (task.sourceNoteId === id && previousLinkedIds.has(task.id)) {
            tasksChanged = true;
            return cleanOptionalTaskFields({
              ...task,
              sourceNoteId: undefined,
              updatedAt: now,
            });
          }

          return task;
        });
      }

      let nextNoteFolders = dataRef.current.noteFolders;
      let foldersChanged = false;
      if (normalizedPatchFolder && !nextNoteFolders.includes(normalizedPatchFolder)) {
        nextNoteFolders = normalizeFolderList([...nextNoteFolders, normalizedPatchFolder]);
        foldersChanged = true;
      }

      const nextData: PlannerData = {
        ...dataRef.current,
        keepNotes: nextNotes,
        ...(foldersChanged ? { noteFolders: nextNoteFolders } : {}),
        ...(dailyNotesChanged ? { dailyNotes: nextDailyNotes } : {}),
        ...(tasksChanged ? { tasks: nextTasks } : {}),
      };
      dataRef.current = nextData;
      setData(nextData);

      const writes: Promise<void>[] = [
        dailyNotesChanged
          ? storage.saveKeepAndDailyNotes(nextNotes, nextDailyNotes)
          : storage.saveKeepNotes(nextNotes),
      ];
      if (foldersChanged) {
        writes.push(storage.saveNoteFolders(nextNoteFolders));
      }
      if (tasksChanged) {
        writes.push(storage.saveTasks(nextTasks));
      }
      await Promise.all(writes);
    },
    [storage],
  );

  const deleteNote = useCallback(
    async (id: string) => {
      const target = dataRef.current.keepNotes.find((note) => note.id === id);
      const nextNotes = dataRef.current.keepNotes.filter((note) => note.id !== id);
      setActiveNoteId((prev) => (prev === id ? null : prev));

      const linkedDate = target ? getLinkedDailyDate(target) : undefined;
      if (linkedDate && linkedDate in dataRef.current.dailyNotes) {
        const nextDailyNotes = { ...dataRef.current.dailyNotes };
        delete nextDailyNotes[linkedDate];
        const nextData: PlannerData = {
          ...dataRef.current,
          keepNotes: nextNotes,
          dailyNotes: nextDailyNotes,
        };
        dataRef.current = nextData;
        setData(nextData);
        await storage.saveKeepAndDailyNotes(nextNotes, nextDailyNotes);
        return;
      }

      await commitNotes(nextNotes);
    },
    [commitNotes, storage],
  );

  const restoreNote = useCallback(
    async (note: KeepNote, dailyNote?: DailyNote) => {
      const exists = dataRef.current.keepNotes.some((item) => item.id === note.id);
      const nextNotes = exists
        ? dataRef.current.keepNotes.map((item) => (item.id === note.id ? note : item))
        : [note, ...dataRef.current.keepNotes];

      const linkedDate = getLinkedDailyDate(note);
      const dailyToRestore =
        dailyNote ??
        (linkedDate && note.content.trim() !== ''
          ? {
              date: linkedDate,
              content: note.content,
              updatedAt: note.updatedAt,
            }
          : undefined);

      if (dailyToRestore) {
        const nextDailyNotes = {
          ...dataRef.current.dailyNotes,
          [dailyToRestore.date]: dailyToRestore,
        };
        const nextData: PlannerData = {
          ...dataRef.current,
          keepNotes: nextNotes,
          dailyNotes: nextDailyNotes,
        };
        dataRef.current = nextData;
        setData(nextData);
        await storage.saveKeepAndDailyNotes(nextNotes, nextDailyNotes);
        return;
      }

      await commitNotes(nextNotes);
    },
    [commitNotes, storage],
  );

  const createNoteFolder = useCallback(
    async (folderPath: string): Promise<string | null> => {
      const normalized = normalizeFolderPath(folderPath);
      if (!normalized) return null;

      const nextFolders = normalizeFolderList([...dataRef.current.noteFolders, normalized]);
      const nextData: PlannerData = {
        ...dataRef.current,
        noteFolders: nextFolders,
      };
      dataRef.current = nextData;
      setData(nextData);
      await storage.saveNoteFolders(nextFolders);
      return normalized;
    },
    [storage],
  );

  const renameNoteFolder = useCallback(
    async (oldPath: string, newPath: string): Promise<string | null> => {
      const normOld = normalizeFolderPath(oldPath);
      const normNew = normalizeFolderPath(newPath);
      if (!normOld || !normNew) return null;
      if (normOld === normNew) return normNew;
      if (isFolderOrDescendant(normNew, normOld)) {
        return null;
      }

      const now = new Date().toISOString();
      const nextFolders = normalizeFolderList([
        ...dataRef.current.noteFolders.map((folder) =>
          isFolderOrDescendant(folder, normOld)
            ? renameFolderPath(folder, normOld, normNew)
            : folder,
        ),
        normNew,
      ]);

      let notesChanged = false;
      const nextNotes = dataRef.current.keepNotes.map((note) => {
        if (!note.folder || !isFolderOrDescendant(note.folder, normOld)) {
          return note;
        }
        notesChanged = true;
        return {
          ...note,
          folder: renameFolderPath(note.folder, normOld, normNew),
          updatedAt: now,
        };
      });

      const nextData: PlannerData = {
        ...dataRef.current,
        noteFolders: nextFolders,
        ...(notesChanged ? { keepNotes: nextNotes } : {}),
      };
      dataRef.current = nextData;
      setData(nextData);

      const writes: Promise<void>[] = [storage.saveNoteFolders(nextFolders)];
      if (notesChanged) {
        writes.push(storage.saveKeepNotes(nextNotes));
      }
      await Promise.all(writes);
      return normNew;
    },
    [storage],
  );

  const deleteNoteFolder = useCallback(
    async (folderPath: string, mode: 'move-to-root' | 'delete-notes') => {
      const normTarget = normalizeFolderPath(folderPath);
      if (!normTarget) return;

      const now = new Date().toISOString();
      const parentFolder = getParentFolder(normTarget);
      const nextFolders = dataRef.current.noteFolders.filter(
        (folder) => !isFolderOrDescendant(folder, normTarget),
      );

      let nextNotes = dataRef.current.keepNotes;
      const nextDailyNotes = { ...dataRef.current.dailyNotes };
      let notesChanged = false;
      let dailyNotesChanged = false;

      if (mode === 'move-to-root') {
        nextNotes = dataRef.current.keepNotes.map((note) => {
          if (!note.folder || !isFolderOrDescendant(note.folder, normTarget)) {
            return note;
          }
          notesChanged = true;
          const updated: KeepNote = { ...note, updatedAt: now };
          if (parentFolder) {
            updated.folder = parentFolder;
          } else {
            delete updated.folder;
          }
          return updated;
        });
      } else {
        const deletedIds = new Set<string>();
        nextNotes = dataRef.current.keepNotes.filter((note) => {
          if (!note.folder || !isFolderOrDescendant(note.folder, normTarget)) {
            return true;
          }
          notesChanged = true;
          deletedIds.add(note.id);
          const linkedDate = getLinkedDailyDate(note);
          if (linkedDate && linkedDate in nextDailyNotes) {
            delete nextDailyNotes[linkedDate];
            dailyNotesChanged = true;
          }
          return false;
        });
        if (deletedIds.size > 0) {
          setActiveNoteId((prev) => (prev && deletedIds.has(prev) ? null : prev));
        }
      }

      const nextData: PlannerData = {
        ...dataRef.current,
        noteFolders: nextFolders,
        ...(notesChanged ? { keepNotes: nextNotes } : {}),
        ...(dailyNotesChanged ? { dailyNotes: nextDailyNotes } : {}),
      };
      dataRef.current = nextData;
      setData(nextData);

      const writes: Promise<void>[] = [storage.saveNoteFolders(nextFolders)];
      if (dailyNotesChanged) {
        writes.push(storage.saveKeepAndDailyNotes(nextNotes, nextDailyNotes));
      } else if (notesChanged) {
        writes.push(storage.saveKeepNotes(nextNotes));
      }
      await Promise.all(writes);
    },
    [storage],
  );

  const exportBackup = useCallback(async (): Promise<PlannerBackup> => {
    return storage.exportBackup();
  }, [storage]);

  const importBackup = useCallback(
    async (incoming: PlannerData, mode: 'merge' | 'replace'): Promise<PlannerData> => {
      const nextData =
        mode === 'merge'
          ? mergePlannerData(dataRef.current, incoming)
          : syncDailyAndKeepNotes(incoming);

      await storage.replaceAll(nextData);
      dataRef.current = nextData;
      setData(nextData);
      setActiveNoteId((prev) =>
        prev && nextData.keepNotes.some((note) => note.id === prev) ? prev : null,
      );
      return nextData;
    },
    [storage],
  );

  return (
    <PlannerContext.Provider
      value={{
        data,
        isLoaded,
        activeTab,
        setActiveTab,
        activeNoteId,
        setActiveNoteId,
        openNote,
        openTaskDate,
        selectedDate,
        setSelectedDate,
        selectedYear,
        setSelectedYear,
        isCommandPaletteOpen,
        openCommandPalette,
        closeCommandPalette,
        toggleCommandPalette,
        pendingViewCommand,
        consumeViewCommand,
        jumpToDate,
        openTaskModal,
        openCreateModal,
        openYearPlan,
        updatePreferences,
        toggleTheme,
        toggleYearFocus,
        toggleTimeline,
        addTask,
        updateTask,
        toggleTaskCompleted,
        skipTaskOccurrence,
        moveTaskToDate,
        deleteTask,
        reorderTasks,
        rolloverTasksToDate,
        saveDailyNote,
        addYearPlan,
        updateYearPlan,
        deleteYearPlan,
        reorderYearPlans,
        addNote,
        updateNote,
        deleteNote,
        restoreNote,
        createNoteFolder,
        renameNoteFolder,
        deleteNoteFolder,
        exportBackup,
        importBackup,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner(): PlannerContextValue {
  const ctx = useContext(PlannerContext);
  if (!ctx) {
    throw new Error('usePlanner must be used inside PlannerProvider');
  }
  return ctx;
}
