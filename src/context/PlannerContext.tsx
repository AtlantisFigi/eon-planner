import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createDefaultPlannerData, localStorageProvider, type StorageProvider } from '../storage';
import type { DailyNote, PlannerData, Preferences, Task } from '../types/planner';
import { createId, getTodayKey } from '../utils/date';

export interface CreateTaskInput {
  title: string;
  date: string | null;
  notes?: string;
  categoryId?: string;
  startTime?: string;
  durationMinutes?: number;
}

export type UpdateTaskPatch = Partial<
  Pick<Task, 'title' | 'notes' | 'date' | 'completed' | 'startTime' | 'durationMinutes' | 'categoryId'>
>;

interface PlannerContextValue {
  data: PlannerData;
  isLoaded: boolean;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleYearFocus: () => Promise<void>;
  addTask: (input: CreateTaskInput) => Promise<Task | null>;
  updateTask: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  toggleTaskCompleted: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  rolloverTasksToDate: (taskIds: string[], targetDate: string) => Promise<void>;
  saveDailyNote: (date: string, content: string) => Promise<void>;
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
  if (task.completedDates !== undefined) {
    cleaned.completedDates = task.completedDates;
  }
  if (task.startTime !== undefined && task.startTime !== '') {
    cleaned.startTime = task.startTime;
    cleaned.durationMinutes = task.durationMinutes ?? 60;
  }
  if (task.categoryId !== undefined && task.categoryId !== '') {
    cleaned.categoryId = task.categoryId;
  }
  if (task.recurrence !== undefined) {
    cleaned.recurrence = task.recurrence;
  }

  return cleaned;
}

export function PlannerProvider({
  children,
  storage = localStorageProvider,
}: PlannerProviderProps) {
  const [data, setData] = useState<PlannerData>(() => createDefaultPlannerData());
  const dataRef = useRef<PlannerData>(data);
  const [isLoaded, setIsLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());

  useEffect(() => {
    let active = true;
    storage.loadAll().then((loaded) => {
      if (!active) return;
      dataRef.current = loaded;
      setData(loaded);
      setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [storage]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', data.preferences.theme === 'dark');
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

  const addTask = useCallback(
    async (input: CreateTaskInput): Promise<Task | null> => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return null;

      const now = new Date().toISOString();
      const newTask = cleanOptionalTaskFields({
        id: createId('task'),
        title: trimmedTitle,
        notes: input.notes?.trim() || undefined,
        date: input.date,
        completed: false,
        categoryId: input.categoryId || undefined,
        startTime: input.startTime || undefined,
        durationMinutes: input.startTime ? (input.durationMinutes ?? 60) : undefined,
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
      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.id !== id) return task;
        const nextTitle = patch.title !== undefined ? patch.title.trim() || task.title : task.title;
        return cleanOptionalTaskFields({
          ...task,
          ...patch,
          title: nextTitle,
          updatedAt: now,
        });
      });
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const toggleTaskCompleted = useCallback(
    async (id: string) => {
      const now = new Date().toISOString();
      const nextTasks = dataRef.current.tasks.map((task) =>
        task.id === id
          ? {
              ...task,
              completed: !task.completed,
              updatedAt: now,
            }
          : task,
      );
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const nextTasks = dataRef.current.tasks.filter((task) => task.id !== id);
      await commitTasks(nextTasks);
    },
    [commitTasks],
  );

  const rolloverTasksToDate = useCallback(
    async (taskIds: string[], targetDate: string) => {
      if (taskIds.length === 0) return;
      const idSet = new Set(taskIds);
      const now = new Date().toISOString();
      const nextTasks = dataRef.current.tasks.map((task) => {
        if (!idSet.has(task.id)) return task;
        return cleanOptionalTaskFields({
          ...task,
          date: targetDate,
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
      const note: DailyNote = {
        date,
        content,
        updatedAt: new Date().toISOString(),
      };
      const nextDailyNotes = {
        ...dataRef.current.dailyNotes,
        [date]: note,
      };
      const nextData: PlannerData = {
        ...dataRef.current,
        dailyNotes: nextDailyNotes,
      };
      dataRef.current = nextData;
      setData(nextData);
      await storage.saveDailyNote(note);
    },
    [storage],
  );

  return (
    <PlannerContext.Provider
      value={{
        data,
        isLoaded,
        selectedDate,
        setSelectedDate,
        updatePreferences,
        toggleTheme,
        toggleYearFocus,
        addTask,
        updateTask,
        toggleTaskCompleted,
        deleteTask,
        rolloverTasksToDate,
        saveDailyNote,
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
