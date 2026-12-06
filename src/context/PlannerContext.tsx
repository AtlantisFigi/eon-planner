import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createDefaultPlannerData, localStorageProvider, type StorageProvider } from '../storage';
import type { PlannerData, Preferences } from '../types/planner';

interface PlannerContextValue {
  data: PlannerData;
  isLoaded: boolean;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  toggleYearFocus: () => Promise<void>;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

interface PlannerProviderProps {
  children: ReactNode;
  storage?: StorageProvider;
}

export function PlannerProvider({
  children,
  storage = localStorageProvider,
}: PlannerProviderProps) {
  const [data, setData] = useState<PlannerData>(() => createDefaultPlannerData());
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    storage.loadAll().then((loaded) => {
      if (!active) return;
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

  const updatePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      let nextPreferences: Preferences | null = null;
      setData((prev) => {
        nextPreferences = { ...prev.preferences, ...patch };
        return { ...prev, preferences: nextPreferences };
      });
      if (nextPreferences) {
        await storage.savePreferences(nextPreferences);
      }
    },
    [storage],
  );

  const toggleTheme = useCallback(async () => {
    const nextTheme = data.preferences.theme === 'dark' ? 'light' : 'dark';
    await updatePreferences({ theme: nextTheme });
  }, [data.preferences.theme, updatePreferences]);

  const toggleYearFocus = useCallback(async () => {
    await updatePreferences({ yearFocusCollapsed: !data.preferences.yearFocusCollapsed });
  }, [data.preferences.yearFocusCollapsed, updatePreferences]);

  return (
    <PlannerContext.Provider
      value={{
        data,
        isLoaded,
        updatePreferences,
        toggleTheme,
        toggleYearFocus,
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
