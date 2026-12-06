import { useMemo } from 'react';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { CalendarView } from './components/views/CalendarView';
import { NotesView } from './components/views/NotesView';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { YearView } from './components/views/YearView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PlannerProvider, usePlanner } from './context/PlannerContext';
import { FirebaseStorageProvider, localStorageProvider } from './storage';

function PlannerApp() {
  const { activeTab, setActiveTab } = usePlanner();

  return (
    <>
      <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
        {activeTab === 'tasks' ? (
          <TasksView />
        ) : activeTab === 'calendar' ? (
          <CalendarView />
        ) : activeTab === 'year' ? (
          <YearView />
        ) : activeTab === 'notes' ? (
          <NotesView />
        ) : (
          <SettingsView />
        )}
      </AppShell>
      <CommandPalette />
    </>
  );
}

function PlannerWithAuthStorage() {
  const { user } = useAuth();
  const storage = useMemo(
    () => (user ? new FirebaseStorageProvider(user.uid) : localStorageProvider),
    [user],
  );

  return (
    <PlannerProvider storage={storage}>
      <PlannerApp />
    </PlannerProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <PlannerWithAuthStorage />
    </AuthProvider>
  );
}

export default App;
