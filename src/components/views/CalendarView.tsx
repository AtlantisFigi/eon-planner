import { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { Task } from '../../types/planner';
import {
  addDays,
  addMonths,
  formatMonthYear,
  formatWeekRange,
  getTodayKey,
  getWeekDates,
  parseDateKey,
} from '../../utils/date';
import { getEventsForDate } from '../../utils/recurrence';
import { CalendarMonthView } from '../calendar/CalendarMonthView';
import { CalendarWeekView } from '../calendar/CalendarWeekView';
import { DayTimeline } from '../today/DayTimeline';
import { TaskEditModal } from '../today/TaskEditModal';
import { TodayHeader } from '../today/TodayHeader';

type CalendarSubView = 'day' | 'week' | 'month';

type ModalState =
  | { kind: 'none' }
  | { kind: 'create-event'; date: string; startTime: string; initialTitle?: string }
  | { kind: 'edit-event'; task: Task; occurrenceDate: string };

function getDefaultEventStartTime(selectedDate: string, todayKey: string): string {
  if (selectedDate !== todayKey) return '09:00';
  const nextHour = Math.max(8, Math.min(19, new Date().getHours() + 1));
  return `${String(nextHour).padStart(2, '0')}:00`;
}

export function CalendarView() {
  const {
    data,
    selectedDate,
    setSelectedDate,
    pendingViewCommand,
    consumeViewCommand,
    addTask,
    updateTask,
    skipTaskOccurrence,
    deleteTask,
  } = usePlanner();

  const [subView, setSubView] = useState<CalendarSubView>('day');
  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const todayKey = getTodayKey();
  const weekStartsOnMonday = data.preferences.weekStartsOnMonday;

  useEffect(() => {
    if (!pendingViewCommand) return;
    if (pendingViewCommand.kind === 'focus-calendar-day') {
      setSubView('day');
      consumeViewCommand();
    } else if (pendingViewCommand.kind === 'open-event-modal') {
      const target = data.tasks.find((task) => task.id === pendingViewCommand.taskId);
      setSubView('day');
      if (target) {
        setModal({
          kind: 'edit-event',
          task: target,
          occurrenceDate: pendingViewCommand.occurrenceDate,
        });
      }
      consumeViewCommand();
    } else if (pendingViewCommand.kind === 'create-event-modal') {
      setSubView('day');
      setModal({
        kind: 'create-event',
        date: pendingViewCommand.date,
        startTime:
          pendingViewCommand.startTime ??
          getDefaultEventStartTime(pendingViewCommand.date, todayKey),
        initialTitle: pendingViewCommand.initialTitle,
      });
      consumeViewCommand();
    }
  }, [pendingViewCommand, data.tasks, todayKey, consumeViewCommand]);

  const dayEvents = useMemo(
    () => getEventsForDate(data.tasks, selectedDate),
    [data.tasks, selectedDate],
  );

  const weekDates = useMemo(
    () => getWeekDates(selectedDate, weekStartsOnMonday),
    [selectedDate, weekStartsOnMonday],
  );

  const parsedSelected = useMemo(() => parseDateKey(selectedDate), [selectedDate]);
  const selectedYear = parsedSelected.getFullYear();
  const selectedMonthIndex = parsedSelected.getMonth();

  const parsedToday = useMemo(() => parseDateKey(todayKey), [todayKey]);
  const isCurrentWeek = weekDates.includes(todayKey);
  const isCurrentMonth =
    selectedYear === parsedToday.getFullYear() &&
    selectedMonthIndex === parsedToday.getMonth();

  const handleMoveDayEvent = async (taskId: string, startTime: string) => {
    await updateTask(taskId, { startTime });
  };

  const handleMoveWeekEvent = async (
    taskId: string,
    nextDate: string,
    nextStartTime: string,
  ) => {
    const task = data.tasks.find((item) => item.id === taskId);
    if (!task) return;
    if (task.recurrence) {
      await updateTask(taskId, { startTime: nextStartTime });
    } else {
      await updateTask(taskId, { date: nextDate, startTime: nextStartTime });
    }
  };

  const handleJumpToDay = (dateKey: string) => {
    setSelectedDate(dateKey);
    setSubView('day');
  };

  return (
    <div className="space-y-6">
      {subView === 'day' ? (
        <TodayHeader
          selectedDate={selectedDate}
          todayKey={todayKey}
          weekStartsOnMonday={weekStartsOnMonday}
          onSelectDate={setSelectedDate}
        />
      ) : (
        <header className="flex items-center justify-between gap-2 pb-5 border-b border-hairline">
          <h1 className="font-serif text-xl sm:text-4xl font-normal tracking-tight text-ink truncate min-w-0">
            {subView === 'week'
              ? formatWeekRange(weekDates)
              : formatMonthYear(selectedYear, selectedMonthIndex)}
          </h1>

          <div className="flex items-center gap-1 shrink-0">
            {subView === 'week' && !isCurrentWeek && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-0.5 sm:mr-1 whitespace-nowrap"
              >
                <span className="sm:hidden">Today</span>
                <span className="hidden sm:inline">This week</span>
              </button>
            )}

            {subView === 'month' && !isCurrentMonth && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-0.5 sm:mr-1 whitespace-nowrap"
              >
                <span className="sm:hidden">Today</span>
                <span className="hidden sm:inline">This month</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setSelectedDate(
                  subView === 'week'
                    ? addDays(selectedDate, -7)
                    : addMonths(selectedDate, -1),
                )
              }
              aria-label={subView === 'week' ? 'Previous week' : 'Previous month'}
              className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={() =>
                setSelectedDate(
                  subView === 'week'
                    ? addDays(selectedDate, 7)
                    : addMonths(selectedDate, 1),
                )
              }
              aria-label={subView === 'week' ? 'Next week' : 'Next month'}
              className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
            </button>
          </div>
        </header>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Calendar view"
          className="grid grid-cols-3 sm:inline-grid sm:min-w-[280px] rounded-xl border border-hairline bg-surface-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'day'}
            onClick={() => setSubView('day')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              subView === 'day'
                ? 'bg-surface text-ink shadow-xs border border-hairline'
                : 'border border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            <CalendarIcon
              className={`h-3.5 w-3.5 ${subView === 'day' ? 'text-accent' : ''}`}
              strokeWidth={1.85}
            />
            <span>Day</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'week'}
            onClick={() => setSubView('week')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              subView === 'week'
                ? 'bg-surface text-ink shadow-xs border border-hairline'
                : 'border border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            <CalendarRange
              className={`h-3.5 w-3.5 ${subView === 'week' ? 'text-accent' : ''}`}
              strokeWidth={1.85}
            />
            <span>Week</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'month'}
            onClick={() => setSubView('month')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              subView === 'month'
                ? 'bg-surface text-ink shadow-xs border border-hairline'
                : 'border border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            <CalendarDays
              className={`h-3.5 w-3.5 ${subView === 'month' ? 'text-accent' : ''}`}
              strokeWidth={1.85}
            />
            <span>Month</span>
          </button>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          {subView === 'day' && (
            <span className="text-xs text-ink-muted">
              {dayEvents.length > 0
                ? `${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}`
                : 'Click any slot to schedule'}
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              setModal({
                kind: 'create-event',
                date: selectedDate,
                startTime: getDefaultEventStartTime(selectedDate, todayKey),
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Add event</span>
          </button>
        </div>
      </div>

      {subView === 'day' && (
        <DayTimeline
          selectedDate={selectedDate}
          todayKey={todayKey}
          events={dayEvents}
          onCreateAtTime={(startTime) =>
            setModal({ kind: 'create-event', date: selectedDate, startTime })
          }
          onEditEvent={(task) =>
            setModal({ kind: 'edit-event', task, occurrenceDate: selectedDate })
          }
          onMoveEvent={handleMoveDayEvent}
        />
      )}

      {subView === 'week' && (
        <CalendarWeekView
          weekDates={weekDates}
          todayKey={todayKey}
          tasks={data.tasks}
          onSelectDay={handleJumpToDay}
          onCreateAtSlot={(date, startTime) =>
            setModal({ kind: 'create-event', date, startTime })
          }
          onEditEvent={(task, occurrenceDate) =>
            setModal({ kind: 'edit-event', task, occurrenceDate })
          }
          onMoveEvent={handleMoveWeekEvent}
        />
      )}

      {subView === 'month' && (
        <CalendarMonthView
          year={selectedYear}
          monthIndex={selectedMonthIndex}
          todayKey={todayKey}
          weekStartsOnMonday={weekStartsOnMonday}
          tasks={data.tasks}
          onSelectDay={handleJumpToDay}
          onEditEvent={(task, occurrenceDate) =>
            setModal({ kind: 'edit-event', task, occurrenceDate })
          }
        />
      )}

      {modal.kind !== 'none' && (
        <TaskEditModal
          kind="event"
          mode={modal.kind === 'create-event' ? 'create' : 'edit'}
          task={modal.kind === 'create-event' ? undefined : modal.task}
          initialTitle={modal.kind === 'create-event' ? modal.initialTitle : undefined}
          initialDate={modal.kind === 'create-event' ? modal.date : modal.occurrenceDate}
          initialStartTime={modal.kind === 'create-event' ? modal.startTime : '09:00'}
          occurrenceDate={modal.kind === 'edit-event' ? modal.occurrenceDate : undefined}
          todayKey={todayKey}
          onSkipOccurrence={skipTaskOccurrence}
          onClose={() => setModal({ kind: 'none' })}
          onCreate={addTask}
          onUpdate={updateTask}
          onDelete={deleteTask}
        />
      )}
    </div>
  );
}
