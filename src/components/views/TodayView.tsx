import { useMemo, useState } from 'react';
import { usePlanner } from '../../context/PlannerContext';
import type { Task } from '../../types/planner';
import { getTodayKey } from '../../utils/date';
import { DailyNoteCard } from '../today/DailyNoteCard';
import { DailyTodoList } from '../today/DailyTodoList';
import { DayTimeline } from '../today/DayTimeline';
import { InboxPanel } from '../today/InboxPanel';
import { QuickTimePickerModal } from '../today/QuickTimePickerModal';
import { RolloverBanner } from '../today/RolloverBanner';
import { TaskEditModal } from '../today/TaskEditModal';
import { TodayHeader } from '../today/TodayHeader';

type ModalState =
  | { kind: 'none' }
  | { kind: 'edit'; task: Task }
  | { kind: 'create-timed'; startTime: string }
  | { kind: 'quick-time'; task: Task };

export function TodayView() {
  const {
    data,
    selectedDate,
    setSelectedDate,
    addTask,
    updateTask,
    toggleTaskCompleted,
    deleteTask,
    rolloverTasksToDate,
    saveDailyNote,
  } = usePlanner();

  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const todayKey = getTodayKey();

  const dayTasks = useMemo(
    () => data.tasks.filter((task) => task.date === selectedDate),
    [data.tasks, selectedDate],
  );

  const timedTasks = useMemo(
    () => dayTasks.filter((task) => Boolean(task.startTime)),
    [dayTasks],
  );

  const inboxTasks = useMemo(
    () => data.tasks.filter((task) => task.date === null),
    [data.tasks],
  );

  const overdueTasks = useMemo(() => {
    if (selectedDate !== todayKey) return [];
    return data.tasks
      .filter((task) => task.date !== null && task.date < todayKey && !task.completed)
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  }, [data.tasks, selectedDate, todayKey]);

  const completedCount = dayTasks.filter((task) => task.completed).length;

  const handleDropTaskOnTimeline = async (taskId: string, startTime: string) => {
    const existing = data.tasks.find((task) => task.id === taskId);
    if (!existing) return;

    await updateTask(taskId, {
      date: selectedDate,
      startTime,
      durationMinutes: existing.durationMinutes ?? 60,
    });
  };

  return (
    <div className="space-y-6">
      <TodayHeader
        selectedDate={selectedDate}
        todayKey={todayKey}
        completedCount={completedCount}
        totalCount={dayTasks.length}
        onSelectDate={setSelectedDate}
      />

      {selectedDate === todayKey && overdueTasks.length > 0 && (
        <RolloverBanner
          overdueTasks={overdueTasks}
          categories={data.categories}
          todayKey={todayKey}
          onMoveAllToToday={(ids) => rolloverTasksToDate(ids, todayKey)}
          onMoveSingleToToday={(id) => rolloverTasksToDate([id], todayKey)}
          onToggleCompleted={toggleTaskCompleted}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <DailyTodoList
            selectedDate={selectedDate}
            todayKey={todayKey}
            tasks={dayTasks}
            categories={data.categories}
            onAddTask={async (title, categoryId) => {
              await addTask({ title, date: selectedDate, categoryId });
            }}
            onToggleCompleted={toggleTaskCompleted}
            onEditTask={(task) => setModal({ kind: 'edit', task })}
            onQuickTime={(task) => setModal({ kind: 'quick-time', task })}
            onDeleteTask={deleteTask}
          />

          <InboxPanel
            selectedDate={selectedDate}
            todayKey={todayKey}
            tasks={inboxTasks}
            categories={data.categories}
            onAddInboxTask={async (title, categoryId) => {
              await addTask({ title, date: null, categoryId });
            }}
            onMoveToDate={(taskId, targetDate) => updateTask(taskId, { date: targetDate })}
            onToggleCompleted={toggleTaskCompleted}
            onEditTask={(task) => setModal({ kind: 'edit', task })}
            onDeleteTask={deleteTask}
          />
        </div>

        <div className="lg:col-span-5">
          <DayTimeline
            selectedDate={selectedDate}
            todayKey={todayKey}
            timedTasks={timedTasks}
            categories={data.categories}
            onCreateAtTime={(startTime) => setModal({ kind: 'create-timed', startTime })}
            onEditTask={(task) => setModal({ kind: 'edit', task })}
            onToggleCompleted={toggleTaskCompleted}
            onDropTask={handleDropTaskOnTimeline}
          />
        </div>
      </div>

      <DailyNoteCard
        date={selectedDate}
        savedNote={data.dailyNotes[selectedDate]}
        onSaveNote={saveDailyNote}
      />

      {(modal.kind === 'edit' || modal.kind === 'create-timed') && (
        <TaskEditModal
          mode={modal.kind === 'edit' ? 'edit' : 'create'}
          task={modal.kind === 'edit' ? modal.task : undefined}
          initialDate={selectedDate}
          initialStartTime={modal.kind === 'create-timed' ? modal.startTime : ''}
          initialDurationMinutes={60}
          todayKey={todayKey}
          categories={data.categories}
          onClose={() => setModal({ kind: 'none' })}
          onCreate={addTask}
          onUpdate={updateTask}
          onDelete={deleteTask}
        />
      )}

      {modal.kind === 'quick-time' && (
        <QuickTimePickerModal
          task={modal.task}
          targetDate={selectedDate}
          onClose={() => setModal({ kind: 'none' })}
          onSchedule={async (taskId, date, startTime, durationMinutes) => {
            await updateTask(taskId, { date, startTime, durationMinutes });
          }}
          onClearTime={async (taskId) => {
            await updateTask(taskId, { startTime: undefined, durationMinutes: undefined });
          }}
        />
      )}
    </div>
  );
}
