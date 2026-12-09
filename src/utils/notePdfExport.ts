import type { KeepNote } from '../types/planner';
import { markdownToEditorHtml } from './noteMarkdown';

export interface NotePdfExportOptions {
  /** Filename / document title shown in the browser print dialog. */
  title: string;
  /** Visible heading rendered at the top of the PDF. Defaults to `title`. */
  heading?: string;
  content: string;
  allNotes: KeepNote[];
  excludeNoteId?: string;
}

const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&display=swap';

const FONT_READY_TIMEOUT_MS = 1200;

let activeCleanup: (() => void) | null = null;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRINT_STYLES = `
  @page {
    size: auto;
    margin: 18mm 20mm;

    @top-left {
      content: "";
    }

    @top-center {
      content: "";
    }

    @top-right {
      content: "";
    }

    @bottom-left {
      content: "";
    }

    @bottom-center {
      content: "";
    }

    @bottom-right {
      content: counter(page) " / " counter(pages);
      font-family: "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 8.5pt;
      color: #71717A;
      vertical-align: middle;
    }
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  html {
    color-scheme: light;
    background: #FFFFFF;
  }

  body {
    margin: 0;
    padding: 0;
    background: #FFFFFF;
    color: #27272A;
    font-family: "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 10.5pt;
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
    word-break: break-word;
  }

  .note-document {
    max-width: 100%;
  }

  .note-title {
    font-family: "Newsreader", ui-serif, Georgia, Cambria, "Times New Roman", serif;
    font-size: 24pt;
    font-weight: 500;
    line-height: 1.18;
    letter-spacing: -0.02em;
    color: #18181B;
    padding-bottom: 9pt;
    margin: 0 0 18pt 0;
    border-bottom: 1.5px solid #B55E3F;
    break-after: avoid;
    page-break-after: avoid;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body > *:first-child {
    margin-top: 0;
  }

  .note-body p {
    margin: 0.45em 0;
    orphans: 3;
    widows: 3;
  }

  .note-body strong {
    color: #18181B;
    font-weight: 600;
  }

  .note-body h1,
  .note-body h2,
  .note-body h3 {
    font-family: "Newsreader", ui-serif, Georgia, Cambria, "Times New Roman", serif;
    font-weight: 500;
    color: #18181B;
    break-after: avoid;
    page-break-after: avoid;
  }

  .note-body h1 {
    font-size: 16pt;
    line-height: 1.28;
    letter-spacing: -0.015em;
    margin: 1.5em 0 0.5em;
  }

  .note-body h2 {
    font-size: 13.5pt;
    line-height: 1.32;
    letter-spacing: -0.01em;
    color: #9F4F33;
    margin: 1.3em 0 0.4em;
  }

  .note-body h3 {
    font-size: 11.5pt;
    line-height: 1.38;
    margin: 1.05em 0 0.3em;
  }

  .note-body hr {
    border: none;
    border-top: 1px solid #E4E4E7;
    margin: 16pt 0;
  }

  .note-body blockquote {
    border-left: 2.5px solid #B55E3F;
    background-color: #FBF7F4;
    padding: 7pt 12pt;
    border-radius: 0 6px 6px 0;
    margin: 0.85em 0;
    color: #52525B;
    font-style: italic;
    break-inside: avoid;
    page-break-inside: avoid;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.85em;
    background-color: #F7F5F2;
    border: 1px solid #E6E0D8;
    color: #18181B;
    border-radius: 4px;
    padding: 0.08em 0.32em;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 8.75pt;
    line-height: 1.55;
    background-color: #F7F5F2;
    border: 1px solid #E6E0D8;
    color: #18181B;
    border-radius: 8px;
    padding: 9pt 11pt;
    margin: 0.85em 0;
    white-space: pre-wrap;
    word-break: break-word;
    break-inside: avoid;
    page-break-inside: avoid;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body pre code {
    background: transparent;
    border: none;
    padding: 0;
    font-size: inherit;
  }

  .note-body ul:not([data-type="taskList"]) {
    list-style-type: disc;
    padding-left: 1.35em;
    margin: 0.5em 0;
  }

  .note-body ol {
    list-style-type: decimal;
    padding-left: 1.35em;
    margin: 0.5em 0;
  }

  .note-body ul:not([data-type="taskList"]) li,
  .note-body ol li {
    margin: 0.2em 0;
  }

  .note-body ul:not([data-type="taskList"]) li::marker,
  .note-body ol li::marker {
    color: #B55E3F;
    font-weight: 500;
  }

  .note-body ul li p,
  .note-body ol li p {
    margin: 0.12em 0;
  }

  .note-body ul[data-type="taskList"] {
    list-style: none;
    padding-left: 0;
    margin: 0.5em 0;
  }

  .note-body ul[data-type="taskList"] ul[data-type="taskList"] {
    padding-left: 0.2em;
    margin: 0.2em 0 0;
  }

  .note-body li[data-type="taskItem"] {
    position: relative;
    padding-left: 1.55em;
    margin: 0.28em 0;
  }

  .note-body li[data-type="taskItem"]::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0.28em;
    width: 0.92em;
    height: 0.92em;
    border-radius: 3px;
    border: 1.5px solid #A1A1AA;
    background-color: #FFFFFF;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body li[data-type="taskItem"][data-checked="true"]::before {
    border-color: #B55E3F;
    background-color: #B55E3F;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M2.5 6.2L5 8.7L9.5 3.5' stroke='%23FFFFFF' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: center;
    background-size: 78% 78%;
  }

  .note-body li[data-type="taskItem"] > p:first-child {
    margin-top: 0;
  }

  .note-body li[data-type="taskItem"][data-checked="true"] > p {
    text-decoration: line-through;
    color: #71717A;
  }

  .note-body a {
    color: #B55E3F;
    text-decoration: underline;
    text-decoration-color: rgba(181, 94, 63, 0.45);
    text-underline-offset: 2px;
  }

  .note-body span[data-type="mention"] {
    display: inline-block;
    background-color: #F6E6DF;
    border: 1px solid #EBD0C5;
    color: #9F4F33;
    border-radius: 4px;
    padding: 0.02em 0.38em;
    font-size: 0.875em;
    font-weight: 500;
    line-height: 1.4;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .note-body table {
    width: 100%;
    border-collapse: collapse;
    margin: 10pt 0;
    font-size: 9.5pt;
    line-height: 1.5;
    border: 1px solid #E4E4E7;
  }

  .note-body thead {
    display: table-header-group;
  }

  .note-body tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .note-body th,
  .note-body td {
    padding: 5pt 7pt;
    border-bottom: 1px solid #E4E4E7;
    border-right: 1px solid #E4E4E7;
    vertical-align: top;
    text-align: left;
    word-break: break-word;
  }

  .note-body th:last-child,
  .note-body td:last-child {
    border-right: none;
  }

  .note-body tr:last-child > th,
  .note-body tr:last-child > td {
    border-bottom: none;
  }

  .note-body th {
    background-color: #FBF7F4;
    border-bottom: 1.5px solid #B55E3F;
    font-weight: 600;
    color: #18181B;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
`;

/** Build a self-contained, light-mode print HTML document for a single note. */
export function buildNotePrintHtml({
  title,
  heading,
  content,
  allNotes,
  excludeNoteId,
}: NotePdfExportOptions): string {
  const documentTitle = title.trim() || 'Untitled note';
  const visibleHeading = (heading ?? title).trim();
  const bodyHtml = markdownToEditorHtml(content, allNotes, excludeNoteId);

  const headingMarkup = visibleHeading
    ? `<h1 class="note-title">${escapeHtml(visibleHeading)}</h1>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(documentTitle)}</title>
    <link rel="stylesheet" href="${GOOGLE_FONTS_URL}" />
    <style>${PRINT_STYLES}</style>
  </head>
  <body>
    <article class="note-document">
      ${headingMarkup}
      <div class="note-body">${bodyHtml}</div>
    </article>
  </body>
</html>`;
}

async function waitForPrintReadiness(iframeWin: Window, iframeDoc: Document): Promise<void> {
  const fontSet = iframeDoc.fonts;
  if (fontSet && typeof fontSet.ready?.then === 'function') {
    await Promise.race([
      fontSet.ready.catch(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, FONT_READY_TIMEOUT_MS)),
    ]);
  }

  await new Promise<void>((resolve) => {
    const raf = iframeWin.requestAnimationFrame ?? window.requestAnimationFrame;
    raf(() => resolve());
  });
}

/**
 * Render a note into a hidden iframe with print-friendly light styling
 * and open the browser's Print / Save as PDF dialog.
 */
export async function exportNoteAsPdf(options: NotePdfExportOptions): Promise<void> {
  if (activeCleanup) {
    activeCleanup();
  }

  const html = buildNotePrintHtml(options);
  const documentTitle = options.title.trim() || 'Untitled note';
  const previousParentTitle = document.title;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const iframeWin = iframe.contentWindow;
  const iframeDoc = iframe.contentDocument;

  if (!iframeWin || !iframeDoc) {
    iframe.remove();
    return;
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframeWin.removeEventListener('afterprint', cleanup);
    window.removeEventListener('afterprint', cleanup);
    if (document.title === documentTitle) {
      document.title = previousParentTitle;
    }
    iframe.remove();
    if (activeCleanup === cleanup) {
      activeCleanup = null;
    }
  };
  activeCleanup = cleanup;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  await waitForPrintReadiness(iframeWin, iframeDoc);

  if (cleaned) return;

  iframeWin.addEventListener('afterprint', cleanup);
  window.addEventListener('afterprint', cleanup);

  // Chromium uses the top-level document.title as the default PDF filename.
  document.title = documentTitle;
  try {
    iframeWin.focus();
    iframeWin.print();
  } catch {
    cleanup();
  }
}
