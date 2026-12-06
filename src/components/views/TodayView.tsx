import { useMemo, useState } from 'react';
import { usePlanner } from '../../context/PlannerContext';
import type { Task } from '../../types/planner';
import { getTodayKey } from '../../utils/date';
import { DailyNoteCard } from '../today/DailyNoteCard';
import { DailyTodoList } from '../today/DailyTodoList';
import { DayTimeline } from '../today/DayTimeline';
import { RolloverBanner } from '../today/RolloverBanner';
import { TaskEditModal } from '../today/TaskEditModal';
import { TodayHeader } from '../today/TodayHeader';

type ModalState =
  | { kind: 'none' }
  | { kind: 'edit-todo'; task: Task }
  | { kind: 'edit-event'; task: Task }
  | { kind: 'create-event'; startTime: string };

export function TodayView() {
  const {
    data,
    selectedDate,
    setSelectedDate,
    toggleTimeline,
    addTask,
    updateTask,
    toggleTaskCompleted,
    deleteTask,
    reorderTasks,
    rolloverTasksToDate,
    saveDailyNote,
  } = usePlanner();

  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const todayKey = getTodayKey();
  const showTimeline = data.preferences.showTimeline;

  const dayTodos = useMemo(
    () => data.tasks.filter((task) => task.date === selectedDate && !task.startTime),
    [data.tasks, selectedDate],
  );

  const orderedTodoIds = useMemo(
    () =>
      [...dayTodos]
        .sort((a, b) => {
          const orderA = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
          const orderB = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return a.createdAt.localeCompare(b.createdAt);
        })
        .map((task) => task.id),
    [dayTodos],
  );

  const dayEvents = useMemo(
    () => data.tasks.filter((task) => task.date === selectedDate && Boolean(task.startTime)),
    [data.tasks, selectedDate],
  );

  const overdueTodos = useMemo(() => {
    if (selectedDate !== todayKey) return [];
    return data.tasks
      .filter((task) => !task.startTime && !task.completed && task.date < todayKey)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.tasks, selectedDate, todayKey]);

  const handleMoveEvent = async (taskId: string, startTime: string) => {
    await updateTask(taskId, { startTime });
  };

  const editingTodoIndex =
    modal.kind === 'edit-todo' ? orderedTodoIds.indexOf(modal.task.id) : -1;

  const handleMovePriority = (direction: 'up' | 'down') => {
    if (modal.kind !== 'edit-todo' || editingTodoIndex === -1) return;
    const targetIndex = direction === 'up' ? editingTodoIndex - 1 : editingTodoIndex + 1;
    if (targetIndex < 0 || targetIndex >= orderedTodoIds.length) return;

    const nextIds = [...orderedTodoIds];
    const [moved] = nextIds.splice(editingTodoIndex, 1);
    nextIds.splice(targetIndex, 0, moved);
    void reorderTasks(selectedDate, nextIds);
  };

  return (
    <div className="space-y-6">
      <TodayHeader
        selectedDate={selectedDate}
        todayKey={todayKey}
        weekStartsOnMonday={data.preferences.weekStartsOnMonday}
        showTimeline={showTimeline}
        onSelectDate={setSelectedDate}
        onToggleTimeline={toggleTimeline}
      />

      {showTimeline ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-7">
            {selectedDate === todayKey && overdueTodos.length > 0 && (
              <RolloverBanner
                overdueTasks={overdueTodos}
                todayKey={todayKey}
                onMoveAllToToday={(ids) => rolloverTasksToDate(ids, todayKey)}
                onMoveSingleToToday={(id) => rolloverTasksToDate([id], todayKey)}
                onToggleCompleted={toggleTaskCompleted}
              />
            )}

            <DailyTodoList
              selectedDate={selectedDate}
              todayKey={todayKey}
              tasks={dayTodos}
              onAddTask={async (title) => {
                await addTask({ title, date: selectedDate });
              }}
              onToggleCompleted={toggleTaskCompleted}
              onDeleteTask={deleteTask}
              onReorderTasks={(orderedIds) => reorderTasks(selectedDate, orderedIds)}
              onEditTask={(task) => setModal({ kind: 'edit-todo', task })}
            />

            <DailyNoteCard
              date={selectedDate}
              savedNote={data.dailyNotes[selectedDate]}
              onSaveNote={saveDailyNote}
            />
          </div>

          <div className="lg:col-span-5">
            <DayTimeline
              selectedDate={selectedDate}
              todayKey={todayKey}
              events={dayEvents}
              onCreateAtTime={(startTime) => setModal({ kind: 'create-event', startTime })}
              onEditEvent={(task) => setModal({ kind: 'edit-event', task })}
              onMoveEvent={handleMoveEvent}
            />
          </div>
        </div>
      ) : (
        <div className="max-w-2xl">
          {selectedDate === todayKey && overdueTodos.length > 0 && (
            <RolloverBanner
              overdueTasks={overdueTodos}
              todayKey={todayKey}
              onMoveAllToToday={(ids) => rolloverTasksToDate(ids, todayKey)}
              onMoveSingleToToday={(id) => rolloverTasksToDate([id], todayKey)}
              onToggleCompleted={toggleTaskCompleted}
            />
          )}

          <DailyTodoList
            selectedDate={selectedDate}
            todayKey={todayKey}
            tasks={dayTodos}
            onAddTask={async (title) => {
              await addTask({ title, date: selectedDate });
            }}
            onToggleCompleted={toggleTaskCompleted}
            onDeleteTask={deleteTask}
            onReorderTasks={(orderedIds) => reorderTasks(selectedDate, orderedIds)}
            onEditTask={(task) => setModal({ kind: 'edit-todo', task })}
          />

          <DailyNoteCard
            date={selectedDate}
            savedNote={data.dailyNotes[selectedDate]}
            onSaveNote={saveDailyNote}
          />
        </div>
      )}

      {modal.kind !== 'none' && (
        <TaskEditModal
          kind={modal.kind === 'edit-todo' ? 'todo' : 'event'}
          mode={modal.kind === 'create-event' ? 'create' : 'edit'}
          task={modal.kind === 'create-event' ? undefined : modal.task}
          initialDate={selectedDate}
          initialStartTime={modal.kind === 'create-event' ? modal.startTime : '09:00'}
          todayKey={todayKey}
          canMoveUp={editingTodoIndex > 0}
          canMoveDown={editingTodoIndex !== -1 && editingTodoIndex < orderedTodoIds.length - 1}
          onMovePriority={modal.kind === 'edit-todo' ? handleMovePriority : undefined}
          onClose={() => setModal({ kind: 'none' })}
          onCreate={addTask}
          onUpdate={updateTask}
          onDelete={deleteTask}
        />
      )}
    </div>
  );
}
