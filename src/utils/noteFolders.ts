import type { KeepNote } from '../types/planner';

export interface FolderTreeNode {
  path: string;
  name: string;
  children: FolderTreeNode[];
  notes: KeepNote[];
  totalNoteCount: number;
}

/**
 * Normalizes a folder path into a canonical forward-slash form (e.g. "Projects/Website").
 * Returns undefined if empty or invalid.
 */
export function normalizeFolderPath(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const segments = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..');

  if (segments.length === 0) return undefined;
  return segments.join('/');
}

/**
 * Returns all ancestor paths including the path itself.
 * Example: "Projects/Web/Design" -> ["Projects", "Projects/Web", "Projects/Web/Design"]
 */
export function getAncestorFolders(path: string): string[] {
  const normalized = normalizeFolderPath(path);
  if (!normalized) return [];
  const parts = normalized.split('/');
  const ancestors: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    ancestors.push(parts.slice(0, i + 1).join('/'));
  }
  return ancestors;
}

export function getParentFolder(path: string): string | undefined {
  const normalized = normalizeFolderPath(path);
  if (!normalized) return undefined;
  const lastSlash = normalized.lastIndexOf('/');
  if (lastSlash === -1) return undefined;
  return normalized.slice(0, lastSlash);
}

export function getFolderName(path: string): string {
  const normalized = normalizeFolderPath(path);
  if (!normalized) return '';
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
}

export function isFolderOrDescendant(
  candidate: string | undefined,
  targetFolder: string,
): boolean {
  const normCandidate = normalizeFolderPath(candidate);
  const normTarget = normalizeFolderPath(targetFolder);
  if (!normCandidate || !normTarget) return false;
  return normCandidate === normTarget || normCandidate.startsWith(`${normTarget}/`);
}

export function renameFolderPath(
  path: string,
  oldFolder: string,
  newFolder: string,
): string {
  const normPath = normalizeFolderPath(path);
  const normOld = normalizeFolderPath(oldFolder);
  const normNew = normalizeFolderPath(newFolder);
  if (!normPath || !normOld || !normNew) return path;

  if (normPath === normOld) {
    return normNew;
  }
  if (normPath.startsWith(`${normOld}/`)) {
    return `${normNew}${normPath.slice(normOld.length)}`;
  }
  return normPath;
}

/**
 * Normalizes and deduplicates an array of folder paths, including all intermediate ancestors.
 */
export function normalizeFolderList(folders: readonly string[]): string[] {
  const set = new Set<string>();
  for (const raw of folders) {
    for (const ancestor of getAncestorFolders(raw)) {
      set.add(ancestor);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/**
 * Collects all unique folder paths from explicit folders + notes, including ancestors.
 */
export function collectAllFolders(
  explicitFolders: readonly string[],
  notes: readonly KeepNote[],
): string[] {
  const set = new Set<string>();
  for (const raw of explicitFolders) {
    for (const ancestor of getAncestorFolders(raw)) {
      set.add(ancestor);
    }
  }
  for (const note of notes) {
    if (note.folder) {
      for (const ancestor of getAncestorFolders(note.folder)) {
        set.add(ancestor);
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/**
 * Builds a recursive folder tree from folder paths and notes.
 * Notes should already be filtered and sorted in display order.
 */
export function buildFolderTree(
  folderPaths: readonly string[],
  notes: readonly KeepNote[],
  options?: { includeEmptyFolders?: boolean },
): { folders: FolderTreeNode[]; rootNotes: KeepNote[] } {
  const includeEmptyFolders = options?.includeEmptyFolders ?? true;
  const allPaths = includeEmptyFolders
    ? collectAllFolders(folderPaths, notes)
    : collectAllFolders([], notes);

  const nodeMap = new Map<string, FolderTreeNode>();
  const topLevel: FolderTreeNode[] = [];
  const rootNotes: KeepNote[] = [];

  for (const path of allPaths) {
    const node: FolderTreeNode = {
      path,
      name: getFolderName(path),
      children: [],
      notes: [],
      totalNoteCount: 0,
    };
    nodeMap.set(path, node);
  }

  for (const node of nodeMap.values()) {
    const parentPath = getParentFolder(node.path);
    if (parentPath && nodeMap.has(parentPath)) {
      nodeMap.get(parentPath)!.children.push(node);
    } else {
      topLevel.push(node);
    }
  }

  for (const note of notes) {
    const folderPath = normalizeFolderPath(note.folder);
    if (folderPath && nodeMap.has(folderPath)) {
      nodeMap.get(folderPath)!.notes.push(note);
    } else {
      rootNotes.push(note);
    }
  }

  const finalizeNode = (node: FolderTreeNode): number => {
    node.children.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
    let total = node.notes.length;
    for (const child of node.children) {
      total += finalizeNode(child);
    }
    node.totalNoteCount = total;
    return total;
  };

  topLevel.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
  for (const root of topLevel) {
    finalizeNode(root);
  }

  return { folders: topLevel, rootNotes };
}
