import { useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { CalendarView } from './components/views/CalendarView';
import { PlaceholderView } from './components/views/PlaceholderView';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { YearView } from './components/views/YearView';
import { PlannerProvider } from './context/PlannerContext';
import type { NavTab } from './types/planner';

function PlannerApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('tasks');

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'tasks' ? (
        <TasksView />
      ) : activeTab === 'calendar' ? (
        <CalendarView />
      ) : activeTab === 'year' ? (
        <YearView />
      ) : activeTab === 'settings' ? (
        <SettingsView />
      ) : (
        <PlaceholderView tab={activeTab} />
      )}
    </AppShell>
  );
}

export function App() {
  return (
    <PlannerProvider>
      <PlannerApp />
    </PlannerProvider>
  );
}

export default App;
