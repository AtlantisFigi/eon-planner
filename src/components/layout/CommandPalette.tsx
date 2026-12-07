import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Calendar,
  CalendarClock,
  CalendarPlus,
  Check,
  Compass,
  CornerDownLeft,
  HelpCircle,
  Pin,
  Plus,
  Repeat,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import {
  isDailyKeepNote,
  parseDateQuery,
  parseQuickCapture,
  searchPlannerData,
} from '../../utils/commandParser';
import {
  addDays,
  formatShortDate,
  formatTimeRange,
  getNoteDisplayTitle,
  getTodayKey,
  toDateKey,
} from '../../utils/date';
import { formatNotePreview } from '../../utils/noteMarkdown';

interface PaletteItem {
  id: string;
  onSelect: () => void | Promise<void>;
  render: (isSelected: boolean) => ReactNode;
}

interface PaletteSection {
  key: string;
  title: string;
  items: PaletteItem[];
}

function formatBadgeDate(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  if (dateKey === addDays(todayKey, -1)) return 'Yesterday';
  return formatShortDate(dateKey, Number(todayKey.slice(0, 4)));
}

function formatLocalUpdatedDate(iso: string, todayKey: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return formatBadgeDate(toDateKey(parsed), todayKey);
}

const DATE_HELP_EXAMPLES = [
  'tomorrow',
  'next monday',
  'in 3 days',
  '25 dec',
  '2026-12-25',
];

const QUICK_CAPTURE_HELP_EXAMPLES: { example: string; result: string }[] = [
  { example: 'Buy milk tomorrow', result: 'Task on tomorrow' },
  { example: 'Dentist fri 14:00 45m', result: 'Timed event with duration' },
  { example: 'Team sync 2:30pm', result: '12h / 24h time support' },
  { example: 'Project ideas', result: 'Create new note' },
];

export function CommandPalette() {
  const {
    data,
    activeTab,
    isCommandPaletteOpen,
    closeCommandPalette,
    toggleCommandPalette,
    jumpToDate,
    openTaskModal,
    openCreateModal,
    openNote,
    openYearPlan,
    addTask,
    addNote,
    toggleTaskCompleted,
  } = usePlanner();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());

  const isOpenRef = useRef(isCommandPaletteOpen);
  isOpenRef.current = isCommandPaletteOpen;
  const toggleRef = useRef(toggleCommandPalette);
  toggleRef.current = toggleCommandPalette;
  const closeRef = useRef(closeCommandPalette);
  closeRef.current = closeCommandPalette;

  // Global Cmd/Ctrl + K shortcut (capture phase so it overrides editor shortcuts)
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        event.stopPropagation();
        toggleRef.current();
        return;
      }

      if (isOpenRef.current && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
  }, []);

  // Reset search and focus input when opened
  useEffect(() => {
    if (!isCommandPaletteOpen) return;
    setQuery('');
    setSelectedIndex(0);
    setShowHelp(false);
    const frameId = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isCommandPaletteOpen]);

  const todayKey = getTodayKey();
  const trimmedQuery = query.trim();
  const isHelpActive = showHelp || trimmedQuery === '?';

  const applyExample = (example: string) => {
    setQuery(example);
    setShowHelp(false);
    setSelectedIndex(0);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const sections = useMemo((): PaletteSection[] => {
    if (!isCommandPaletteOpen || isHelpActive) return [];

    // Empty query: Quick actions + Recent notes
    if (!trimmedQuery) {
      const quickItems: PaletteItem[] = [
        {
          id: 'quick-add-task',
          onSelect: () => {
            closeCommandPalette();
            openCreateModal('todo', { date: todayKey });
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <Plus className="h-4 w-4 text-accent shrink-0" strokeWidth={2} />
                <span className="text-sm font-medium text-ink">Add task</span>
              </div>
              <span className="text-[11px] text-ink-muted shrink-0">Today</span>
            </div>
          ),
        },
        {
          id: 'quick-add-event',
          onSelect: () => {
            closeCommandPalette();
            openCreateModal('event', { date: todayKey });
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarPlus className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <span className="text-sm font-medium text-ink">Add event</span>
              </div>
              <span className="text-[11px] text-ink-muted shrink-0">Calendar</span>
            </div>
          ),
        },
        {
          id: 'quick-new-note',
          onSelect: async () => {
            const created = await addNote();
            closeCommandPalette();
            openNote(created.id);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <StickyNote className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <span className="text-sm font-medium text-ink">New note</span>
              </div>
              <span className="text-[11px] text-ink-muted shrink-0">Notes</span>
            </div>
          ),
        },
        {
          id: 'quick-today',
          onSelect: () => {
            closeCommandPalette();
            jumpToDate(todayKey);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <Calendar className="h-4 w-4 text-ink-secondary shrink-0" strokeWidth={1.85} />
                <span className="text-sm text-ink">Go to today</span>
              </div>
              <span className="text-[11px] text-ink-muted shrink-0">
                {formatShortDate(todayKey)}
              </span>
            </div>
          ),
        },
      ];

      const recentNotes = [...data.keepNotes]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 4)
        .map(
          (note): PaletteItem => ({
            id: `recent-note-${note.id}`,
            onSelect: () => {
              closeCommandPalette();
              openNote(note.id);
            },
            render: () => {
              const isDaily = isDailyKeepNote(note);
              const preview = formatNotePreview(note.content, 'inline');
              return (
                <div className="flex items-center justify-between gap-3 w-full min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isDaily ? (
                      <Calendar className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
                    ) : (
                      <StickyNote className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm text-ink truncate">
                          {getNoteDisplayTitle(note)}
                        </span>
                        {note.pinned && (
                          <Pin className="h-3 w-3 text-accent shrink-0" strokeWidth={2} />
                        )}
                      </div>
                      {preview !== '' && (
                        <p className="text-xs text-ink-muted truncate">{preview}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-ink-muted shrink-0">
                    {formatLocalUpdatedDate(note.updatedAt, todayKey)}
                  </span>
                </div>
              );
            },
          }),
        );

      const list: PaletteSection[] = [{ key: 'quick', title: 'Quick actions', items: quickItems }];
      if (recentNotes.length > 0) {
        list.push({ key: 'recent-notes', title: 'Recent notes', items: recentNotes });
      }
      return list;
    }

    // Non-empty query: Date jump, Search results, Quick capture
    const nextSections: PaletteSection[] = [];
    const dateMatch = parseDateQuery(trimmedQuery, todayKey);

    if (dateMatch) {
      const preferCalendar = activeTab === 'calendar';
      const primaryDest: 'tasks' | 'calendar' = preferCalendar ? 'calendar' : 'tasks';
      const secondaryDest: 'tasks' | 'calendar' = preferCalendar ? 'tasks' : 'calendar';

      nextSections.push({
        key: 'date-jump',
        title: 'Jump to date',
        items: [
          {
            id: `jump-${primaryDest}-${dateMatch.dateKey}`,
            onSelect: () => {
              closeCommandPalette();
              jumpToDate(dateMatch.dateKey, primaryDest);
            },
            render: () => (
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Calendar className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                  <span className="text-sm font-medium text-ink truncate">
                    {dateMatch.label}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-accent shrink-0">
                  {primaryDest === 'calendar' ? 'Calendar' : 'Tasks'}
                </span>
              </div>
            ),
          },
          {
            id: `jump-${secondaryDest}-${dateMatch.dateKey}`,
            onSelect: () => {
              closeCommandPalette();
              jumpToDate(dateMatch.dateKey, secondaryDest);
            },
            render: () => (
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CalendarClock className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
                  <span className="text-sm text-ink-secondary truncate">
                    Open {dateMatch.label} in{' '}
                    {secondaryDest === 'calendar' ? 'Calendar' : 'Tasks'}
                  </span>
                </div>
                <span className="text-[11px] text-ink-muted shrink-0">
                  {secondaryDest === 'calendar' ? 'Calendar' : 'Tasks'}
                </span>
              </div>
            ),
          },
        ],
      });
    }

    const results = searchPlannerData(trimmedQuery, data, todayKey);

    if (results.tasks.length > 0) {
      nextSections.push({
        key: 'tasks',
        title: 'Tasks',
        items: results.tasks.map((entry) => ({
          id: `task-${entry.task.id}`,
          onSelect: () => {
            closeCommandPalette();
            openTaskModal(entry.task, entry.occurrenceDate);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={entry.completed}
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleTaskCompleted(entry.task.id, entry.occurrenceDate);
                  }}
                  aria-label={
                    entry.completed
                      ? `Mark "${entry.task.title}" as incomplete`
                      : `Mark "${entry.task.title}" as completed`
                  }
                  className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                    entry.completed
                      ? 'bg-ink-muted/25 border-ink-muted/20 text-ink-muted'
                      : 'border-hairline-strong text-transparent hover:border-accent'
                  }`}
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-sm truncate ${
                        entry.completed ? 'line-through text-ink-muted' : 'text-ink'
                      }`}
                    >
                      {entry.task.title}
                    </span>
                    {entry.task.recurrence && (
                      <Repeat className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.85} />
                    )}
                  </div>
                  {entry.task.notes && entry.matchedInNotes && (
                    <p className="text-xs text-ink-muted truncate">{entry.task.notes}</p>
                  )}
                </div>
              </div>

              <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                {formatBadgeDate(entry.occurrenceDate, todayKey)}
              </span>
            </div>
          ),
        })),
      });
    }

    if (results.events.length > 0) {
      nextSections.push({
        key: 'events',
        title: 'Events',
        items: results.events.map((entry) => ({
          id: `event-${entry.task.id}`,
          onSelect: () => {
            closeCommandPalette();
            openTaskModal(entry.task, entry.occurrenceDate);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <CalendarClock
                  className="mt-0.5 h-4 w-4 text-accent/85 shrink-0"
                  strokeWidth={1.85}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm text-ink truncate">{entry.task.title}</span>
                    {entry.task.recurrence && (
                      <Repeat className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.85} />
                    )}
                  </div>
                  {entry.task.allDay ? (
                    <p className="text-xs text-ink-muted truncate">All day</p>
                  ) : (
                    entry.task.startTime && (
                      <p className="text-xs text-ink-muted tabular-nums truncate">
                        {formatTimeRange(entry.task.startTime, entry.task.durationMinutes)}
                      </p>
                    )
                  )}
                </div>
              </div>

              <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                {formatBadgeDate(entry.occurrenceDate, todayKey)}
              </span>
            </div>
          ),
        })),
      });
    }

    if (results.notes.length > 0) {
      nextSections.push({
        key: 'notes',
        title: 'Notes',
        items: results.notes.map((entry) => ({
          id: `note-${entry.note.id}`,
          onSelect: () => {
            closeCommandPalette();
            openNote(entry.note.id);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                {entry.isDaily ? (
                  <Calendar className="mt-0.5 h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
                ) : (
                  <StickyNote
                    className="mt-0.5 h-4 w-4 text-ink-muted shrink-0"
                    strokeWidth={1.85}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm text-ink truncate">
                      {getNoteDisplayTitle(entry.note)}
                    </span>
                    {entry.note.pinned && (
                      <Pin className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
                    )}
                  </div>
                  {entry.preview !== '' && (
                    <p className="text-xs text-ink-muted truncate">{entry.preview}</p>
                  )}
                </div>
              </div>

              <span className="text-[11px] text-ink-muted shrink-0">
                {formatLocalUpdatedDate(entry.note.updatedAt, todayKey)}
              </span>
            </div>
          ),
        })),
      });
    }

    if (results.yearPlans.length > 0) {
      nextSections.push({
        key: 'year-plans',
        title: 'Year Plans',
        items: results.yearPlans.map((plan) => ({
          id: `year-${plan.id}`,
          onSelect: () => {
            closeCommandPalette();
            openYearPlan(plan.year);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Compass className="mt-0.5 h-4 w-4 text-accent/85 shrink-0" strokeWidth={1.85} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink truncate">
                    {plan.title.trim() || 'Untitled intention'}
                  </p>
                  {plan.description.trim() !== '' && (
                    <p className="text-xs text-ink-muted truncate">
                      {plan.description.replace(/\s+/g, ' ').trim()}
                    </p>
                  )}
                </div>
              </div>
              <span className="text-[11px] text-ink-muted tabular-nums shrink-0">{plan.year}</span>
            </div>
          ),
        })),
      });
    }

    // Create / Quick-capture section (always available when query is non-empty)
    const parsed = parseQuickCapture(trimmedQuery, todayKey);
    const dateLabel = formatBadgeDate(parsed.date, todayKey);
    const eventBadge = parsed.startTime
      ? `${dateLabel} · ${parsed.startTime}`
      : `${dateLabel} · Set time`;

    nextSections.push({
      key: 'create',
      title: 'Create',
      items: [
        {
          id: 'create-task',
          onSelect: async () => {
            await addTask({ title: parsed.title, date: parsed.date });
            closeCommandPalette();
            jumpToDate(parsed.date, 'tasks');
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Plus className="h-4 w-4 text-accent shrink-0" strokeWidth={2} />
                <span className="text-sm text-ink truncate">
                  Add task <span className="font-medium">&ldquo;{parsed.title}&rdquo;</span>
                </span>
              </div>
              <span className="text-[11px] font-medium text-accent shrink-0">{dateLabel}</span>
            </div>
          ),
        },
        {
          id: 'create-event',
          onSelect: async () => {
            if (parsed.startTime) {
              await addTask({
                title: parsed.title,
                date: parsed.date,
                startTime: parsed.startTime,
                durationMinutes: parsed.durationMinutes ?? 60,
              });
              closeCommandPalette();
              jumpToDate(parsed.date, 'calendar');
            } else {
              closeCommandPalette();
              openCreateModal('event', {
                date: parsed.date,
                initialTitle: parsed.title,
              });
            }
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarPlus className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <span className="text-sm text-ink truncate">
                  Add event <span className="font-medium">&ldquo;{parsed.title}&rdquo;</span>
                </span>
              </div>
              <span className="text-[11px] font-medium text-accent tabular-nums shrink-0">
                {eventBadge}
              </span>
            </div>
          ),
        },
        {
          id: 'create-note',
          onSelect: async () => {
            const created = await addNote({ title: trimmedQuery });
            closeCommandPalette();
            openNote(created.id);
          },
          render: () => (
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <StickyNote className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <span className="text-sm text-ink truncate">
                  Create note <span className="font-medium">&ldquo;{trimmedQuery}&rdquo;</span>
                </span>
              </div>
              <span className="text-[11px] text-ink-muted shrink-0">Notes</span>
            </div>
          ),
        },
      ],
    });

    return nextSections;
  }, [
    isCommandPaletteOpen,
    isHelpActive,
    trimmedQuery,
    todayKey,
    activeTab,
    data,
    closeCommandPalette,
    openCreateModal,
    addNote,
    openNote,
    jumpToDate,
    openTaskModal,
    toggleTaskCompleted,
    openYearPlan,
    addTask,
  ]);

  const flatItems = useMemo(() => sections.flatMap((section) => section.items), [sections]);

  // Clamp selectedIndex if list shrinks
  useEffect(() => {
    if (flatItems.length === 0) {
      setSelectedIndex(0);
    } else if (selectedIndex >= flatItems.length) {
      setSelectedIndex(flatItems.length - 1);
    }
  }, [flatItems.length, selectedIndex]);

  // Scroll highlighted item into view
  useEffect(() => {
    const activeItem = flatItems[selectedIndex];
    if (!activeItem) return;
    itemRefs.current.get(activeItem.id)?.scrollIntoView({ block: 'nearest' });
  }, [flatItems, selectedIndex]);

  if (!isCommandPaletteOpen) return null;

  let runningIndex = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-4 sm:pt-[12vh] bg-black/35 backdrop-blur-[2px]"
      onClick={closeCommandPalette}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette and search"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-hairline bg-surface shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-hairline">
          <Search className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              if (showHelp) setShowHelp(false);
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (isHelpActive || flatItems.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((prev) => (prev + 1) % flatItems.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                const chosen = flatItems[selectedIndex] ?? flatItems[0];
                if (chosen) void chosen.onSelect();
              }
            }}
            placeholder="Search tasks, notes, or jump to a date..."
            aria-label="Search or quick capture"
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-ink placeholder:text-ink-muted/80 focus:outline-none"
          />
          {query !== '' && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (trimmedQuery === '?') {
                setQuery('');
                setShowHelp(false);
              } else {
                setShowHelp((prev) => !prev);
              }
              window.requestAnimationFrame(() => {
                inputRef.current?.focus();
              });
            }}
            aria-label="Toggle command palette help"
            aria-pressed={isHelpActive}
            title="Commands & tips (?)"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              isHelpActive
                ? 'bg-accent-soft text-accent'
                : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <HelpCircle className="h-4 w-4" strokeWidth={1.85} />
          </button>
          <button
            type="button"
            onClick={closeCommandPalette}
            aria-label="Close command palette"
            className="sm:hidden inline-flex h-7 px-2 items-center justify-center rounded-lg text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
          >
            Cancel
          </button>
        </div>

        {isHelpActive ? (
          <div className="max-h-[60vh] overflow-y-auto px-4 py-3.5 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Jump to a date
                </h3>
                <span className="text-[11px] text-ink-muted">Click an example to try</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DATE_HELP_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => applyExample(example)}
                    className="px-2.5 py-1 rounded-lg border border-hairline bg-surface-subtle hover:bg-accent-soft/70 hover:border-accent/30 text-xs text-ink transition-colors cursor-pointer"
                  >
                    {example}
                  </button>
                ))}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Also supports <span className="text-ink-secondary">today</span>,{' '}
                <span className="text-ink-secondary">yesterday</span>, weekdays, and{' '}
                <span className="text-ink-secondary">D/M</span>.
              </p>
            </div>

            <div className="pt-3 border-t border-hairline/70 space-y-2">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Quick capture
              </h3>
              <div className="space-y-1">
                {QUICK_CAPTURE_HELP_EXAMPLES.map((item) => (
                  <button
                    key={item.example}
                    type="button"
                    onClick={() => applyExample(item.example)}
                    className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 -mx-2.5 rounded-lg hover:bg-surface-subtle transition-colors text-left cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-medium text-ink truncate">
                      {item.example}
                    </span>
                    <span className="text-[11px] text-ink-muted shrink-0">{item.result}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-hairline/70 space-y-1.5">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Search &amp; shortcuts
              </h3>
              <ul className="space-y-1 text-xs text-ink-secondary leading-relaxed">
                <li>
                  • Multi-word search works across Tasks, Events, Notes, and Year Plans.
                </li>
                <li>
                  • Click the circle next to any task result to check it off right here.
                </li>
                <li className="hidden sm:list-item">
                  • Shortcuts: <span className="font-medium text-ink">⌘K / Ctrl K</span> toggle ·{' '}
                  <span className="font-medium text-ink">↑↓</span> navigate ·{' '}
                  <span className="font-medium text-ink">↵</span> open ·{' '}
                  <span className="font-medium text-ink">esc</span> close.
                </li>
              </ul>
            </div>
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto py-2">
            {sections.map((section) => (
              <div key={section.key} className="px-2 pb-2 last:pb-0">
                <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  {section.title}
                </div>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const idx = runningIndex;
                    runningIndex += 1;
                    const isSelected = idx === selectedIndex;

                    return (
                      <div
                        key={item.id}
                        ref={(el) => {
                          if (el) {
                            itemRefs.current.set(item.id, el);
                          } else {
                            itemRefs.current.delete(item.id);
                          }
                        }}
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => void item.onSelect()}
                        className={`w-full flex items-center px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-accent-soft/70' : 'hover:bg-surface-subtle/75'
                        }`}
                      >
                        {item.render(isSelected)}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-hairline bg-surface-subtle/50 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-3">
            <span>↑↓ navigate</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" strokeWidth={1.85} />
              <span>open</span>
            </span>
            <span>esc close</span>
          </span>
          <span>Tip: &ldquo;Buy milk tomorrow&rdquo; · &ldquo;Dentist fri 14:00&rdquo;</span>
        </div>
      </div>
    </div>
  );
}
