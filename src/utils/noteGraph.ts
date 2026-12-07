import type { KeepNote } from '../types/planner';
import { getNoteDisplayTitle } from './date';
import { formatNotePreview } from './noteMarkdown';
import { extractMentionedNotes } from './noteMentions';

export interface NoteGraphNode {
  id: string;
  title: string;
  folder?: string;
  pinned: boolean;
  isDaily: boolean;
  preview: string;
  degree: number;
  outgoingCount: number;
  incomingCount: number;
  radius: number;
  note: KeepNote;
}

export interface NoteGraphEdge {
  id: string;
  source: string;
  target: string;
  bidirectional: boolean;
}

export interface NoteGraphData {
  nodes: NoteGraphNode[];
  edges: NoteGraphEdge[];
  adjacency: Map<string, Set<string>>;
  orphanCount: number;
}

function isDailyNote(note: KeepNote): boolean {
  return Boolean(note.dailyDate || note.id.startsWith('daily-'));
}

export function buildNoteGraph(
  visibleNotes: readonly KeepNote[],
  allNotes: readonly KeepNote[],
  options?: { showOrphans?: boolean },
): NoteGraphData {
  const showOrphans = options?.showOrphans ?? true;
  const visibleIdSet = new Set(visibleNotes.map((n) => n.id));
  const allNotesArray = allNotes as KeepNote[];

  const outgoingCount = new Map<string, number>();
  const incomingCount = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();
  const edgeMap = new Map<string, NoteGraphEdge>();
  const directedPairs = new Set<string>();

  for (const note of visibleNotes) {
    outgoingCount.set(note.id, 0);
    incomingCount.set(note.id, 0);
    adjacency.set(note.id, new Set());
  }

  for (const sourceNote of visibleNotes) {
    const mentioned = extractMentionedNotes(sourceNote.content, allNotesArray, sourceNote.id);
    for (const targetNote of mentioned) {
      if (!visibleIdSet.has(targetNote.id)) continue;

      const dirKey = `${sourceNote.id}=>${targetNote.id}`;
      if (directedPairs.has(dirKey)) continue;
      directedPairs.add(dirKey);

      outgoingCount.set(sourceNote.id, (outgoingCount.get(sourceNote.id) ?? 0) + 1);
      incomingCount.set(targetNote.id, (incomingCount.get(targetNote.id) ?? 0) + 1);
      adjacency.get(sourceNote.id)!.add(targetNote.id);
      adjacency.get(targetNote.id)!.add(sourceNote.id);

      const [a, b] =
        sourceNote.id < targetNote.id
          ? [sourceNote.id, targetNote.id]
          : [targetNote.id, sourceNote.id];
      const pairKey = `${a}--${b}`;
      const existing = edgeMap.get(pairKey);
      if (existing) {
        existing.bidirectional = true;
      } else {
        edgeMap.set(pairKey, {
          id: pairKey,
          source: sourceNote.id,
          target: targetNote.id,
          bidirectional: false,
        });
      }
    }
  }

  let orphanCount = 0;
  const allNodes: NoteGraphNode[] = visibleNotes.map((note) => {
    const neighbors = adjacency.get(note.id);
    const degree = neighbors ? neighbors.size : 0;
    if (degree === 0) orphanCount += 1;

    return {
      id: note.id,
      title: getNoteDisplayTitle(note),
      folder: note.folder,
      pinned: note.pinned,
      isDaily: isDailyNote(note),
      preview: formatNotePreview(note.content, 'inline'),
      degree,
      outgoingCount: outgoingCount.get(note.id) ?? 0,
      incomingCount: incomingCount.get(note.id) ?? 0,
      radius: Math.min(13, 5.5 + Math.sqrt(degree) * 2.2),
      note,
    };
  });

  const nodes = showOrphans ? allNodes : allNodes.filter((node) => node.degree > 0);
  const includedIds = new Set(nodes.map((node) => node.id));
  const edges = Array.from(edgeMap.values()).filter(
    (edge) => includedIds.has(edge.source) && includedIds.has(edge.target),
  );

  return {
    nodes,
    edges,
    adjacency,
    orphanCount,
  };
}

export function getSearchHighlightIds(
  graph: NoteGraphData,
  rawQuery: string,
): { matchedIds: Set<string>; highlightIds: Set<string> } {
  const q = rawQuery.trim().toLowerCase();
  const matchedIds = new Set<string>();
  const highlightIds = new Set<string>();

  if (!q) {
    return { matchedIds, highlightIds };
  }

  for (const node of graph.nodes) {
    const titleMatch = node.title.toLowerCase().includes(q);
    const folderMatch = node.folder ? node.folder.toLowerCase().includes(q) : false;
    const contentMatch = node.preview.toLowerCase().includes(q);
    if (titleMatch || folderMatch || contentMatch) {
      matchedIds.add(node.id);
      highlightIds.add(node.id);
      const neighbors = graph.adjacency.get(node.id);
      if (neighbors) {
        for (const neighborId of neighbors) {
          highlightIds.add(neighborId);
        }
      }
    }
  }

  return { matchedIds, highlightIds };
}
