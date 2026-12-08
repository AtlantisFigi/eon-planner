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

    // Paragraph (consecutive non-blank, non-block-starter lines joined by <br>)
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStarter(lines[i])) {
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

function serializeBlockElement(el: HTMLElement): string | null {
  const tag = el.tagName.toLowerCase();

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

  return stripTaskLinkMarkers(markdown)
    .replace(/\r\n/g, '\n')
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
