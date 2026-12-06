import { useMemo, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, ListTodo } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { Task } from '../../types/planner';
import { addDays, formatWeekRange, getTodayKey, getWeekDates } from '../../utils/date';
import { getTodosForDate, isTaskCompletedOnDate } from '../../utils/recurrence';
import { TasksWeekList } from '../tasks/TasksWeekList';
import { DailyNoteCard } from '../today/DailyNoteCard';
import { DailyTodoList } from '../today/DailyTodoList';
import { RolloverBanner } from '../today/RolloverBanner';
import { TaskEditModal } from '../today/TaskEditModal';
import { TodayHeader } from '../today/TodayHeader';

type TasksSubView = 'day' | 'week';

type ModalState =
  | { kind: 'none' }
  | { kind: 'edit-todo'; task: Task; occurrenceDate: string };

export function TasksView() {
  const {
    data,
    selectedDate,
    setSelectedDate,
    addTask,
    updateTask,
    toggleTaskCompleted,
    skipTaskOccurrence,
    moveTaskToDate,
    deleteTask,
    reorderTasks,
    rolloverTasksToDate,
    saveDailyNote,
  } = usePlanner();

  const [subView, setSubView] = useState<TasksSubView>('day');
  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const todayKey = getTodayKey();
  const weekStartsOnMonday = data.preferences.weekStartsOnMonday;

  const dayTodos = useMemo(
    () => getTodosForDate(data.tasks, selectedDate),
    [data.tasks, selectedDate],
  );

  const orderedTodoIds = useMemo(() => dayTodos.map((task) => task.id), [dayTodos]);

  const openDayTodoCount = useMemo(
    () => dayTodos.filter((task) => !isTaskCompletedOnDate(task, selectedDate)).length,
    [dayTodos, selectedDate],
  );

  const overdueTodos = useMemo(() => {
    if (selectedDate !== todayKey) return [];
    return data.tasks
      .filter(
        (task) => !task.startTime && !task.recurrence && !task.completed && task.date < todayKey,
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.tasks, selectedDate, todayKey]);

  const weekDates = useMemo(
    () => getWeekDates(selectedDate, weekStartsOnMonday),
    [selectedDate, weekStartsOnMonday],
  );

  const isCurrentWeek = weekDates.includes(todayKey);

  const editingTodoIndex =
    modal.kind === 'edit-todo' ? orderedTodoIds.indexOf(modal.task.id) : -1;

  const handleMovePriority = (direction: 'up' | 'down') => {
    if (modal.kind !== 'edit-todo' || editingTodoIndex === -1) return;
    const targetIndex = direction === 'up' ? editingTodoIndex - 1 : editingTodoIndex + 1;
    if (targetIndex < 0 || targetIndex >= orderedTodoIds.length) return;

    const nextIds = [...orderedTodoIds];
    const [moved] = nextIds.splice(editingTodoIndex, 1);
    nextIds.splice(targetIndex, 0, moved);
    void reorderTasks(modal.occurrenceDate, nextIds);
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
        <header className="flex flex-wrap items-center justify-between gap-2 pb-5 border-b border-hairline">
          <div className="min-w-0">
            <h1 className="font-serif text-2xl sm:text-4xl font-normal tracking-tight text-ink">
              {formatWeekRange(weekDates)}
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isCurrentWeek && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-1"
              >
                This week
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, -7))}
              aria-label="Previous week"
              className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, 7))}
              aria-label="Next week"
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
          aria-label="Tasks view"
          className="grid grid-cols-2 sm:inline-grid sm:min-w-[220px] rounded-xl border border-hairline bg-surface-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'day'}
            onClick={() => setSubView('day')}
            className={`inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              subView === 'day'
                ? 'bg-surface text-ink shadow-xs border border-hairline'
                : 'border border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            <ListTodo
              className={`h-3.5 w-3.5 ${subView === 'day' ? 'text-accent' : ''}`}
              strokeWidth={1.85}
            />
            <span>Day</span>
            {openDayTodoCount > 0 && (
              <span className="text-[11px] tabular-nums text-ink-muted">{openDayTodoCount}</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'week'}
            onClick={() => setSubView('week')}
            className={`inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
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
        </div>
      </div>

      <div role="tabpanel" aria-label="Day tasks" className={subView === 'day' ? 'w-full' : 'hidden'}>
        {selectedDate === todayKey && overdueTodos.length > 0 && (
          <RolloverBanner
            overdueTasks={overdueTodos}
            todayKey={todayKey}
            onMoveAllToToday={(ids) => rolloverTasksToDate(ids, todayKey)}
            onMoveSingleToToday={(id) => rolloverTasksToDate([id], todayKey)}
            onToggleCompleted={(id) => toggleTaskCompleted(id, selectedDate)}
          />
        )}

        <DailyTodoList
          selectedDate={selectedDate}
          todayKey={todayKey}
          tasks={dayTodos}
          onAddTask={async (title) => {
            await addTask({ title, date: selectedDate });
          }}
          onToggleCompleted={(id) => toggleTaskCompleted(id, selectedDate)}
          onDeleteTask={deleteTask}
          onReorderTasks={(orderedIds) => reorderTasks(selectedDate, orderedIds)}
          onEditTask={(task) =>
            setModal({ kind: 'edit-todo', task, occurrenceDate: selectedDate })
          }
        />

        <DailyNoteCard
          date={selectedDate}
          savedNote={data.dailyNotes[selectedDate]}
          resizeTrigger={subView}
          onSaveNote={saveDailyNote}
        />
      </div>

      <div
        role="tabpanel"
        aria-label="Week tasks"
        className={subView === 'week' ? 'w-full' : 'hidden'}
      >
        <TasksWeekList
          weekDates={weekDates}
          todayKey={todayKey}
          tasks={data.tasks}
          onSelectDay={(dateKey) => {
            setSelectedDate(dateKey);
            setSubView('day');
          }}
          onAddTask={async (dateKey, title) => {
            await addTask({ title, date: dateKey });
          }}
          onToggleCompleted={(id, occurrenceDate) => toggleTaskCompleted(id, occurrenceDate)}
          onDeleteTask={deleteTask}
          onEditTask={(task, occurrenceDate) =>
            setModal({ kind: 'edit-todo', task, occurrenceDate })
          }
          onMoveTaskToDate={moveTaskToDate}
          onReorderTasks={reorderTasks}
        />
      </div>

      {modal.kind === 'edit-todo' && (
        <TaskEditModal
          kind="todo"
          mode="edit"
          task={modal.task}
          initialDate={modal.occurrenceDate}
          occurrenceDate={modal.occurrenceDate}
          todayKey={todayKey}
          canMoveUp={editingTodoIndex > 0}
          canMoveDown={editingTodoIndex !== -1 && editingTodoIndex < orderedTodoIds.length - 1}
          onMovePriority={subView === 'day' ? handleMovePriority : undefined}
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
