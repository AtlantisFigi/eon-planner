import { useEffect, useRef, useState } from 'react';
import { Check, Folder, FolderInput, FolderPlus } from 'lucide-react';
import { getFolderName, normalizeFolderPath } from '../../utils/noteFolders';

interface FolderPickerPopoverProps {
  currentFolder?: string;
  folders: string[];
  onSelect: (folder: string | undefined) => void;
  onCreateFolder?: (folderPath: string) => Promise<string | null>;
  variant?: 'pill' | 'icon';
  ariaLabel?: string;
}

export function FolderPickerPopover({
  currentFolder,
  folders,
  onSelect,
  onCreateFolder,
  variant = 'icon',
  ariaLabel = 'Move to folder',
}: FolderPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = 224;
      const wouldClipLeft = rect.right - popoverWidth < 12;
      setAlignLeft(wouldClipLeft);
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setIsCreating(false);
        setNewFolderInput('');
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setIsCreating(false);
        setNewFolderInput('');
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (isCreating) {
      inputRef.current?.focus();
    }
  }, [isCreating]);

  const handleChoose = (folder: string | undefined) => {
    onSelect(folder);
    setOpen(false);
    setIsCreating(false);
    setNewFolderInput('');
  };

  const handleCreateSubmit = async () => {
    const normalized = normalizeFolderPath(newFolderInput);
    if (!normalized) return;
    if (onCreateFolder) {
      const created = await onCreateFolder(normalized);
      if (created) {
        handleChoose(created);
      }
    } else {
      handleChoose(normalized);
    }
  };

  const normalizedCurrent = normalizeFolderPath(currentFolder);

  return (
    <div ref={containerRef} className="relative inline-flex">
      {variant === 'pill' ? (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={ariaLabel}
          title={normalizedCurrent ? `Folder: ${normalizedCurrent}` : 'Move to folder'}
          className={`inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer max-w-[125px] sm:max-w-[180px] ${
            normalizedCurrent
              ? 'bg-surface-subtle text-ink border-hairline hover:border-ink-muted/40'
              : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
          }`}
        >
          <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.85} />
          <span className="truncate">{normalizedCurrent ?? 'No folder'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={ariaLabel}
          title={normalizedCurrent ? `Move (in ${normalizedCurrent})` : 'Move to folder'}
          className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
        >
          <FolderInput className="h-3.5 w-3.5" strokeWidth={1.85} />
        </button>
      )}

      {open && (
        <div
          role="menu"
          className={`absolute ${alignLeft ? 'left-0' : 'right-0'} top-full mt-1.5 z-40 w-56 max-w-[calc(100vw-24px)] rounded-xl border border-hairline bg-surface shadow-lg py-1.5 text-xs`}
        >
          <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
            Move to folder
          </div>

          <div className="max-h-56 overflow-y-auto py-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => handleChoose(undefined)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span className="truncate text-ink-secondary">No folder (root)</span>
              {!normalizedCurrent && (
                <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
              )}
            </button>

            {folders.map((folderPath) => {
              const depth = folderPath.split('/').length - 1;
              const isSelected = normalizedCurrent === folderPath;
              return (
                <button
                  key={folderPath}
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose(folderPath)}
                  title={folderPath}
                  style={{ paddingLeft: `${10 + depth * 12}px` }}
                  className="w-full flex items-center justify-between gap-2 pr-2.5 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />
                    <span className="truncate">{getFolderName(folderPath)}</span>
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-1 pt-1 border-t border-hairline/70 px-2">
            {isCreating ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleCreateSubmit();
                }}
                className="flex items-center gap-1 py-0.5"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={newFolderInput}
                  onChange={(event) => setNewFolderInput(event.target.value)}
                  placeholder="Folder/Subfolder..."
                  aria-label="New folder path"
                  className="flex-1 min-w-0 rounded-md border border-hairline bg-surface-subtle px-2 py-1 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded-md bg-accent-soft text-accent font-medium hover:bg-accent-soft/80 cursor-pointer"
                >
                  Add
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsCreating(true)}
                className="w-full flex items-center gap-1.5 px-1 py-1 rounded-md text-accent hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                <span>New folder...</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
