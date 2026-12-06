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
  date: string;
  notes?: string;
  startTime?: string;
  durationMinutes?: number;
}

export type UpdateTaskPatch = Partial<
  Pick<Task, 'title' | 'notes' | 'date' | 'completed' | 'order' | 'startTime' | 'durationMinutes'>
>;

interface PlannerContextValue {
  data: PlannerData;
  isLoaded: boolean;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleYearFocus: () => Promise<void>;
  toggleTimeline: () => Promise<void>;
  addTask: (input: CreateTaskInput) => Promise<Task | null>;
  updateTask: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  toggleTaskCompleted: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  reorderTasks: (date: string, orderedTaskIds: string[]) => Promise<void>;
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
  if (typeof task.order === 'number') {
    cleaned.order = task.order;
  }
  if (task.startTime !== undefined && task.startTime !== '') {
    cleaned.startTime = task.startTime;
    cleaned.durationMinutes = task.durationMinutes ?? 60;
  }
  if (task.recurrence !== undefined) {
    cleaned.recurrence = task.recurrence;
  }

  return cleaned;
}

function getNextTodoOrder(tasks: Task[], date: string): number {
  let maxOrder = -1;
  for (const task of tasks) {
    if (task.date === date && !task.startTime && !task.completed) {
      if (typeof task.order === 'number') {
        maxOrder = Math.max(maxOrder, task.order);
      } else {
        maxOrder = Math.max(maxOrder, 0);
      }
    }
  }
  return maxOrder + 1;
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

  const toggleTimeline = useCallback(async () => {
    await updatePreferences({
      showTimeline: !dataRef.current.preferences.showTimeline,
    });
  }, [updatePreferences]);

  const addTask = useCallback(
    async (input: CreateTaskInput): Promise<Task | null> => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return null;

      const now = new Date().toISOString();
      const isTodo = !input.startTime;
      const nextOrder = isTodo ? getNextTodoOrder(dataRef.current.tasks, input.date) : undefined;

      const newTask = cleanOptionalTaskFields({
        id: createId('task'),
        title: trimmedTitle,
        notes: input.notes?.trim() || undefined,
        date: input.date,
        completed: false,
        order: nextOrder,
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

  const reorderTasks = useCallback(
    async (date: string, orderedTaskIds: string[]) => {
      const orderMap = new Map(orderedTaskIds.map((id, index) => [id, index]));
      const now = new Date().toISOString();
      const nextTasks = dataRef.current.tasks.map((task) => {
        if (task.date !== date || task.startTime) return task;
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
        toggleTimeline,
        addTask,
        updateTask,
        toggleTaskCompleted,
        deleteTask,
        reorderTasks,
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
