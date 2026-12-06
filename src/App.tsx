import { AppShell } from './components/layout/AppShell';
import { CalendarView } from './components/views/CalendarView';
import { NotesView } from './components/views/NotesView';
import { SettingsView } from './components/views/SettingsView';
import { TasksView } from './components/views/TasksView';
import { YearView } from './components/views/YearView';
import { PlannerProvider, usePlanner } from './context/PlannerContext';

function PlannerApp() {
  const { activeTab, setActiveTab } = usePlanner();

  return (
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
