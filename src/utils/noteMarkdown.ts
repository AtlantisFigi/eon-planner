import type { KeepNote } from '../types/planner';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

function isSafeHref(url: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(url.trim());
}

function isWordBoundaryAfter(char: string | undefined): boolean {
  if (!char) return true;
  return /[\s.,;:!?)]/.test(char);
}

function formatEscapedInline(escaped: string): string {
  return escaped
    .replace(/\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^\n~](?:[^\n]*?[^\n~])?)~~/g, '<s>$1</s>')
    .replace(/(^|[^\w*])\*([^\s*\n](?:[^\n]*?[^\s*\n])?)\*(?=[^\w*]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^\s_\n](?:[^\n]*?[^\s_\n])?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
}

function injectMentionsAsTokens(
  text: string,
  allNotes: KeepNote[],
  excludeNoteId: string | undefined,
  stash: (html: string) => string,
): string {
  if (!text.includes('@')) return text;

  const candidates = allNotes
    .filter((note) => note.id !== excludeNoteId && note.title.trim().length > 0)
    .sort((a, b) => b.title.trim().length - a.title.trim().length);

  if (candidates.length === 0) return text;

  let current = text;
  for (const note of candidates) {
    const trimmedTitle = note.title.trim();
    const token = `@${trimmedTitle.toLowerCase()}`;
    let out = '';
    let cursor = 0;

    while (cursor < current.length) {
      const lower = current.toLowerCase();
      const idx = lower.indexOf(token, cursor);
      if (idx === -1) {
        out += current.slice(cursor);
        break;
      }

      const charBefore = idx > 0 ? current[idx - 1] : undefined;
      const charAfter = current[idx + token.length];
      const validBefore = charBefore === undefined || /[\s(]/.test(charBefore);
      const validAfter = isWordBoundaryAfter(charAfter);

      if (validBefore && validAfter) {
        out += current.slice(cursor, idx);
        out += stash(
          `<span data-type="mention" data-id="${escapeAttr(note.id)}" data-label="${escapeAttr(trimmedTitle)}">@${escapeHtml(trimmedTitle)}</span>`,
        );
        cursor = idx + token.length;
      } else {
        out += current.slice(cursor, idx + 1);
        cursor = idx + 1;
      }
    }

    current = out;
  }

  return current;
}

function renderInlineMarkdown(
  rawText: string,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    const index = tokens.length;
    tokens.push(html);
    return `\u0000T${index}\u0000`;
  };

  // 1. Protect inline code spans
  let working = rawText.replace(/`([^`\n]+)`/g, (_, code: string) =>
    stash(`<code>${escapeHtml(code)}</code>`),
  );

  // 2. Protect explicit Markdown links [label](url)
  working = working.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, url: string) => {
      if (!isSafeHref(url)) return full;
      const formattedLabel = formatEscapedInline(escapeHtml(label));
      return stash(
        `<a href="${escapeAttr(url)}" rel="noopener noreferrer" target="_blank">${formattedLabel}</a>`,
      );
    },
  );

  // 3. Protect bare http(s) URLs
  working = working.replace(/https?:\/\/[^\s<>"')]+/g, (rawUrl: string) => {
    let url = rawUrl;
    let trailing = '';
    while (/[.,;:!?]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    if (!url) return rawUrl;
    return (
      stash(
        `<a href="${escapeAttr(url)}" rel="noopener noreferrer" target="_blank">${escapeHtml(url)}</a>`,
      ) + trailing
    );
  });

  // 4. Protect valid @NoteTitle mentions before escaping/formatting
  working = injectMentionsAsTokens(working, allNotes, excludeNoteId, stash);

  // 5. Escape remaining plain text and apply bold / strike / italic
  working = formatEscapedInline(escapeHtml(working));

  // 6. Restore stashed HTML tokens
  // eslint-disable-next-line no-control-regex
  return working.replace(/\u0000T(\d+)\u0000/g, (_, idxStr: string) => tokens[Number(idxStr)] ?? '');
}

type ListKind = 'task' | 'bullet' | 'ordered';

const TASK_LINK_TRAILING_RE = /\s*<!--\s*task:([a-zA-Z0-9_-]+)\s*-->\s*$/;
const TASK_LINK_GLOBAL_RE = /\s*<!--\s*task:[a-zA-Z0-9_-]+\s*-->/g;

export interface LinkedMarkdownTaskItem {
  taskId: string;
  checked: boolean;
  text: string;
}

export function stripTaskLinkMarkers(markdown: string): string {
  if (!markdown) return '';
  return markdown.replace(TASK_LINK_GLOBAL_RE, '');
}

export function cleanChecklistLineText(rawText: string): string {
  return rawText
    .replace(TASK_LINK_GLOBAL_RE, '')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/~~([^\n~]+)~~/g, '$1')
    .replace(/(^|[^\w*])\*([^\s*\n][^\n]*?)\*(?=[^\w*]|$)/g, '$1$2')
    .replace(/(^|[^\w])_([^\s_\n][^\n]*?)_(?=[^\w]|$)/g, '$1$2')
    .trim();
}

export function extractLinkedTaskItemsFromMarkdown(markdown: string): LinkedMarkdownTaskItem[] {
  if (!markdown || !markdown.includes('<!-- task:')) return [];
  const items: LinkedMarkdownTaskItem[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const taskMatch = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s*(.*)$/);
    if (!taskMatch) continue;
    const linkMatch = taskMatch[3].match(TASK_LINK_TRAILING_RE);
    if (!linkMatch) continue;
    const rawText = taskMatch[3].replace(TASK_LINK_TRAILING_RE, '');
    items.push({
      taskId: linkMatch[1],
      checked: taskMatch[2].toLowerCase() === 'x',
      text: cleanChecklistLineText(rawText),
    });
  }
  return items;
}

export function syncTaskIntoMarkdown(
  markdown: string,
  taskId: string,
  patch: { checked?: boolean; title?: string },
): string {
  if (!markdown || !markdown.includes(taskId)) return markdown;
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let changed = false;

  const nextLines = lines.map((line) => {
    const taskMatch = line.match(/^(\s*[-*+]\s+\[)( |x|X)(\]\s*)(.*)$/);
    if (!taskMatch) return line;
    const linkMatch = taskMatch[4].match(TASK_LINK_TRAILING_RE);
    if (!linkMatch || linkMatch[1] !== taskId) return line;

    const nextCheck =
      patch.checked !== undefined ? (patch.checked ? 'x' : ' ') : taskMatch[2];
    const currentBody = taskMatch[4].replace(TASK_LINK_TRAILING_RE, '').trimEnd();
    const nextBody =
      patch.title !== undefined && patch.title.trim() !== ''
        ? patch.title.trim()
        : currentBody;
    const nextLine = `${taskMatch[1]}${nextCheck}${taskMatch[3]}${nextBody} <!-- task:${taskId} -->`;
    if (nextLine !== line) {
      changed = true;
    }
    return nextLine;
  });

  return changed ? nextLines.join('\n') : markdown;
}

export function unlinkTaskFromMarkdown(markdown: string, taskId: string): string {
  if (!markdown || !markdown.includes(taskId)) return markdown;
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let changed = false;

  const nextLines = lines.map((line) => {
    const taskMatch = line.match(/^(\s*[-*+]\s+\[(?: |x|X)\]\s*)(.*)$/);
    if (!taskMatch) return line;
    const linkMatch = taskMatch[2].match(TASK_LINK_TRAILING_RE);
    if (!linkMatch || linkMatch[1] !== taskId) return line;
    changed = true;
    const body = taskMatch[2].replace(TASK_LINK_TRAILING_RE, '').trimEnd();
    return `${taskMatch[1]}${body}`;
  });

  return changed ? nextLines.join('\n') : markdown;
}

interface ParsedListLine {
  kind: ListKind;
  indent: number;
  checked?: boolean;
  taskId?: string;
  text: string;
}

function parseListLine(line: string): ParsedListLine | null {
  const taskMatch = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s*(.*)$/);
  if (taskMatch) {
    const rawBody = taskMatch[3];
    const linkMatch = rawBody.match(TASK_LINK_TRAILING_RE);
    return {
      kind: 'task',
      indent: taskMatch[1].replace(/\t/g, '  ').length,
      checked: taskMatch[2].toLowerCase() === 'x',
      taskId: linkMatch?.[1],
      text: linkMatch ? rawBody.replace(TASK_LINK_TRAILING_RE, '').trimEnd() : rawBody,
    };
  }

  const bulletMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
  if (bulletMatch) {
    return {
      kind: 'bullet',
      indent: bulletMatch[1].replace(/\t/g, '  ').length,
      text: bulletMatch[2],
    };
  }

  const orderedMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);
  if (orderedMatch) {
    return {
      kind: 'ordered',
      indent: orderedMatch[1].replace(/\t/g, '  ').length,
      text: orderedMatch[2],
    };
  }

  return null;
}

export type TableAlignment = 'left' | 'center' | 'right' | null;

function hasUnescapedPipe(line: string): boolean {
  let inCode = false;
  let tickCount = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '\\' && !inCode) {
      i += 1;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (i + run < line.length && line[i + run] === '`') run += 1;
      if (!inCode) {
        inCode = true;
        tickCount = run;
      } else if (run === tickCount) {
        inCode = false;
        tickCount = 0;
      }
      i += run - 1;
      continue;
    }
    if (ch === '|' && !inCode) {
      return true;
    }
  }
  return false;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    // Only strip trailing pipe if not escaped by an odd number of backslashes
    let backslashes = 0;
    for (let k = trimmed.length - 2; k >= 0 && trimmed[k] === '\\'; k -= 1) {
      backslashes += 1;
    }
    if (backslashes % 2 === 0) {
      trimmed = trimmed.slice(0, -1);
    }
  }

  const cells: string[] = [];
  let current = '';
  let inCode = false;
  let tickCount = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (i + run < trimmed.length && trimmed[i + run] === '`') run += 1;
      if (!inCode) {
        inCode = true;
        tickCount = run;
      } else if (run === tickCount) {
        inCode = false;
        tickCount = 0;
      }
      current += trimmed.slice(i, i + run);
      i += run - 1;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableSeparatorRow(line: string): TableAlignment[] | null {
  if (!line.includes('-') || !line.includes('|')) return null;
  const trimmed = line.trim();
  if (!/^\|?[\s:|-]+\|?$/.test(trimmed)) return null;

  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;

  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) {
      return null;
    }
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) {
      alignments.push('center');
    } else if (endsColon) {
      alignments.push('right');
    } else if (startsColon) {
      alignments.push('left');
    } else {
      alignments.push(null);
    }
  }

  return alignments;
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const headerLine = lines[index];
  const sepLine = lines[index + 1];
  if (!headerLine || !sepLine) return false;
  if (!hasUnescapedPipe(headerLine)) return false;
  const alignments = parseTableSeparatorRow(sepLine);
  if (!alignments) return false;
  const headerCells = splitTableRow(headerLine);
  return headerCells.length > 0 && headerCells.length === alignments.length;
}

function splitCellByBr(rawCell: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inCode = false;
  let tickCount = 0;

  for (let i = 0; i < rawCell.length; i += 1) {
    const ch = rawCell[i];
    if (ch === '`') {
      let run = 1;
      while (i + run < rawCell.length && rawCell[i + run] === '`') run += 1;
      if (!inCode) {
        inCode = true;
        tickCount = run;
      } else if (run === tickCount) {
        inCode = false;
        tickCount = 0;
      }
      current += rawCell.slice(i, i + run);
      i += run - 1;
      continue;
    }
    if (!inCode && ch === '<') {
      const brMatch = rawCell.slice(i).match(/^<br\s*\/?>/i);
      if (brMatch) {
        parts.push(current.trim());
        current = '';
        i += brMatch[0].length - 1;
        continue;
      }
    }
    current += ch;
  }
  parts.push(current.trim());
  return parts;
}

function renderTableCellHtml(
  rawCell: string,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): string {
  const segments = splitCellByBr(rawCell);
  const rendered = segments
    .map((seg) => renderInlineMarkdown(seg, allNotes, excludeNoteId))
    .join('<br>');
  return `<p>${rendered}</p>`;
}

function parseTableBlock(
  lines: string[],
  startIndex: number,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): { html: string; nextIndex: number } {
  const headerCells = splitTableRow(lines[startIndex]);
  const alignments = parseTableSeparatorRow(lines[startIndex + 1])!;
  const colCount = alignments.length;

  const alignAttr = (align: TableAlignment): string =>
    align ? ` data-align="${align}" style="text-align: ${align}"` : '';

  const headerHtml = headerCells
    .slice(0, colCount)
    .map(
      (cell, idx) =>
        `<th${alignAttr(alignments[idx])}>${renderTableCellHtml(cell, allNotes, excludeNoteId)}</th>`,
    )
    .join('');

  const bodyRowsHtml: string[] = [];
  let i = startIndex + 2;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') break;
    if (isBlockStarter(line)) break;
    if (!hasUnescapedPipe(line)) break;

    const rawCells = splitTableRow(line);
    const cellsHtml: string[] = [];
    for (let col = 0; col < colCount; col += 1) {
      const cellText = rawCells[col] ?? '';
      cellsHtml.push(
        `<td${alignAttr(alignments[col])}>${renderTableCellHtml(cellText, allNotes, excludeNoteId)}</td>`,
      );
    }
    bodyRowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
    i += 1;
  }

  const html = `<table><tbody><tr>${headerHtml}</tr>${bodyRowsHtml.join('')}</tbody></table>`;
  return { html, nextIndex: i };
}

function isBlockStarter(line: string): boolean {
  if (/^\s*```/.test(line)) return true;
  if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
  if (/^\s*#{1,6}\s+/.test(line)) return true;
  if (/^\s*>/.test(line)) return true;
  if (parseListLine(line) !== null) return true;
  return false;
}

function parseListBlock(
  lines: string[],
  startIndex: number,
  baseIndent: number,
  baseKind: ListKind,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): { html: string; nextIndex: number } {
  const itemsHtml: string[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const parsed = parseListLine(lines[i]);
    if (!parsed) break;
    if (parsed.indent < baseIndent) break;

    if (parsed.indent > baseIndent) {
      if (itemsHtml.length === 0) {
        // Indent at start of list: treat as base level
      } else {
        const nested = parseListBlock(
          lines,
          i,
          parsed.indent,
          parsed.kind,
          allNotes,
          excludeNoteId,
        );
        const lastIdx = itemsHtml.length - 1;
        itemsHtml[lastIdx] = itemsHtml[lastIdx].replace(/<\/li>$/, `${nested.html}</li>`);
        i = nested.nextIndex;
        continue;
      }
    }

    if (parsed.kind !== baseKind && parsed.indent === baseIndent) {
      break;
    }

    const contentHtml = `<p>${renderInlineMarkdown(parsed.text, allNotes, excludeNoteId)}</p>`;
    if (baseKind === 'task') {
      const taskIdAttr = parsed.taskId ? ` data-task-id="${escapeAttr(parsed.taskId)}"` : '';
      itemsHtml.push(
        `<li data-type="taskItem" data-checked="${parsed.checked ? 'true' : 'false'}"${taskIdAttr}>${contentHtml}</li>`,
      );
    } else {
      itemsHtml.push(`<li>${contentHtml}</li>`);
    }
    i += 1;
  }

  const html =
    baseKind === 'task'
      ? `<ul data-type="taskList">${itemsHtml.join('')}</ul>`
      : baseKind === 'ordered'
        ? `<ol>${itemsHtml.join('')}</ol>`
        : `<ul>${itemsHtml.join('')}</ul>`;

  return { html, nextIndex: i };
}

export function markdownToEditorHtml(
  markdown: string,
  allNotes: KeepNote[],
  excludeNoteId?: string,
): string {
  if (!markdown || markdown.trim() === '') return '';

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Fenced code block
    if (/^\s*```/.test(line)) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && /^\s*```\s*$/.test(lines[i])) {
        i += 1;
      }
      blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push('<hr>');
      i += 1;
      continue;
    }

    // Headings H1-H6 (clamped to H1-H3)
    const headingMatch = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length);
      blocks.push(
        `<h${level}>${renderInlineMarkdown(headingMatch[2], allNotes, excludeNoteId)}</h${level}>`,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const quoteParagraphs: string[][] = [[]];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        const inner = lines[i].replace(/^\s*>\s?/, '');
        if (inner.trim() === '') {
          if (quoteParagraphs[quoteParagraphs.length - 1].length > 0) {
            quoteParagraphs.push([]);
          }
        } else {
          quoteParagraphs[quoteParagraphs.length - 1].push(inner);
        }
        i += 1;
      }
      const innerHtml = quoteParagraphs
        .filter((pLines) => pLines.length > 0)
        .map(
          (pLines) =>
            `<p>${pLines
              .map((l) => renderInlineMarkdown(l, allNotes, excludeNoteId))
              .join('<br>')}</p>`,
        )
        .join('');
      blocks.push(`<blockquote>${innerHtml || '<p></p>'}</blockquote>`);
      continue;
    }

    // Lists (task, bullet, ordered)
    const listLine = parseListLine(line);
    if (listLine) {
      const parsedList = parseListBlock(
        lines,
        i,
        listLine.indent,
        listLine.kind,
        allNotes,
        excludeNoteId,
      );
      blocks.push(parsedList.html);
      i = parsedList.nextIndex;
      continue;
    }

    // GFM Table
    if (isTableStart(lines, i)) {
      const parsedTable = parseTableBlock(lines, i, allNotes, excludeNoteId);
      blocks.push(parsedTable.html);
      i = parsedTable.nextIndex;
      continue;
    }

    // Paragraph (consecutive non-blank, non-block-starter lines joined by <br>)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isBlockStarter(lines[i]) &&
      !isTableStart(lines, i)
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      `<p>${paraLines
        .map((l) => renderInlineMarkdown(l, allNotes, excludeNoteId))
        .join('<br>')}</p>`,
    );
  }

  return blocks.join('');
}

function serializeInlineNodes(nodes: NodeListOf<ChildNode> | ChildNode[]): string {
  let out = '';

  const list = Array.from(nodes);
  for (let idx = 0; idx < list.length; idx += 1) {
    const node = list[idx];
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? '';
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') {
      if (el.classList.contains('ProseMirror-trailingBreak')) continue;
      out += '\n';
      continue;
    }

    if (tag === 'span' && el.getAttribute('data-type') === 'mention') {
      const label =
        el.getAttribute('data-label') ||
        (el.textContent ?? '').replace(/^@/, '').trim();
      if (label) {
        out += `@${label}`;
      }
      continue;
    }

    if (tag === 'strong' || tag === 'b') {
      const inner = serializeInlineNodes(el.childNodes);
      out += inner ? `**${inner}**` : '';
      continue;
    }

    if (tag === 'em' || tag === 'i') {
      const inner = serializeInlineNodes(el.childNodes);
      out += inner ? `*${inner}*` : '';
      continue;
    }

    if (tag === 's' || tag === 'del' || tag === 'strike') {
      const inner = serializeInlineNodes(el.childNodes);
      out += inner ? `~~${inner}~~` : '';
      continue;
    }

    if (tag === 'code') {
      const inner = el.textContent ?? '';
      out += inner ? `\`${inner}\`` : '';
      continue;
    }

    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      const inner = serializeInlineNodes(el.childNodes);
      if (!href) {
        out += inner;
      } else if (inner === href) {
        out += href;
      } else {
        out += `[${inner || href}](${href})`;
      }
      continue;
    }

    out += serializeInlineNodes(el.childNodes);
  }

  return out;
}

function serializeListElement(listEl: HTMLElement, depth: number): string {
  const isTaskList = listEl.getAttribute('data-type') === 'taskList';
  const isOrdered = listEl.tagName.toLowerCase() === 'ol';
  const indent = '  '.repeat(depth);
  const lines: string[] = [];

  const listItems = Array.from(listEl.children).filter(
    (child): child is HTMLElement => child.tagName.toLowerCase() === 'li',
  );

  listItems.forEach((li, index) => {
    const prefix = isTaskList
      ? `- [${li.getAttribute('data-checked') === 'true' ? 'x' : ' '}] `
      : isOrdered
        ? `${index + 1}. `
        : '- ';

    const contentParts: string[] = [];
    const nestedLists: string[] = [];

    const collectFromContainer = (container: HTMLElement) => {
      for (const child of Array.from(container.children) as HTMLElement[]) {
        const tag = child.tagName.toLowerCase();
        if (tag === 'label' || tag === 'input') continue;
        if (tag === 'ul' || tag === 'ol') {
          const nested = serializeListElement(child, depth + 1);
          if (nested) nestedLists.push(nested);
        } else if (tag === 'div') {
          collectFromContainer(child);
        } else {
          contentParts.push(serializeInlineNodes(child.childNodes));
        }
      }
    };

    if (li.children.length > 0) {
      collectFromContainer(li);
    } else {
      contentParts.push(serializeInlineNodes(li.childNodes));
    }

    const taskId = isTaskList ? li.getAttribute('data-task-id')?.trim() || '' : '';
    const firstLine = contentParts.join('\n').trimEnd();
    const marker = taskId ? ` <!-- task:${taskId} -->` : '';
    lines.push(`${indent}${prefix}${firstLine}${marker}`);
    for (const nested of nestedLists) {
      lines.push(nested);
    }
  });

  return lines.join('\n');
}

function normalizeTableAlignment(raw: string | null | undefined): TableAlignment {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'left' || lower === 'center' || lower === 'right') {
    return lower;
  }
  return null;
}

function getCellAlignment(cellEl: HTMLElement): TableAlignment {
  return (
    normalizeTableAlignment(cellEl.getAttribute('data-align')) ??
    normalizeTableAlignment(cellEl.getAttribute('align')) ??
    normalizeTableAlignment(cellEl.style?.textAlign)
  );
}

function escapeTableCellMarkdown(text: string): string {
  // Normalize newlines to <br> for GFM cell compatibility and escape literal pipes
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((part) => part.trim())
    .join('<br>')
    .replace(/(^|[^\\])\|/g, '$1\\|')
    .trim();
}

function serializeTableCell(cellEl: HTMLElement): string {
  const parts: string[] = [];
  const children = Array.from(cellEl.children) as HTMLElement[];

  if (children.length === 0) {
    parts.push(serializeInlineNodes(cellEl.childNodes));
  } else {
    for (const child of children) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'p' || tag === 'div' || tag === 'h1' || tag === 'h2' || tag === 'h3') {
        parts.push(serializeInlineNodes(child.childNodes));
      } else if (tag === 'ul' || tag === 'ol') {
        parts.push(serializeListElement(child, 0));
      } else {
        parts.push(serializeInlineNodes(child.childNodes));
      }
    }
  }

  return escapeTableCellMarkdown(parts.join('\n'));
}

function serializeTableElement(tableEl: HTMLElement): string {
  const rowEls = Array.from(tableEl.querySelectorAll('tr'));
  if (rowEls.length === 0) return '';

  const matrix: string[][] = [];
  const alignments: TableAlignment[] = [];
  let colCount = 0;

  for (const rowEl of rowEls) {
    const cellEls = Array.from(rowEl.children).filter(
      (child): child is HTMLElement => {
        const t = child.tagName.toLowerCase();
        return t === 'th' || t === 'td';
      },
    );
    if (cellEls.length === 0) continue;

    colCount = Math.max(colCount, cellEls.length);
    const rowCells: string[] = [];
    cellEls.forEach((cellEl, colIdx) => {
      rowCells.push(serializeTableCell(cellEl));
      if (!alignments[colIdx]) {
        const align = getCellAlignment(cellEl);
        if (align) alignments[colIdx] = align;
      }
    });
    matrix.push(rowCells);
  }

  if (matrix.length === 0 || colCount === 0) return '';

  const padRow = (cells: string[]): string[] => {
    const padded = [...cells];
    while (padded.length < colCount) padded.push('');
    return padded.slice(0, colCount);
  };

  const formatRow = (cells: string[]): string => `| ${padRow(cells).join(' | ')} |`;

  const sepCells: string[] = [];
  for (let c = 0; c < colCount; c += 1) {
    const align = alignments[c] ?? null;
    if (align === 'center') sepCells.push(':---:');
    else if (align === 'right') sepCells.push('---:');
    else if (align === 'left') sepCells.push(':---');
    else sepCells.push('---');
  }

  const mdLines: string[] = [
    formatRow(matrix[0]),
    `| ${sepCells.join(' | ')} |`,
  ];

  for (let r = 1; r < matrix.length; r += 1) {
    mdLines.push(formatRow(matrix[r]));
  }

  return mdLines.join('\n');
}

function serializeBlockElement(el: HTMLElement): string | null {
  const tag = el.tagName.toLowerCase();

  if (tag === 'table') {
    return serializeTableElement(el);
  }

  if (tag === 'div') {
    const nestedTable = el.querySelector(':scope > table') as HTMLElement | null;
    if (nestedTable) {
      return serializeTableElement(nestedTable);
    }
    const innerBlocks = serializeContainerBlocks(el);
    return innerBlocks.length > 0 ? innerBlocks.join('\n\n') : null;
  }

  if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
    const level = Number(tag[1]);
    const text = serializeInlineNodes(el.childNodes).trim();
    return text ? `${'#'.repeat(level)} ${text}` : '';
  }

  if (tag === 'p') {
    return serializeInlineNodes(el.childNodes);
  }

  if (tag === 'hr') {
    return '---';
  }

  if (tag === 'pre') {
    const code = el.textContent ?? '';
    return `\`\`\`\n${code.replace(/\n+$/, '')}\n\`\`\``;
  }

  if (tag === 'blockquote') {
    const innerBlocks = serializeContainerBlocks(el);
    const raw = innerBlocks.join('\n\n');
    return raw
      .split('\n')
      .map((line) => (line === '' ? '>' : `> ${line}`))
      .join('\n');
  }

  if (tag === 'ul' || tag === 'ol') {
    return serializeListElement(el, 0);
  }

  return serializeInlineNodes(el.childNodes);
}

function serializeContainerBlocks(container: HTMLElement): string[] {
  const blocks: string[] = [];
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent ?? '').trim();
      if (txt) blocks.push(txt);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const serialized = serializeBlockElement(child as HTMLElement);
    if (serialized !== null) {
      blocks.push(serialized);
    }
  }
  return blocks;
}

export function editorHtmlToMarkdown(html: string): string {
  if (!html || html.trim() === '') return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks = serializeContainerBlocks(doc.body);
  const result = blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  return result === '' ? '' : result;
}

export function looksLikeMarkdown(text: string): boolean {
  if (!text || !text.trim()) return false;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (isTableStart(lines, i)) return true;
  }
  return (
    /^\s*#{1,6}\s+\S/m.test(text) ||
    /^\s*```/m.test(text) ||
    /^\s*[-*+]\s+\[(?: |x|X)\]\s/m.test(text) ||
    /^\s*(?:[-*+]|\d+\.)\s+\S/m.test(text) ||
    /^\s*>\s+\S/m.test(text) ||
    /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/m.test(text) ||
    /\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)/.test(text) ||
    /\*\*[^\n*]+\*\*|~~[^\n~]+~~|`[^`\n]+`/.test(text) ||
    /(?:^|[^\w*])\*[^\s*\n][^\n]*?[^\s*\n]\*(?=[^\w*]|$)/.test(text)
  );
}

export function stripMarkdown(markdown: string): string {
  if (!markdown) return '';

  const normalized = stripTaskLinkMarkers(markdown).replace(/\r\n/g, '\n');
  const cleanedTableLines = normalized
    .split('\n')
    .filter((line) => parseTableSeparatorRow(line) === null)
    .map((line) => {
      if (hasUnescapedPipe(line) && /^\s*\|.*\|\s*$/.test(line)) {
        return splitTableRow(line)
          .map((cell) => cell.replace(/<br\s*\/?>/gi, ' ').trim())
          .filter(Boolean)
          .join(' · ');
      }
      return line;
    })
    .join('\n');

  return cleanedTableLines
    .replace(/^\s*```[^\n]*$/gm, '')
    .replace(/^\s*[-*+]\s+\[(x|X)\]\s*/gm, '☑ ')
    .replace(/^\s*[-*+]\s+\[ \]\s*/gm, '☐ ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/~~([^\n~]+)~~/g, '$1')
    .replace(/(^|[^\w*])\*([^\s*\n][^\n]*?)\*(?=[^\w*]|$)/g, '$1$2')
    .replace(/(^|[^\w])_([^\s_\n][^\n]*?)_(?=[^\w]|$)/g, '$1$2')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
}

export function formatNotePreview(
  markdown: string,
  mode: 'multiline' | 'inline' = 'multiline',
): string {
  const plain = stripMarkdown(markdown);
  if (!plain) return '';
  if (mode === 'inline') {
    return plain
      .split('\n')
      .map((line) => line.replace(/[.…]+$/, '').trim())
      .filter(Boolean)
      .join(' · ');
  }
  const lines = plain.split('\n');
  if (lines.length <= 2) {
    return lines.join('\n');
  }
  const firstTwo = [lines[0], lines[1].replace(/[.…]+$/, '')];
  return `${firstTwo.join('\n')}…`;
}
