import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Extension, type Editor, type Range } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Mention from '@tiptap/extension-mention';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Bold,
  CalendarPlus,
  Check,
  CheckSquare,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  MoreHorizontal,
  Plus,
  Quote,
  Redo2,
  StickyNote,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { usePlanner, type CreateTaskInput } from '../../context/PlannerContext';
import type { KeepNote, Task } from '../../types/planner';
import { getTodayKey } from '../../utils/date';
import {
  editorHtmlToMarkdown,
  looksLikeMarkdown,
  markdownToEditorHtml,
  type TableAlignment,
} from '../../utils/noteMarkdown';
import { isCalendarEvent } from '../../utils/recurrence';
import { TaskEditModal } from '../today/TaskEditModal';
import { EditorPopupMenu, type PopupMenuItem } from './EditorPopupMenu';
import { LinkedTaskItemNodeView, NoteTaskLinkContext } from './LinkedTaskItemNodeView';
import { TableActionsPopover } from './TableActionsPopover';
import { TableControls } from './TableControls';
import { TableGridPicker } from './TableGridPicker';
import {
  exitTableBelow,
  getColumnAlign,
  getTableLocationAtPos,
  handleTableEnterKey,
  handleTableTabKey,
  setTableColumnAlign,
} from './tableUtils';
import { TaskItemPopover } from './TaskItemPopover';

export interface RichNoteEditorHandle {
  focus: () => void;
}

interface RichNoteEditorProps {
  noteId: string;
  dailyNoteDate?: string;
  value: string;
  onChange: (nextMarkdown: string) => void;
  onBlur?: () => void;
  notes: KeepNote[];
  excludeNoteId?: string;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (title: string) => Promise<KeepNote>;
}

interface TaskPopoverState {
  pos: number;
  anchorRect: DOMRect;
  taskId: string | null;
}

type TaskModalState =
  | {
      mode: 'create';
      pos: number;
      initialTitle: string;
      checked: boolean;
    }
  | {
      mode: 'edit';
      task: Task;
    };

const tableAlignAttribute = {
  default: null as TableAlignment,
  parseHTML: (element: HTMLElement): TableAlignment => {
    const raw =
      element.getAttribute('data-align') ||
      element.getAttribute('align') ||
      element.style.textAlign ||
      '';
    const lower = raw.trim().toLowerCase();
    return lower === 'left' || lower === 'center' || lower === 'right' ? lower : null;
  },
  renderHTML: (attributes: Record<string, unknown>) => {
    const align = attributes.align;
    if (align === 'left' || align === 'center' || align === 'right') {
      return {
        'data-align': align,
        style: `text-align: ${align}`,
      };
    }
    return {};
  },
};

const AlignedTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: tableAlignAttribute,
    };
  },
});

const AlignedTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: tableAlignAttribute,
    };
  },
});

const LinkedTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      taskId: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-task-id') || null,
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.taskId ? { 'data-task-id': String(attributes.taskId) } : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(LinkedTaskItemNodeView);
  },
});

function findActiveTaskItemPos(editor: Editor | null): number | null {
  if (!editor) return null;
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    if ($from.node(depth).type.name === 'taskItem') {
      return $from.before(depth);
    }
  }
  return null;
}

function getTaskItemInfo(
  editor: Editor,
  pos: number,
): { text: string; checked: boolean; taskId: string | null } | null {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'taskItem') return null;
  const firstLineText = node.firstChild?.textContent.trim() ?? '';
  const taskId = typeof node.attrs.taskId === 'string' && node.attrs.taskId ? node.attrs.taskId : null;
  return {
    text: firstLineText,
    checked: Boolean(node.attrs.checked),
    taskId,
  };
}

type MentionItem =
  | { kind: 'note'; id: string; title: string }
  | { kind: 'create'; id: '__create__'; title: string };

interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: ReactNode;
  run: (editor: Editor, range: Range) => void;
}

interface ActiveSuggestionState<T> {
  items: T[];
  selectedIndex: number;
  rect: DOMRect | null;
  command: (item: T) => void;
}

interface BubbleState {
  rect: DOMRect;
  isLinkOpen: boolean;
  linkUrl: string;
}

const SLASH_PLUGIN_KEY = new PluginKey('slashCommand');
const ACTIVE_TABLE_CELL_PLUGIN_KEY = new PluginKey('activeTableCell');

const ActiveTableCellExt = Extension.create({
  name: 'activeTableCell',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: ACTIVE_TABLE_CELL_PLUGIN_KEY,
        props: {
          decorations(state) {
            const { $from } = state.selection;
            for (let depth = $from.depth; depth >= 1; depth -= 1) {
              const node = $from.node(depth);
              if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
                const start = $from.before(depth);
                return DecorationSet.create(state.doc, [
                  Decoration.node(start, start + node.nodeSize, {
                    class: 'active-table-cell',
                  }),
                ]);
              }
            }
            return DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    title: 'Heading 1',
    description: 'Large section heading',
    keywords: ['h1', 'heading', 'title'],
    icon: <Heading1 className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    title: 'Heading 2',
    description: 'Medium section heading',
    keywords: ['h2', 'heading', 'subtitle'],
    icon: <Heading2 className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    title: 'Heading 3',
    description: 'Small section heading',
    keywords: ['h3', 'heading'],
    icon: <Heading3 className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
  },
  {
    id: 'checklist',
    title: 'Checklist',
    description: 'Track tasks with checkboxes',
    keywords: ['todo', 'task', 'checkbox', 'checklist'],
    icon: <CheckSquare className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    id: 'bullet',
    title: 'Bullet list',
    description: 'Simple unordered list',
    keywords: ['bullet', 'ul', 'list'],
    icon: <List className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    id: 'ordered',
    title: 'Numbered list',
    description: 'Ordered list with numbers',
    keywords: ['numbered', 'ordered', 'ol', '1'],
    icon: <ListOrdered className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    id: 'quote',
    title: 'Quote',
    description: 'Highlight a quote or callout',
    keywords: ['quote', 'blockquote'],
    icon: <Quote className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    id: 'code',
    title: 'Code block',
    description: 'Formatted code snippet',
    keywords: ['code', 'pre', 'snippet'],
    icon: <FileCode2 className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    id: 'table',
    title: 'Table',
    description: 'Insert a 3×3 markdown table',
    keywords: ['table', 'tabel', 'grid', 'columns', 'rows'],
    icon: <Table2 className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) =>
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: 'divider',
    title: 'Divider',
    description: 'Subtle horizontal rule',
    keywords: ['divider', 'hr', 'line', 'rule'],
    icon: <Minus className="h-4 w-4" strokeWidth={1.85} />,
    run: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

function normalizeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[^\s]+\.[^\s]+/.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function getSelectionRect(editor: Editor): DOMRect | null {
  const { from, to } = editor.state.selection;
  try {
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    const left = Math.min(start.left, end.left);
    const right = Math.max(start.right, end.right);
    const top = Math.min(start.top, end.top);
    const bottom = Math.max(start.bottom, end.bottom);
    return new DOMRect(left, top, Math.max(1, right - left), Math.max(1, bottom - top));
  } catch {
    return null;
  }
}

function shouldSuppressSelectionBubble(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(max-width: 767px)').matches ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export const RichNoteEditor = forwardRef<RichNoteEditorHandle, RichNoteEditorProps>(
  function RichNoteEditor(
    {
      noteId,
      dailyNoteDate,
      value,
      onChange,
      onBlur,
      notes,
      excludeNoteId,
      onOpenNote,
      onCreateNote,
    },
    ref,
  ) {
    const {
      data,
      addTask,
      updateTask,
      moveTaskToDate,
      deleteTask,
      skipTaskOccurrence,
      openTaskDate,
    } = usePlanner();
    const todayKey = getTodayKey();
    const weekStartsOnMonday = data.preferences.weekStartsOnMonday;

    const notesRef = useRef(notes);
    notesRef.current = notes;
    const excludeNoteIdRef = useRef(excludeNoteId);
    excludeNoteIdRef.current = excludeNoteId;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onBlurRef = useRef(onBlur);
    onBlurRef.current = onBlur;
    const onOpenNoteRef = useRef(onOpenNote);
    onOpenNoteRef.current = onOpenNote;
    const onCreateNoteRef = useRef(onCreateNote);
    onCreateNoteRef.current = onCreateNote;

    const lastEmittedMarkdownRef = useRef(value);
    const editorRef = useRef<Editor | null>(null);
    const editorContainerRef = useRef<HTMLDivElement | null>(null);
    const linkInputRef = useRef<HTMLInputElement | null>(null);
    const toolbarRef = useRef<HTMLDivElement | null>(null);
    const mobileToolbarRef = useRef<HTMLDivElement | null>(null);
    const taskToolbarButtonRef = useRef<HTMLButtonElement | null>(null);
    const tableToolbarButtonRef = useRef<HTMLButtonElement | null>(null);

    const [toolbarScrollFade, setToolbarScrollFade] = useState({ left: false, right: false });
    const [mobileToolbarScrollFade, setMobileToolbarScrollFade] = useState({
      left: false,
      right: false,
    });
    const [tablePickerAnchor, setTablePickerAnchor] = useState<DOMRect | null>(null);
    const [tableActionsAnchor, setTableActionsAnchor] = useState<DOMRect | null>(null);
    const [isEditorFocused, setIsEditorFocused] = useState(false);
    const [mobileBarMode, setMobileBarMode] = useState<'format' | 'table'>('format');
    const [mobileKeyboardInset, setMobileKeyboardInset] = useState(0);
    const [mentionState, setMentionState] = useState<ActiveSuggestionState<MentionItem> | null>(
      null,
    );
    const [slashState, setSlashState] = useState<ActiveSuggestionState<SlashCommandItem> | null>(
      null,
    );
    const [bubbleState, setBubbleState] = useState<BubbleState | null>(null);
    const [taskPopover, setTaskPopover] = useState<TaskPopoverState | null>(null);
    const [taskModal, setTaskModal] = useState<TaskModalState | null>(null);
    const [, setSelectionTick] = useState(0);

    const mentionStateRef = useRef(mentionState);
    mentionStateRef.current = mentionState;
    const slashStateRef = useRef(slashState);
    slashStateRef.current = slashState;

    const openLinkPopoverRef = useRef<() => void>(() => {});

    const extensions = useMemo(() => {
      const MentionExt = Mention.configure({
        HTMLAttributes: {
          class: 'note-mention',
        },
        renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id ?? ''}`,
        suggestion: {
          char: '@',
          allowSpaces: true,
          allowedPrefixes: [' ', '('],
          items: ({ query }): MentionItem[] => {
            const trimmed = query.trim();
            const q = trimmed.toLowerCase();
            if (trimmed.length > 60) return [];

            const matching: MentionItem[] = notesRef.current
              .filter((note) => {
                if (note.id === excludeNoteIdRef.current) return false;
                const title = note.title.trim();
                if (!title) return false;
                return q === '' || title.toLowerCase().includes(q);
              })
              .slice(0, 6)
              .map((note) => ({
                kind: 'note',
                id: note.id,
                title: note.title.trim(),
              }));

            const hasExactMatch =
              trimmed !== '' &&
              notesRef.current.some(
                (note) =>
                  note.id !== excludeNoteIdRef.current &&
                  note.title.trim().toLowerCase() === q,
              );

            if (trimmed !== '' && !hasExactMatch) {
              matching.push({
                kind: 'create',
                id: '__create__',
                title: trimmed,
              });
            }

            return matching;
          },
          command: ({ editor, range, props }) => {
            const item = props as unknown as MentionItem;
            if (item.kind === 'create') {
              const titleToCreate = item.title;
              editor
                .chain()
                .focus()
                .insertContentAt(range, [
                  {
                    type: 'mention',
                    attrs: {
                      id: `pending:${titleToCreate}`,
                      label: titleToCreate,
                    },
                  },
                  { type: 'text', text: ' ' },
                ])
                .run();

              void onCreateNoteRef.current(titleToCreate);
              return;
            }

            editor
              .chain()
              .focus()
              .insertContentAt(range, [
                {
                  type: 'mention',
                  attrs: {
                    id: item.id,
                    label: item.title,
                  },
                },
                { type: 'text', text: ' ' },
              ])
              .run();
          },
          render: () => ({
            onStart: (props: SuggestionProps<MentionItem, MentionItem>) => {
              setSlashState(null);
              setBubbleState(null);
              setMentionState({
                items: props.items,
                selectedIndex: 0,
                rect: props.clientRect?.() ?? null,
                command: (item) => props.command(item),
              });
            },
            onUpdate: (props: SuggestionProps<MentionItem, MentionItem>) => {
              setMentionState((prev) => ({
                items: props.items,
                selectedIndex:
                  prev && prev.selectedIndex < props.items.length ? prev.selectedIndex : 0,
                rect: props.clientRect?.() ?? null,
                command: (item) => props.command(item),
              }));
            },
            onExit: () => {
              setMentionState(null);
            },
            onKeyDown: ({ event }: SuggestionKeyDownProps) => {
              const current = mentionStateRef.current;
              if (!current || current.items.length === 0) return false;

              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setMentionState((prev) =>
                  prev
                    ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % prev.items.length }
                    : prev,
                );
                return true;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setMentionState((prev) =>
                  prev
                    ? {
                        ...prev,
                        selectedIndex:
                          (prev.selectedIndex - 1 + prev.items.length) % prev.items.length,
                      }
                    : prev,
                );
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                const chosen = current.items[current.selectedIndex] ?? current.items[0];
                if (chosen) current.command(chosen);
                return true;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setMentionState(null);
                return true;
              }
              return false;
            },
          }),
        },
      });

      const SlashCommandExt = Extension.create({
        name: 'slashCommand',
        addProseMirrorPlugins() {
          return [
            Suggestion<SlashCommandItem, SlashCommandItem>({
              pluginKey: SLASH_PLUGIN_KEY,
              editor: this.editor,
              char: '/',
              allowedPrefixes: [' '],
              items: ({ query }) => {
                const q = query.trim().toLowerCase();
                if (!q) return SLASH_COMMANDS;
                return SLASH_COMMANDS.filter(
                  (cmd) =>
                    cmd.title.toLowerCase().includes(q) ||
                    cmd.keywords.some((kw) => kw.includes(q)),
                );
              },
              command: ({ editor, range, props }) => {
                props.run(editor, range);
              },
              render: () => ({
                onStart: (props: SuggestionProps<SlashCommandItem, SlashCommandItem>) => {
                  setMentionState(null);
                  setBubbleState(null);
                  setSlashState({
                    items: props.items,
                    selectedIndex: 0,
                    rect: props.clientRect?.() ?? null,
                    command: (item) => props.command(item),
                  });
                },
                onUpdate: (props: SuggestionProps<SlashCommandItem, SlashCommandItem>) => {
                  setSlashState((prev) => ({
                    items: props.items,
                    selectedIndex:
                      prev && prev.selectedIndex < props.items.length ? prev.selectedIndex : 0,
                    rect: props.clientRect?.() ?? null,
                    command: (item) => props.command(item),
                  }));
                },
                onExit: () => {
                  setSlashState(null);
                },
                onKeyDown: ({ event }: SuggestionKeyDownProps) => {
                  const current = slashStateRef.current;
                  if (!current || current.items.length === 0) return false;

                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setSlashState((prev) =>
                      prev
                        ? { ...prev, selectedIndex: (prev.selectedIndex + 1) % prev.items.length }
                        : prev,
                    );
                    return true;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setSlashState((prev) =>
                      prev
                        ? {
                            ...prev,
                            selectedIndex:
                              (prev.selectedIndex - 1 + prev.items.length) % prev.items.length,
                          }
                        : prev,
                    );
                    return true;
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    const chosen = current.items[current.selectedIndex] ?? current.items[0];
                    if (chosen) current.command(chosen);
                    return true;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setSlashState(null);
                    return true;
                  }
                  return false;
                },
              }),
            }),
          ];
        },
      });

      return [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
          link: false,
        }),
        Table.configure({
          resizable: false,
          renderWrapper: true,
        }),
        TableRow,
        AlignedTableHeader,
        AlignedTableCell,
        ActiveTableCellExt,
        TaskList,
        LinkedTaskItem.configure({
          nested: true,
        }),
        Link.configure({
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        }),
        Placeholder.configure({
          placeholder: 'Start writing... Type / for blocks or @ to link',
        }),
        MentionExt,
        SlashCommandExt,
      ];
    }, []);

    const syncBubbleToolbar = useCallback((instance: Editor) => {
      if (mentionStateRef.current || slashStateRef.current) {
        setBubbleState(null);
        return;
      }

      if (shouldSuppressSelectionBubble()) {
        setBubbleState((prev) => (prev?.isLinkOpen ? prev : null));
        return;
      }

      const { empty } = instance.state.selection;
      if (empty || instance.isActive('codeBlock')) {
        setBubbleState((prev) => (prev?.isLinkOpen ? prev : null));
        return;
      }

      const rect = getSelectionRect(instance);
      if (!rect) {
        setBubbleState(null);
        return;
      }

      setBubbleState((prev) => ({
        rect,
        isLinkOpen: prev?.isLinkOpen ?? false,
        linkUrl: prev?.isLinkOpen
          ? prev.linkUrl
          : ((instance.getAttributes('link').href as string | undefined) ?? ''),
      }));
    }, []);

    const editor = useEditor({
      extensions,
      content: markdownToEditorHtml(value, notes, excludeNoteId),
      editorProps: {
        attributes: {
          id: 'note-body-editor',
          'aria-label': 'Note content',
        },
        handleKeyDown: (_view, event) => {
          const currentEditor = editorRef.current;
          if (!currentEditor) return false;

          if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            openLinkPopoverRef.current();
            return true;
          }

          if (event.key === 'Enter' && !mentionStateRef.current && !slashStateRef.current) {
            if (currentEditor.isActive('table')) {
              if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                return exitTableBelow(currentEditor);
              }
              if (event.shiftKey) {
                event.preventDefault();
                return currentEditor.commands.setHardBreak();
              }
              if (!event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault();
                return handleTableEnterKey(currentEditor);
              }
            }
          }

          if (event.key === 'Tab') {
            if (currentEditor.isActive('table') && !mentionStateRef.current && !slashStateRef.current) {
              if (handleTableTabKey(currentEditor, event.shiftKey)) {
                event.preventDefault();
                return true;
              }
            }
            if (currentEditor.isActive('taskItem')) {
              event.preventDefault();
              return event.shiftKey
                ? currentEditor.commands.liftListItem('taskItem')
                : currentEditor.commands.sinkListItem('taskItem');
            }
            if (currentEditor.isActive('listItem')) {
              event.preventDefault();
              return event.shiftKey
                ? currentEditor.commands.liftListItem('listItem')
                : currentEditor.commands.sinkListItem('listItem');
            }
          }

          return false;
        },
        handlePaste: (_view, event) => {
          const currentEditor = editorRef.current;
          if (!currentEditor) return false;
          if (currentEditor.isActive('codeBlock')) return false;

          const plain = event.clipboardData?.getData('text/plain') ?? '';
          if (!plain.trim() || !looksLikeMarkdown(plain)) return false;

          const html = markdownToEditorHtml(plain, notesRef.current, excludeNoteIdRef.current);
          if (!html) return false;

          event.preventDefault();
          const singleInlineParagraph = html.match(/^<p>([\s\S]*)<\/p>$/);
          const contentToInsert =
            singleInlineParagraph &&
            !singleInlineParagraph[1].includes('</p>') &&
            !singleInlineParagraph[1].includes('<br>')
              ? singleInlineParagraph[1]
              : html;

          currentEditor.chain().focus().insertContent(contentToInsert).run();
          return true;
        },
        handleClick: (_view, _pos, event) => {
          const target = event.target as HTMLElement | null;
          if (!target) return false;

          const mentionEl = target.closest('[data-type="mention"]') as HTMLElement | null;
          if (mentionEl) {
            const mentionId = mentionEl.getAttribute('data-id');
            const mentionLabel = (
              mentionEl.getAttribute('data-label') ??
              mentionEl.textContent?.replace(/^@/, '') ??
              ''
            )
              .trim()
              .toLowerCase();

            const matchedNote =
              notesRef.current.find((n) => n.id === mentionId) ??
              notesRef.current.find((n) => n.title.trim().toLowerCase() === mentionLabel);

            if (matchedNote) {
              event.preventDefault();
              setMentionState(null);
              setSlashState(null);
              setBubbleState(null);
              onOpenNoteRef.current(matchedNote.id);
              return true;
            }
          }

          const anchorEl = target.closest('a[href]') as HTMLAnchorElement | null;
          if (anchorEl) {
            const href = anchorEl.getAttribute('href');
            if (href) {
              event.preventDefault();
              window.open(href, '_blank', 'noopener,noreferrer');
              return true;
            }
          }

          return false;
        },
      },
      onUpdate: ({ editor: instance }) => {
        const nextMd = editorHtmlToMarkdown(instance.getHTML());
        lastEmittedMarkdownRef.current = nextMd;
        onChangeRef.current(nextMd);
      },
      onSelectionUpdate: ({ editor: instance }) => {
        setSelectionTick((tick) => tick + 1);
        syncBubbleToolbar(instance);
      },
      onTransaction: ({ editor: instance }) => {
        setSelectionTick((tick) => tick + 1);
        if (!instance.state.selection.empty) {
          syncBubbleToolbar(instance);
        }
      },
      onFocus: () => {
        setIsEditorFocused(true);
      },
      onBlur: () => {
        setIsEditorFocused(false);
        onBlurRef.current?.();
      },
    });

    editorRef.current = editor;

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          editorRef.current?.commands.focus('end');
        },
      }),
      [],
    );

    const openLinkPopover = useCallback(() => {
      const currentEditor = editorRef.current;
      if (!currentEditor) return;
      const rect = getSelectionRect(currentEditor);
      if (!rect) return;
      const existingHref = (currentEditor.getAttributes('link').href as string | undefined) ?? '';
      setBubbleState({
        rect,
        isLinkOpen: true,
        linkUrl: existingHref,
      });
      window.requestAnimationFrame(() => {
        linkInputRef.current?.focus();
        linkInputRef.current?.select();
      });
    }, []);

    openLinkPopoverRef.current = openLinkPopover;

    // Load note content when switching between notes
    useEffect(() => {
      if (!editor) return;
      lastEmittedMarkdownRef.current = value;
      const html = markdownToEditorHtml(value, notesRef.current, excludeNoteId);
      editor.commands.setContent(html, { emitUpdate: false });
      setBubbleState(null);
      setMentionState(null);
      setSlashState(null);
      setTaskPopover(null);
      setTablePickerAnchor(null);
      setTableActionsAnchor(null);
      // Only re-initialize full editor document when noteId changes
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor, noteId]);

    // Sync external updates (e.g. Firestore sync from another device) when editor isn't focused
    useEffect(() => {
      if (!editor) return;
      if (value === lastEmittedMarkdownRef.current) return;
      if (editor.isFocused) return;
      lastEmittedMarkdownRef.current = value;
      const html = markdownToEditorHtml(value, notesRef.current, excludeNoteId);
      editor.commands.setContent(html, { emitUpdate: false });
    }, [editor, value, excludeNoteId]);

    const handleApplyLink = (event: FormEvent) => {
      event.preventDefault();
      if (!editor || !bubbleState) return;
      const normalized = normalizeHref(bubbleState.linkUrl);
      if (!normalized) {
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
        setBubbleState(null);
        return;
      }

      if (editor.state.selection.empty && !editor.isActive('link')) {
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'text',
            text: normalized,
            marks: [{ type: 'link', attrs: { href: normalized } }],
          })
          .run();
      } else {
        editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
      }

      setBubbleState(null);
    };

    const handleRemoveLink = () => {
      if (!editor) return;
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setBubbleState(null);
    };

    const mentionPopupItems: PopupMenuItem[] = useMemo(() => {
      if (!mentionState) return [];
      return mentionState.items.map((item) =>
        item.kind === 'create'
          ? {
              id: `__create__:${item.title}`,
              label: `Create "${item.title}"`,
              description: 'Create note in background & link',
              icon: <Plus className="h-3.5 w-3.5" strokeWidth={2} />,
              accent: true,
            }
          : {
              id: item.id,
              label: item.title,
              icon: <StickyNote className="h-3.5 w-3.5" strokeWidth={1.85} />,
            },
      );
    }, [mentionState]);

    const slashPopupItems: PopupMenuItem[] = useMemo(() => {
      if (!slashState) return [];
      return slashState.items.map((item) => ({
        id: item.id,
        label: item.title,
        description: item.description,
        icon: item.icon,
      }));
    }, [slashState]);

    const bubbleToolbarStyle = useMemo(() => {
      if (!bubbleState) return undefined;
      const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const toolbarWidth = bubbleState.isLinkOpen ? 300 : 204;
      const centerX = bubbleState.rect.left + bubbleState.rect.width / 2;
      const left = Math.max(
        12,
        Math.min(centerX - toolbarWidth / 2, viewportWidth - toolbarWidth - 12),
      );
      const top =
        bubbleState.rect.top > 64
          ? bubbleState.rect.top - (bubbleState.isLinkOpen ? 50 : 44)
          : bubbleState.rect.bottom + 8;
      return { position: 'fixed' as const, top, left };
    }, [bubbleState]);

    const setTaskItemTaskId = useCallback((pos: number, nextTaskId: string | null) => {
      const currentEditor = editorRef.current;
      if (!currentEditor) return;
      const node = currentEditor.state.doc.nodeAt(pos);
      if (!node || node.type.name !== 'taskItem') return;
      const tr = currentEditor.state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        taskId: nextTaskId,
      });
      currentEditor.view.dispatch(tr);
      window.setTimeout(() => {
        onBlurRef.current?.();
      }, 0);
    }, []);

    const handleOpenTaskPopover = useCallback(
      (pos: number, anchorRect: DOMRect, taskId: string | null) => {
        setBubbleState(null);
        setMentionState(null);
        setSlashState(null);
        setTaskPopover({ pos, anchorRect, taskId });
      },
      [],
    );

    const activeTaskItemPos = findActiveTaskItemPos(editor);
    const activeTaskItemInfo =
      editor && activeTaskItemPos !== null ? getTaskItemInfo(editor, activeTaskItemPos) : null;
    const activeLinkedTask = activeTaskItemInfo?.taskId
      ? (data.tasks.find((t) => t.id === activeTaskItemInfo.taskId) ?? null)
      : null;

    const popoverLinkedTask = taskPopover?.taskId
      ? (data.tasks.find((t) => t.id === taskPopover.taskId) ?? null)
      : null;

    const handlePopoverSelectDate = useCallback(
      async (pickedDate: string) => {
        if (!taskPopover || !editor) return;
        const info = getTaskItemInfo(editor, taskPopover.pos);
        if (!info) return;

        const existingTask = info.taskId
          ? (data.tasks.find((t) => t.id === info.taskId) ?? null)
          : null;

        if (existingTask) {
          if (existingTask.recurrence) {
            await updateTask(existingTask.id, { date: pickedDate });
          } else {
            await moveTaskToDate(existingTask.id, pickedDate);
          }
          return;
        }

        const created = await addTask({
          title: info.text || 'Untitled task',
          date: pickedDate,
          completed: info.checked,
          sourceNoteId: noteId,
        });
        if (created) {
          setTaskItemTaskId(taskPopover.pos, created.id);
        }
      },
      [taskPopover, editor, data.tasks, updateTask, moveTaskToDate, addTask, noteId, setTaskItemTaskId],
    );

    const handlePopoverMoreOptions = useCallback(() => {
      if (!taskPopover || !editor) return;
      const info = getTaskItemInfo(editor, taskPopover.pos);
      if (!info) return;
      setTaskModal({
        mode: 'create',
        pos: taskPopover.pos,
        initialTitle: info.text,
        checked: info.checked,
      });
    }, [taskPopover, editor]);

    const handlePopoverUnlink = useCallback(async () => {
      if (!taskPopover) return;
      const taskIdToUnlink = taskPopover.taskId;
      setTaskItemTaskId(taskPopover.pos, null);
      if (taskIdToUnlink) {
        await updateTask(taskIdToUnlink, { sourceNoteId: undefined });
      }
    }, [taskPopover, setTaskItemTaskId, updateTask]);

    const taskLinkContextValue = useMemo(
      () => ({
        tasks: data.tasks,
        todayKey,
        activeTaskItemPos,
        onOpenTaskPopover: handleOpenTaskPopover,
      }),
      [data.tasks, todayKey, activeTaskItemPos, handleOpenTaskPopover],
    );

    const canIndent = Boolean(
      editor && (editor.isActive('taskItem') || editor.isActive('listItem')),
    );
    const isInTable = Boolean(editor && editor.isActive('table'));
    const activeTableLoc =
      editor && isInTable ? getTableLocationAtPos(editor, editor.state.selection.from) : null;
    const activeTableAlign = activeTableLoc ? getColumnAlign(activeTableLoc) : null;

    useEffect(() => {
      if (!isInTable) {
        setTableActionsAnchor(null);
        setMobileBarMode('format');
      } else {
        setTablePickerAnchor(null);
        setMobileBarMode('table');
      }
    }, [isInTable]);

    useEffect(() => {
      if (typeof window === 'undefined' || !window.visualViewport) return;
      const vv = window.visualViewport;
      const updateInset = () => {
        const inset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
        setMobileKeyboardInset(inset > 40 ? inset : 0);
      };
      updateInset();
      vv.addEventListener('resize', updateInset);
      vv.addEventListener('scroll', updateInset);
      return () => {
        vv.removeEventListener('resize', updateInset);
        vv.removeEventListener('scroll', updateInset);
      };
    }, []);

    const cycleActiveColumnAlign = () => {
      if (!editor || !activeTableLoc) return;
      const order: TableAlignment[] = ['left', 'center', 'right', null];
      const idx = order.indexOf(activeTableAlign);
      const next = order[(idx + 1) % order.length];
      setTableColumnAlign(editor, activeTableLoc, next);
    };

    const showMobileBottomPill = Boolean(
      editor &&
        (isEditorFocused ||
          tablePickerAnchor ||
          tableActionsAnchor ||
          taskPopover ||
          bubbleState?.isLinkOpen),
    );

    const syncToolbarFade = useCallback(() => {
      const el = toolbarRef.current;
      if (!el) return;
      const canScrollLeft = el.scrollLeft > 4;
      const canScrollRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setToolbarScrollFade((prev) =>
        prev.left === canScrollLeft && prev.right === canScrollRight
          ? prev
          : { left: canScrollLeft, right: canScrollRight },
      );
    }, []);

    const syncMobileToolbarFade = useCallback(() => {
      const el = mobileToolbarRef.current;
      if (!el) return;
      const canScrollLeft = el.scrollLeft > 4;
      const canScrollRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMobileToolbarScrollFade((prev) =>
        prev.left === canScrollLeft && prev.right === canScrollRight
          ? prev
          : { left: canScrollLeft, right: canScrollRight },
      );
    }, []);

    useEffect(() => {
      syncToolbarFade();
      const el = toolbarRef.current;
      if (!el) return;
      const observer = new ResizeObserver(syncToolbarFade);
      observer.observe(el);
      return () => observer.disconnect();
    }, [syncToolbarFade, canIndent, isInTable, editor]);

    useEffect(() => {
      syncMobileToolbarFade();
      const el = mobileToolbarRef.current;
      if (!el) return;
      const observer = new ResizeObserver(syncMobileToolbarFade);
      observer.observe(el);
      return () => observer.disconnect();
    }, [syncMobileToolbarFade, showMobileBottomPill, mobileBarMode, canIndent, isInTable, editor]);

    const isApple =
      typeof navigator !== 'undefined' &&
      /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
    const mod = isApple ? '⌘' : 'Ctrl+';

    return (
      <div className="space-y-3">
        {editor && (
          <div className="hidden md:block sticky top-0 z-20 bg-canvas/95 backdrop-blur-sm py-1.5 -mx-1 px-1 border-b border-hairline/70">
            <div
              ref={toolbarRef}
              role="toolbar"
              aria-label="Formatting"
              onScroll={syncToolbarFade}
              onMouseDown={(e) => e.preventDefault()}
              className="no-scrollbar flex items-center gap-0.5 overflow-x-auto"
            >
            <ToolbarButton
              active={editor.isActive('heading', { level: 1 })}
              label="Heading 1"
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            >
              <Heading1 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('heading', { level: 2 })}
              label="Heading 2"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('heading', { level: 3 })}
              label="Heading 3"
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>

            <span className="mx-1 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

            <ToolbarButton
              active={editor.isActive('bold')}
              label="Bold"
              tooltip={`Bold (${mod}B)`}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('italic')}
              label="Italic"
              tooltip={`Italic (${mod}I)`}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('strike')}
              label="Strikethrough"
              tooltip={`Strikethrough (${mod}Shift+S)`}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('code')}
              label="Inline code"
              tooltip={`Inline code (${mod}E)`}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>

            <span className="mx-1 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

            <ToolbarButton
              active={editor.isActive('taskList')}
              label="Checklist"
              onClick={() => editor.chain().focus().toggleTaskList().run()}
            >
              <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('bulletList')}
              label="Bullet list"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('orderedList')}
              label="Numbered list"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('blockquote')}
              label="Quote"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              active={editor.isActive('codeBlock')}
              label="Code block"
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            >
              <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>
            <button
              ref={tableToolbarButtonRef}
              type="button"
              data-table-trigger
              onClick={() => {
                const rect = tableToolbarButtonRef.current?.getBoundingClientRect();
                if (isInTable) {
                  if (!rect) return;
                  setTableActionsAnchor((prev) => (prev ? null : rect));
                  return;
                }
                if (!rect) {
                  editor
                    .chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run();
                  return;
                }
                setTablePickerAnchor((prev) => (prev ? null : rect));
              }}
              aria-label={isInTable ? 'Table options' : 'Insert table'}
              aria-pressed={isInTable || Boolean(tablePickerAnchor) || Boolean(tableActionsAnchor)}
              title={isInTable ? 'Table options' : 'Insert table'}
              className={`inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isInTable || tablePickerAnchor || tableActionsAnchor
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
            <ToolbarButton
              active={false}
              label="Divider"
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>

            <span className="mx-1 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

            <ToolbarButton
              active={editor.isActive('link')}
              label="Link"
              tooltip={`Link (${mod}Shift+K)`}
              onClick={openLinkPopover}
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.9} />
            </ToolbarButton>

            {canIndent && (
              <>
                <span className="mx-1 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />
                {activeTaskItemPos !== null && (
                  <button
                    ref={taskToolbarButtonRef}
                    type="button"
                    onClick={() => {
                      const anchorRect =
                        taskToolbarButtonRef.current?.getBoundingClientRect() ??
                        getSelectionRect(editor);
                      if (!anchorRect) return;
                      handleOpenTaskPopover(
                        activeTaskItemPos,
                        anchorRect,
                        activeLinkedTask?.id ?? null,
                      );
                    }}
                    aria-label={activeLinkedTask ? 'Manage linked task' : 'Turn checkbox into task'}
                    aria-pressed={Boolean(activeLinkedTask)}
                    title={activeLinkedTask ? 'Manage linked task' : 'Turn into task'}
                    className={`inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                      activeLinkedTask
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </button>
                )}
                <ToolbarButton
                  active={false}
                  label="Outdent"
                  onClick={() => {
                    if (editor.isActive('taskItem')) {
                      editor.chain().focus().liftListItem('taskItem').run();
                    } else {
                      editor.chain().focus().liftListItem('listItem').run();
                    }
                  }}
                >
                  <IndentDecrease className="h-3.5 w-3.5" strokeWidth={1.9} />
                </ToolbarButton>
                <ToolbarButton
                  active={false}
                  label="Indent"
                  onClick={() => {
                    if (editor.isActive('taskItem')) {
                      editor.chain().focus().sinkListItem('taskItem').run();
                    } else {
                      editor.chain().focus().sinkListItem('listItem').run();
                    }
                  }}
                >
                  <IndentIncrease className="h-3.5 w-3.5" strokeWidth={1.9} />
                </ToolbarButton>
              </>
            )}
            </div>

            {toolbarScrollFade.left && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0 bottom-0 w-6 bg-gradient-to-r from-canvas to-transparent"
              />
            )}
            {toolbarScrollFade.right && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-canvas to-transparent"
              />
            )}
          </div>
        )}

        <NoteTaskLinkContext.Provider value={taskLinkContextValue}>
          <div
            ref={editorContainerRef}
            className="relative note-prose"
            onMouseDown={(e) => {
              if (bubbleState?.isLinkOpen && !(e.target as HTMLElement).closest('[data-bubble-bar]')) {
                setBubbleState((prev) =>
                  !prev || shouldSuppressSelectionBubble() ? null : { ...prev, isLinkOpen: false },
                );
              }
            }}
          >
            <EditorContent editor={editor} />
            <TableControls editor={editor} containerRef={editorContainerRef} />
          </div>
        </NoteTaskLinkContext.Provider>

        {editor && tablePickerAnchor && !isInTable && (
          <TableGridPicker
            anchorRect={tablePickerAnchor}
            onSelect={(rows, cols) => {
              setTablePickerAnchor(null);
              editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
            }}
            onClose={() => setTablePickerAnchor(null)}
          />
        )}

        {editor && tableActionsAnchor && isInTable && (
          <TableActionsPopover
            editor={editor}
            anchorRect={tableActionsAnchor}
            onClose={() => setTableActionsAnchor(null)}
          />
        )}

        {/* Mobile Floating Bottom Pill (only while editing; morphs between Formatting and Table modes) */}
        {editor && showMobileBottomPill && (
          <div
            role="toolbar"
            aria-label={isInTable && mobileBarMode === 'table' ? 'Table controls' : 'Formatting'}
            onMouseDown={(e) => e.preventDefault()}
            style={{
              bottom:
                mobileKeyboardInset > 0
                  ? `${mobileKeyboardInset + 8}px`
                  : 'calc(0.75rem + env(safe-area-inset-bottom))',
            }}
            className="md:hidden fixed left-3 right-3 max-w-[26rem] mx-auto z-40 flex items-center gap-1 rounded-2xl border border-hairline bg-surface/95 backdrop-blur-md shadow-xl px-1.5 py-1 text-xs"
          >
            {isInTable && mobileBarMode === 'table' && activeTableLoc ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setTableActionsAnchor(null);
                    setMobileBarMode('format');
                  }}
                  aria-label="Switch to text formatting"
                  title="Text formatting"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-secondary active:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
                >
                  <Type className="h-4 w-4" strokeWidth={1.9} />
                </button>

                <span className="h-5 w-px bg-hairline shrink-0" aria-hidden="true" />

                <div className="no-scrollbar flex flex-1 items-center justify-center gap-1 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addRowAfter().run()}
                    aria-label="Insert row below"
                    className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-ink-secondary active:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
                  >
                    <BetweenHorizontalEnd className="h-4 w-4" strokeWidth={1.9} />
                    <span>Row</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addColumnAfter().run()}
                    aria-label="Insert column right"
                    className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-ink-secondary active:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
                  >
                    <BetweenVerticalEnd className="h-4 w-4" strokeWidth={1.9} />
                    <span>Col</span>
                  </button>

                  <button
                    type="button"
                    onClick={cycleActiveColumnAlign}
                    aria-label={
                      activeTableAlign
                        ? `Column alignment: ${activeTableAlign} (tap to cycle)`
                        : 'Align column (tap to cycle)'
                    }
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                      activeTableAlign
                        ? 'bg-accent-soft text-accent border-accent/30'
                        : 'border-transparent text-ink-secondary active:bg-surface-subtle'
                    }`}
                  >
                    {activeTableAlign === 'center' ? (
                      <AlignCenter className="h-4 w-4" strokeWidth={1.9} />
                    ) : activeTableAlign === 'right' ? (
                      <AlignRight className="h-4 w-4" strokeWidth={1.9} />
                    ) : (
                      <AlignLeft className="h-4 w-4" strokeWidth={1.9} />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={activeTableLoc.isHeaderRow || activeTableLoc.rowCount <= 1}
                    onClick={() => editor.chain().focus().deleteRow().run()}
                    aria-label="Delete row"
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      activeTableLoc.isHeaderRow || activeTableLoc.rowCount <= 1
                        ? 'opacity-35 cursor-not-allowed text-ink-muted'
                        : 'text-ink-secondary active:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.9} />
                  </button>

                  <button
                    type="button"
                    data-table-trigger
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setTableActionsAnchor((prev) => (prev ? null : rect));
                    }}
                    aria-label="More table options"
                    aria-pressed={Boolean(tableActionsAnchor)}
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      tableActionsAnchor
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-secondary active:bg-surface-subtle'
                    }`}
                  >
                    <MoreHorizontal className="h-4 w-4" strokeWidth={1.9} />
                  </button>
                </div>
              </>
            ) : (
              <>
                {isInTable && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTablePickerAnchor(null);
                        setMobileBarMode('table');
                      }}
                      aria-label="Switch to table controls"
                      title="Table controls"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent transition-colors cursor-pointer"
                    >
                      <Table2 className="h-4 w-4" strokeWidth={1.9} />
                    </button>
                    <span className="h-5 w-px bg-hairline shrink-0" aria-hidden="true" />
                  </>
                )}

                <div className="relative flex-1 min-w-0">
                  <div
                    ref={mobileToolbarRef}
                    onScroll={syncMobileToolbarFade}
                    className="no-scrollbar flex items-center gap-0.5 overflow-x-auto"
                  >
                    <ToolbarButton
                      active={false}
                      disabled={!editor.can().undo()}
                      label="Undo"
                      onClick={() => editor.chain().focus().undo().run()}
                    >
                      <Undo2 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={false}
                      disabled={!editor.can().redo()}
                      label="Redo"
                      onClick={() => editor.chain().focus().redo().run()}
                    >
                      <Redo2 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    <span className="mx-0.5 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

                    <ToolbarButton
                      active={editor.isActive('heading', { level: 1 })}
                      label="Heading 1"
                      onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                    >
                      <Heading1 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('heading', { level: 2 })}
                      label="Heading 2"
                      onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                    >
                      <Heading2 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('heading', { level: 3 })}
                      label="Heading 3"
                      onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                    >
                      <Heading3 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    <span className="mx-0.5 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

                    <ToolbarButton
                      active={editor.isActive('bold')}
                      label="Bold"
                      onClick={() => editor.chain().focus().toggleBold().run()}
                    >
                      <Bold className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('italic')}
                      label="Italic"
                      onClick={() => editor.chain().focus().toggleItalic().run()}
                    >
                      <Italic className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('strike')}
                      label="Strikethrough"
                      onClick={() => editor.chain().focus().toggleStrike().run()}
                    >
                      <Strikethrough className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('code')}
                      label="Inline code"
                      onClick={() => editor.chain().focus().toggleCode().run()}
                    >
                      <Code className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    <span className="mx-0.5 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />

                    <ToolbarButton
                      active={editor.isActive('taskList')}
                      label="Checklist"
                      onClick={() => editor.chain().focus().toggleTaskList().run()}
                    >
                      <CheckSquare className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('bulletList')}
                      label="Bullet list"
                      onClick={() => editor.chain().focus().toggleBulletList().run()}
                    >
                      <List className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('orderedList')}
                      label="Numbered list"
                      onClick={() => editor.chain().focus().toggleOrderedList().run()}
                    >
                      <ListOrdered className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('blockquote')}
                      label="Quote"
                      onClick={() => editor.chain().focus().toggleBlockquote().run()}
                    >
                      <Quote className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>
                    <ToolbarButton
                      active={editor.isActive('codeBlock')}
                      label="Code block"
                      onClick={() => editor.chain().focus().toggleCodeBlock().run()}
                    >
                      <FileCode2 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    {!isInTable && (
                      <button
                        type="button"
                        data-table-trigger
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setTablePickerAnchor((prev) => (prev ? null : rect));
                        }}
                        aria-label="Insert table"
                        aria-pressed={Boolean(tablePickerAnchor)}
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          tablePickerAnchor
                            ? 'bg-accent-soft text-accent'
                            : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <Table2 className="h-4 w-4" strokeWidth={1.9} />
                      </button>
                    )}

                    <ToolbarButton
                      active={false}
                      label="Divider"
                      onClick={() => editor.chain().focus().setHorizontalRule().run()}
                    >
                      <Minus className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    <ToolbarButton
                      active={editor.isActive('link')}
                      label="Link"
                      onClick={openLinkPopover}
                    >
                      <Link2 className="h-4 w-4" strokeWidth={1.9} />
                    </ToolbarButton>

                    {canIndent && (
                      <>
                        <span className="mx-0.5 h-4 w-px bg-hairline shrink-0" aria-hidden="true" />
                        {activeTaskItemPos !== null && (
                          <button
                            type="button"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              handleOpenTaskPopover(
                                activeTaskItemPos,
                                rect,
                                activeLinkedTask?.id ?? null,
                              );
                            }}
                            aria-label={
                              activeLinkedTask ? 'Manage linked task' : 'Turn checkbox into task'
                            }
                            aria-pressed={Boolean(activeLinkedTask)}
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                              activeLinkedTask
                                ? 'bg-accent-soft text-accent'
                                : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                            }`}
                          >
                            <CalendarPlus className="h-4 w-4" strokeWidth={1.9} />
                          </button>
                        )}
                        <ToolbarButton
                          active={false}
                          label="Outdent"
                          onClick={() => {
                            if (editor.isActive('taskItem')) {
                              editor.chain().focus().liftListItem('taskItem').run();
                            } else {
                              editor.chain().focus().liftListItem('listItem').run();
                            }
                          }}
                        >
                          <IndentDecrease className="h-4 w-4" strokeWidth={1.9} />
                        </ToolbarButton>
                        <ToolbarButton
                          active={false}
                          label="Indent"
                          onClick={() => {
                            if (editor.isActive('taskItem')) {
                              editor.chain().focus().sinkListItem('taskItem').run();
                            } else {
                              editor.chain().focus().sinkListItem('listItem').run();
                            }
                          }}
                        >
                          <IndentIncrease className="h-4 w-4" strokeWidth={1.9} />
                        </ToolbarButton>
                      </>
                    )}
                  </div>

                  {mobileToolbarScrollFade.left && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-0 bottom-0 w-5 bg-gradient-to-r from-surface to-transparent"
                    />
                  )}
                  {mobileToolbarScrollFade.right && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute right-0 top-0 bottom-0 w-6 bg-gradient-to-l from-surface to-transparent"
                    />
                  )}
                </div>
              </>
            )}

            <span className="h-5 w-px bg-hairline shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={() => {
                setTablePickerAnchor(null);
                setTableActionsAnchor(null);
                setTaskPopover(null);
                setBubbleState(null);
                editor.commands.blur();
              }}
              aria-label="Done editing"
              className="px-2.5 h-9 shrink-0 rounded-xl text-xs font-medium text-accent hover:bg-accent-soft/60 active:bg-accent-soft transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        )}

        {taskPopover && (
          <TaskItemPopover
            anchorRect={taskPopover.anchorRect}
            todayKey={todayKey}
            weekStartsOnMonday={weekStartsOnMonday}
            dailyNoteDate={dailyNoteDate}
            linkedTask={popoverLinkedTask}
            onSelectDate={(date) => void handlePopoverSelectDate(date)}
            onMoreOptions={handlePopoverMoreOptions}
            onEditTask={
              popoverLinkedTask
                ? () => setTaskModal({ mode: 'edit', task: popoverLinkedTask })
                : undefined
            }
            onGoToTask={
              popoverLinkedTask
                ? () => {
                    onBlurRef.current?.();
                    openTaskDate(popoverLinkedTask);
                  }
                : undefined
            }
            onUnlink={popoverLinkedTask ? () => void handlePopoverUnlink() : undefined}
            onClose={() => setTaskPopover(null)}
          />
        )}

        {taskModal && (
          <TaskEditModal
            kind={
              taskModal.mode === 'edit' && isCalendarEvent(taskModal.task) ? 'event' : 'todo'
            }
            mode={taskModal.mode}
            task={taskModal.mode === 'edit' ? taskModal.task : undefined}
            initialTitle={taskModal.mode === 'create' ? taskModal.initialTitle : undefined}
            initialDate={
              taskModal.mode === 'edit' ? taskModal.task.date : (dailyNoteDate ?? todayKey)
            }
            occurrenceDate={taskModal.mode === 'edit' ? taskModal.task.date : undefined}
            todayKey={todayKey}
            onSkipOccurrence={skipTaskOccurrence}
            onClose={() => setTaskModal(null)}
            onCreate={async (input: CreateTaskInput) => {
              const created = await addTask({
                ...input,
                completed: taskModal.mode === 'create' ? taskModal.checked : false,
                sourceNoteId: noteId,
              });
              if (created && taskModal.mode === 'create') {
                setTaskItemTaskId(taskModal.pos, created.id);
              }
              return created;
            }}
            onUpdate={updateTask}
            onDelete={deleteTask}
          />
        )}

        {/* Floating Bubble Toolbar & Link Popover */}
        {editor && bubbleState && bubbleToolbarStyle && (
          <div
            data-bubble-bar
            style={bubbleToolbarStyle}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).tagName !== 'INPUT') {
                e.preventDefault();
              }
            }}
            className={`z-50 rounded-xl border border-hairline bg-surface shadow-xl px-1.5 py-1 items-center gap-0.5 ${
              bubbleState.isLinkOpen ? 'flex' : 'hidden md:flex'
            }`}
          >
            {bubbleState.isLinkOpen ? (
              <form onSubmit={handleApplyLink} className="flex items-center gap-1 px-1">
                <input
                  ref={linkInputRef}
                  type="text"
                  value={bubbleState.linkUrl}
                  onChange={(e) =>
                    setBubbleState((prev) =>
                      prev ? { ...prev, linkUrl: e.target.value } : null,
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setBubbleState(null);
                      editor.commands.focus();
                    }
                  }}
                  placeholder="https://..."
                  aria-label="Link URL"
                  className="w-44 bg-canvas border border-hairline rounded-lg px-2 py-1 text-base md:text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  aria-label="Apply link"
                  title="Apply link"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-solid text-accent-on-solid hover:bg-accent-solid-hover cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
                {editor.isActive('link') && (
                  <button
                    type="button"
                    onClick={handleRemoveLink}
                    aria-label="Remove link"
                    title="Remove link"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface-subtle cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBubbleState(null);
                    editor.commands.focus();
                  }}
                  aria-label="Cancel"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </form>
            ) : (
              <>
                <ToolbarButton
                  active={editor.isActive('bold')}
                  label="Bold"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                >
                  <Bold className="h-3.5 w-3.5" strokeWidth={2} />
                </ToolbarButton>
                <ToolbarButton
                  active={editor.isActive('italic')}
                  label="Italic"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                >
                  <Italic className="h-3.5 w-3.5" strokeWidth={2} />
                </ToolbarButton>
                <ToolbarButton
                  active={editor.isActive('strike')}
                  label="Strikethrough"
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                >
                  <Strikethrough className="h-3.5 w-3.5" strokeWidth={2} />
                </ToolbarButton>
                <ToolbarButton
                  active={editor.isActive('code')}
                  label="Inline code"
                  onClick={() => editor.chain().focus().toggleCode().run()}
                >
                  <Code className="h-3.5 w-3.5" strokeWidth={2} />
                </ToolbarButton>
                <span className="mx-0.5 h-4 w-px bg-hairline" aria-hidden="true" />
                <ToolbarButton
                  active={editor.isActive('link')}
                  label="Link"
                  onClick={openLinkPopover}
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={2} />
                </ToolbarButton>
              </>
            )}
          </div>
        )}

        {/* @-Mention Popup */}
        {mentionState && (
          <EditorPopupMenu
            title="Link note"
            items={mentionPopupItems}
            selectedIndex={mentionState.selectedIndex}
            rect={mentionState.rect}
            onHover={(idx) =>
              setMentionState((prev) => (prev ? { ...prev, selectedIndex: idx } : prev))
            }
            onSelect={(idx) => {
              const chosen = mentionState.items[idx];
              if (chosen) mentionState.command(chosen);
            }}
          />
        )}

        {/* / Slash Command Popup */}
        {slashState && (
          <EditorPopupMenu
            title="Insert block"
            items={slashPopupItems}
            selectedIndex={slashState.selectedIndex}
            rect={slashState.rect}
            onHover={(idx) =>
              setSlashState((prev) => (prev ? { ...prev, selectedIndex: idx } : prev))
            }
            onSelect={(idx) => {
              const chosen = slashState.items[idx];
              if (chosen) slashState.command(chosen);
            }}
          />
        )}
      </div>
    );
  },
);

interface ToolbarButtonProps {
  active: boolean;
  label: string;
  tooltip?: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ToolbarButton({
  active,
  label,
  tooltip,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={tooltip ?? label}
      className={`inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
        disabled
          ? 'opacity-35 cursor-not-allowed text-ink-muted'
          : active
            ? 'bg-accent-soft text-accent cursor-pointer'
            : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle cursor-pointer'
      }`}
    >
      {children}
    </button>
  );
}
