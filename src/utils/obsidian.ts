import JSZip from 'jszip';
import type { DailyNote, KeepNote, PlannerData } from '../types/planner';
import { createId, getTodayKey } from './date';
import { collectAllFolders, normalizeFolderList, normalizeFolderPath } from './noteFolders';
import { findMentionSpans } from './noteMentions';

export type ObsidianConflictMode = 'skip' | 'overwrite';

export interface ParsedObsidianNote {
  relativePath: string;
  title: string;
  folder?: string;
  content: string;
  frontmatter?: string;
  dailyDate?: string;
  createdAt: string;
  updatedAt: string;
  convertedLinks: number;
  embedsFound: number;
  existingMatchId?: string;
}

export interface ObsidianImportPreview {
  sourceLabel: string;
  entries: ParsedObsidianNote[];
  folders: string[];
  newCount: number;
  conflictCount: number;
  dailyCount: number;
  convertedLinkCount: number;
  skippedAttachmentsCount: number;
  embedCount: number;
}

export interface ObsidianImportResult {
  nextData: PlannerData;
  addedCount: number;
  overwrittenCount: number;
  skippedCount: number;
  foldersAdded: number;
}

const DATE_TITLE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MARKDOWN_EXT_RE = /\.(md|markdown)$/i;

interface RawVaultEntry {
  path: string;
  text: string;
  lastModifiedIso: string;
}

function cleanRelativePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^\.\//, '');
}

function isIgnoredVaultPath(cleanPath: string): boolean {
  if (!cleanPath) return true;
  const segments = cleanPath.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  return segments.some((seg) => seg.startsWith('.') || seg === '__MACOSX');
}

function stripSingleRootDirectory(paths: string[]): { prefix: string | null } {
  if (paths.length === 0) return { prefix: null };
  const firstSegments = paths.map((p) => {
    const parts = p.split('/').filter(Boolean);
    return parts.length >= 2 ? parts[0] : null;
  });

  if (firstSegments.some((seg) => seg === null)) {
    return { prefix: null };
  }

  const candidate = firstSegments[0];
  if (candidate && firstSegments.every((seg) => seg === candidate)) {
    return { prefix: `${candidate}/` };
  }
  return { prefix: null };
}

function parseFrontmatterDate(rawValue: string | undefined): string | undefined {
  if (!rawValue) return undefined;
  const trimmed = rawValue.trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed) return undefined;
  if (DATE_TITLE_RE.test(trimmed)) {
    return `${trimmed}T12:00:00.000Z`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function extractYamlFrontmatter(rawMarkdown: string): {
  frontmatter?: string;
  body: string;
  createdAt?: string;
  updatedAt?: string;
} {
  const withoutBom = rawMarkdown.replace(/^\uFEFF/, '');
  const match = withoutBom.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { body: withoutBom };
  }

  const yamlInner = match[1];
  const rawBlock = match[0].replace(/\r\n/g, '\n').trimEnd();
  const body = withoutBom.slice(match[0].length).replace(/^(?:\r?\n)+/, '');

  let createdAt: string | undefined;
  let updatedAt: string | undefined;

  for (const line of yamlInner.split(/\r?\n/)) {
    const kv = line.match(/^\s*([A-Za-z0-9_-]+)\s*:\s*(.+?)\s*$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const value = kv[2];
    if (!createdAt && (key === 'created' || key === 'createdat' || key === 'created_at' || key === 'date')) {
      createdAt = parseFrontmatterDate(value);
    }
    if (!updatedAt && (key === 'updated' || key === 'updatedat' || key === 'updated_at' || key === 'modified')) {
      updatedAt = parseFrontmatterDate(value);
    }
  }

  return {
    frontmatter: rawBlock,
    body,
    createdAt,
    updatedAt,
  };
}

export function convertWikilinksToMentions(markdown: string): {
  content: string;
  convertedLinks: number;
  embedsFound: number;
} {
  if (!markdown || !markdown.includes('[[')) {
    return { content: markdown, convertedLinks: 0, embedsFound: 0 };
  }

  const stashed: string[] = [];
  const stash = (raw: string): string => {
    const idx = stashed.length;
    stashed.push(raw);
    return `\u0000OB${idx}\u0000`;
  };

  // Protect fenced code blocks and inline code spans
  let working = markdown.replace(/```[\s\S]*?(?:```|$)/g, (block) => stash(block));
  working = working.replace(/`[^`\n]+`/g, (inline) => stash(inline));

  let convertedLinks = 0;
  let embedsFound = 0;

  working = working.replace(/(!?)\[\[([^\[\]\r\n]+)\]\]/g, (full, bang: string, inner: string) => {
    if (bang === '!') {
      embedsFound += 1;
      return full;
    }

    const beforeAlias = inner.split(/\\?\|/)[0] ?? '';
    const beforeHeading = beforeAlias.split('#')[0] ?? '';
    const trimmedTarget = beforeHeading.trim();
    if (!trimmedTarget) {
      // Pure internal heading link like [[#Section]] — leave readable as-is
      return full;
    }

    const segments = trimmedTarget.replace(/\\/g, '/').split('/').filter(Boolean);
    const rawBasename = segments[segments.length - 1] ?? trimmedTarget;
    const noteTitle = rawBasename.replace(MARKDOWN_EXT_RE, '').trim();
    if (!noteTitle) {
      return full;
    }

    convertedLinks += 1;
    return `@${noteTitle}`;
  });

  // eslint-disable-next-line no-control-regex
  const restored = working.replace(/\u0000OB(\d+)\u0000/g, (_, idxStr: string) => stashed[Number(idxStr)] ?? '');

  return {
    content: restored,
    convertedLinks,
    embedsFound,
  };
}

export function convertMentionsToWikilinks(
  markdown: string,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): string {
  if (!markdown || !markdown.includes('@')) return markdown;

  const spans = findMentionSpans(markdown, allNotes, excludeNoteId);
  if (spans.length === 0) return markdown;

  let out = markdown;
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    const span = spans[i];
    const targetTitle = span.note.title.trim();
    if (!targetTitle) continue;
    out = `${out.slice(0, span.start)}[[${targetTitle}]]${out.slice(span.end)}`;
  }

  return out;
}

function buildNoteLookupKey(folder: string | undefined, title: string): string {
  const normFolder = normalizeFolderPath(folder) ?? '';
  return `${normFolder.toLowerCase()}::${title.trim().toLowerCase()}`;
}

export async function parseObsidianFiles(
  fileList: FileList | File[],
  existingData: PlannerData,
): Promise<ObsidianImportPreview> {
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error('No files were selected.');
  }

  const rawEntries: RawVaultEntry[] = [];
  let skippedAttachmentsCount = 0;
  let sourceLabel = '';

  const isSingleZip = files.length === 1 && /\.zip$/i.test(files[0].name);

  if (isSingleZip) {
    sourceLabel = files[0].name;
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(files[0]);
    } catch {
      throw new Error('Could not read the selected .zip file. Make sure it is a valid ZIP archive.');
    }

    const allZipPaths: string[] = [];
    zip.forEach((relativePath, entry) => {
      const cleaned = cleanRelativePath(relativePath);
      if (isIgnoredVaultPath(cleaned)) return;
      if (!entry.dir) {
        allZipPaths.push(cleaned);
      }
    });

    const { prefix } = stripSingleRootDirectory(allZipPaths);

    const readPromises: Promise<void>[] = [];
    zip.forEach((relativePath, entry) => {
      const cleaned = cleanRelativePath(relativePath);
      if (isIgnoredVaultPath(cleaned)) return;

      const stripped =
        prefix && cleaned.startsWith(prefix) ? cleaned.slice(prefix.length) : cleaned;
      if (!stripped) return;

      if (entry.dir) {
        return;
      }

      if (!MARKDOWN_EXT_RE.test(stripped)) {
        skippedAttachmentsCount += 1;
        return;
      }

      readPromises.push(
        entry.async('string').then((text) => {
          const lastModifiedIso = entry.date
            ? entry.date.toISOString()
            : new Date().toISOString();
          rawEntries.push({
            path: stripped,
            text,
            lastModifiedIso,
          });
        }),
      );
    });

    await Promise.all(readPromises);
  } else {
    const withPaths = files
      .map((file) => {
        const rel =
          typeof file.webkitRelativePath === 'string' && file.webkitRelativePath.trim() !== ''
            ? file.webkitRelativePath
            : file.name;
        return { file, cleaned: cleanRelativePath(rel) };
      })
      .filter(({ cleaned }) => !isIgnoredVaultPath(cleaned));

    const { prefix } = stripSingleRootDirectory(withPaths.map((item) => item.cleaned));
    sourceLabel = prefix
      ? prefix.replace(/\/$/, '')
      : files.length === 1
        ? files[0].name
        : `${files.length} selected files`;

    for (const { file, cleaned } of withPaths) {
      if (/\.zip$/i.test(file.name)) {
        // Handle zip file mixed into multi-file selection
        try {
          const zip = await JSZip.loadAsync(file);
          const zipEntries: Promise<void>[] = [];
          zip.forEach((relativePath, entry) => {
            const zClean = cleanRelativePath(relativePath);
            if (isIgnoredVaultPath(zClean)) return;
            if (entry.dir) {
              return;
            }
            if (!MARKDOWN_EXT_RE.test(zClean)) {
              skippedAttachmentsCount += 1;
              return;
            }
            zipEntries.push(
              entry.async('string').then((text) => {
                rawEntries.push({
                  path: zClean,
                  text,
                  lastModifiedIso: entry.date ? entry.date.toISOString() : new Date().toISOString(),
                });
              }),
            );
          });
          await Promise.all(zipEntries);
        } catch {
          skippedAttachmentsCount += 1;
        }
        continue;
      }

      const stripped =
        prefix && cleaned.startsWith(prefix) ? cleaned.slice(prefix.length) : cleaned;
      if (!stripped) continue;

      if (!MARKDOWN_EXT_RE.test(stripped)) {
        skippedAttachmentsCount += 1;
        continue;
      }

      const text = await file.text();
      const lastModifiedIso = file.lastModified
        ? new Date(file.lastModified).toISOString()
        : new Date().toISOString();
      rawEntries.push({
        path: stripped,
        text,
        lastModifiedIso,
      });
    }
  }

  if (rawEntries.length === 0) {
    throw new Error(
      skippedAttachmentsCount > 0
        ? 'No Markdown (.md) notes were found in the selection (only attachments or system files).'
        : 'No Markdown (.md) notes were found in the selection.',
    );
  }

  // Build lookup maps for conflict detection
  const existingByKey = new Map<string, KeepNote>();
  const existingByDaily = new Map<string, KeepNote>();
  for (const note of existingData.keepNotes) {
    existingByKey.set(buildNoteLookupKey(note.folder, note.title), note);
    const daily =
      note.dailyDate ?? (note.id.startsWith('daily-') ? note.id.slice('daily-'.length) : undefined);
    if (daily && DATE_TITLE_RE.test(daily)) {
      existingByDaily.set(daily, note);
    }
  }

  const parsedEntries: ParsedObsidianNote[] = [];
  const discoveredFolders = new Set<string>();
  const seenKeysInImport = new Set<string>();
  let newCount = 0;
  let conflictCount = 0;
  let dailyCount = 0;
  let convertedLinkCount = 0;
  let embedCount = 0;

  rawEntries.sort((a, b) => a.path.localeCompare(b.path));

  for (const raw of rawEntries) {
    const segments = raw.path.split('/').filter(Boolean);
    const filename = segments[segments.length - 1] ?? raw.path;
    const rawTitle = filename.replace(MARKDOWN_EXT_RE, '').trim() || 'Untitled note';
    const folder =
      segments.length > 1 ? normalizeFolderPath(segments.slice(0, -1).join('/')) : undefined;

    if (folder) {
      discoveredFolders.add(folder);
    }

    const dailyDate = DATE_TITLE_RE.test(rawTitle) ? rawTitle : undefined;
    const { frontmatter, body, createdAt, updatedAt } = extractYamlFrontmatter(raw.text);
    const { content, convertedLinks, embedsFound } = convertWikilinksToMentions(body);

    const dedupeKey = dailyDate ? `daily::${dailyDate}` : buildNoteLookupKey(folder, rawTitle);
    if (seenKeysInImport.has(dedupeKey)) {
      continue;
    }
    seenKeysInImport.add(dedupeKey);

    const existingMatch = dailyDate
      ? existingByDaily.get(dailyDate)
      : existingByKey.get(buildNoteLookupKey(folder, rawTitle));

    if (existingMatch) {
      conflictCount += 1;
    } else {
      newCount += 1;
    }
    if (dailyDate) {
      dailyCount += 1;
    }
    convertedLinkCount += convertedLinks;
    embedCount += embedsFound;

    const finalUpdatedAt = updatedAt ?? raw.lastModifiedIso;
    const finalCreatedAt = createdAt ?? finalUpdatedAt;

    parsedEntries.push({
      relativePath: raw.path,
      title: rawTitle,
      folder,
      content: content.trimEnd(),
      frontmatter,
      dailyDate,
      createdAt: finalCreatedAt,
      updatedAt: finalUpdatedAt,
      convertedLinks,
      embedsFound,
      existingMatchId: existingMatch?.id,
    });
  }

  return {
    sourceLabel,
    entries: parsedEntries,
    folders: normalizeFolderList(Array.from(discoveredFolders)),
    newCount,
    conflictCount,
    dailyCount,
    convertedLinkCount,
    skippedAttachmentsCount,
    embedCount,
  };
}

export function applyObsidianImport(
  currentData: PlannerData,
  preview: ObsidianImportPreview,
  conflictMode: ObsidianConflictMode,
): ObsidianImportResult {
  const nextNotes = currentData.keepNotes.map((note) => ({ ...note }));
  const nextDailyNotes: Record<string, DailyNote> = { ...currentData.dailyNotes };
  const noteIndexById = new Map<string, number>();
  nextNotes.forEach((note, idx) => noteIndexById.set(note.id, idx));

  const createdNotes: KeepNote[] = [];
  let addedCount = 0;
  let overwrittenCount = 0;
  let skippedCount = 0;

  for (const entry of preview.entries) {
    if (entry.existingMatchId && noteIndexById.has(entry.existingMatchId)) {
      if (conflictMode === 'skip') {
        skippedCount += 1;
        continue;
      }

      const existingIdx = noteIndexById.get(entry.existingMatchId)!;
      const existing = nextNotes[existingIdx];
      const updatedNote: KeepNote = {
        ...existing,
        title: entry.title,
        content: entry.content,
        updatedAt: entry.updatedAt,
      };
      if (entry.folder) {
        updatedNote.folder = entry.folder;
      } else {
        delete updatedNote.folder;
      }
      if (entry.frontmatter) {
        updatedNote.frontmatter = entry.frontmatter;
      } else {
        delete updatedNote.frontmatter;
      }
      if (entry.dailyDate) {
        updatedNote.dailyDate = entry.dailyDate;
        nextDailyNotes[entry.dailyDate] = {
          date: entry.dailyDate,
          content: entry.content,
          updatedAt: entry.updatedAt,
        };
      }

      nextNotes[existingIdx] = updatedNote;
      overwrittenCount += 1;
      continue;
    }

    const newNote: KeepNote = {
      id: entry.dailyDate ? `daily-${entry.dailyDate}` : createId('note'),
      title: entry.title,
      mode: 'text',
      content: entry.content,
      color: 'default',
      pinned: false,
      ...(entry.folder ? { folder: entry.folder } : {}),
      ...(entry.frontmatter ? { frontmatter: entry.frontmatter } : {}),
      ...(entry.dailyDate ? { dailyDate: entry.dailyDate } : {}),
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };

    if (entry.dailyDate && entry.content.trim() !== '') {
      nextDailyNotes[entry.dailyDate] = {
        date: entry.dailyDate,
        content: entry.content,
        updatedAt: entry.updatedAt,
      };
    }

    createdNotes.push(newNote);
    addedCount += 1;
  }

  const existingFolderSet = new Set(currentData.noteFolders);
  const nextFolders = normalizeFolderList([...currentData.noteFolders, ...preview.folders]);
  const foldersAdded = nextFolders.filter((f) => !existingFolderSet.has(f)).length;

  const finalNotes = createdNotes.length > 0 ? [...createdNotes, ...nextNotes] : nextNotes;

  return {
    nextData: {
      ...currentData,
      keepNotes: finalNotes,
      dailyNotes: nextDailyNotes,
      noteFolders: nextFolders,
    },
    addedCount,
    overwrittenCount,
    skippedCount,
    foldersAdded,
  };
}

function sanitizeFileSegment(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '');
  return cleaned || 'Untitled note';
}

export async function exportObsidianVaultZip(
  data: PlannerData,
): Promise<{ filename: string; noteCount: number; folderCount: number }> {
  const zip = new JSZip();
  const allFolders = collectAllFolders(data.noteFolders, data.keepNotes);

  for (const folderPath of allFolders) {
    zip.folder(folderPath);
  }

  const usedPaths = new Set<string>();

  for (const note of data.keepNotes) {
    const folder = normalizeFolderPath(note.folder);
    const baseName = sanitizeFileSegment(note.title);

    let candidatePath = folder ? `${folder}/${baseName}.md` : `${baseName}.md`;
    let suffix = 2;
    while (usedPaths.has(candidatePath.toLowerCase())) {
      candidatePath = folder
        ? `${folder}/${baseName} (${suffix}).md`
        : `${baseName} (${suffix}).md`;
      suffix += 1;
    }
    usedPaths.add(candidatePath.toLowerCase());

    const obsidianBody = convertMentionsToWikilinks(note.content, data.keepNotes, note.id);
    const fileContent = note.frontmatter
      ? `${note.frontmatter.trimEnd()}\n\n${obsidianBody}`
      : obsidianBody;

    const modifiedDate = new Date(note.updatedAt);
    zip.file(candidatePath, fileContent, {
      date: Number.isNaN(modifiedDate.getTime()) ? new Date() : modifiedDate,
    });
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `eon-obsidian-vault-${getTodayKey()}.zip`;
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename,
    noteCount: data.keepNotes.length,
    folderCount: allFolders.length,
  };
}
