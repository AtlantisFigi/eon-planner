import {
  CalendarDays,
  Compass,
  ListTodo,
  Settings,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';
import type { NavTab } from '../../types/planner';

export interface NavItem {
  id: NavTab;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'year', label: 'Year', icon: Compass },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'settings', label: 'Settings', icon: Settings },
];
