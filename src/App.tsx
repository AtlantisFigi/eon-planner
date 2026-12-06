import { useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { PlaceholderView } from './components/views/PlaceholderView';
import { SettingsView } from './components/views/SettingsView';
import { TodayView } from './components/views/TodayView';
import { PlannerProvider } from './context/PlannerContext';
import type { NavTab } from './types/planner';

function PlannerApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('today');

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'today' ? (
        <TodayView />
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
