import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { TableAlignment } from '../../utils/noteMarkdown';

export interface TableLocation {
  tablePos: number;
  tableNode: ProseMirrorNode;
  rowIndex: number;
  colIndex: number;
  rowCount: number;
  colCount: number;
  cellPos: number;
  cellNode: ProseMirrorNode;
  isHeaderRow: boolean;
}

export function getTableLocationAtPos(editor: Editor, docPos: number): TableLocation | null {
  const { doc } = editor.state;
  const clamped = Math.max(0, Math.min(docPos, doc.content.size));
  const $pos = doc.resolve(clamped);

  let tableDepth = -1;
  let rowDepth = -1;
  let cellDepth = -1;

  for (let depth = $pos.depth; depth >= 1; depth -= 1) {
    const name = $pos.node(depth).type.name;
    if (cellDepth === -1 && (name === 'tableCell' || name === 'tableHeader')) {
      cellDepth = depth;
    } else if (rowDepth === -1 && name === 'tableRow') {
      rowDepth = depth;
    } else if (tableDepth === -1 && name === 'table') {
      tableDepth = depth;
      break;
    }
  }

  if (tableDepth === -1 || rowDepth === -1 || cellDepth === -1) return null;

  const tableNode = $pos.node(tableDepth);
  const rowNode = $pos.node(rowDepth);
  const cellNode = $pos.node(cellDepth);
  const rowIndex = $pos.index(tableDepth);
  const colIndex = $pos.index(rowDepth);

  return {
    tablePos: $pos.before(tableDepth),
    tableNode,
    rowIndex,
    colIndex,
    rowCount: tableNode.childCount,
    colCount: rowNode.childCount,
    cellPos: $pos.before(cellDepth),
    cellNode,
    isHeaderRow: rowIndex === 0 && cellNode.type.name === 'tableHeader',
  };
}

export function getTableLocationFromCellDom(
  editor: Editor,
  cellEl: HTMLTableCellElement,
): TableLocation | null {
  try {
    const pos = editor.view.posAtDOM(cellEl, 0);
    return getTableLocationAtPos(editor, pos);
  } catch {
    return null;
  }
}

export function getCellPosInTable(
  tableNode: ProseMirrorNode,
  tablePos: number,
  targetRow: number,
  targetCol: number,
): number | null {
  if (targetRow < 0 || targetRow >= tableNode.childCount) return null;
  const tableContentStart = tablePos + 1;
  let rowOffset = 0;

  for (let r = 0; r < tableNode.childCount; r += 1) {
    const rowNode = tableNode.child(r);
    if (r === targetRow) {
      if (targetCol < 0 || targetCol >= rowNode.childCount) return null;
      let cellOffset = 0;
      for (let c = 0; c < rowNode.childCount; c += 1) {
        if (c === targetCol) {
          return tableContentStart + rowOffset + 1 + cellOffset;
        }
        cellOffset += rowNode.child(c).nodeSize;
      }
      return null;
    }
    rowOffset += rowNode.nodeSize;
  }
  return null;
}

export function focusTableCell(editor: Editor, cellPos: number, atEnd = false): boolean {
  const { state, view } = editor;
  const node = state.doc.nodeAt(cellPos);
  if (!node) return false;
  const innerStart = cellPos + 1;
  const innerEnd = cellPos + node.nodeSize - 1;
  const targetPos = atEnd ? Math.max(innerStart, innerEnd - 1) : Math.min(innerEnd, innerStart + 1);
  try {
    const selection = TextSelection.near(state.doc.resolve(targetPos));
    view.dispatch(state.tr.setSelection(selection));
    view.focus();
    return true;
  } catch {
    return false;
  }
}

export function getColumnAlign(loc: TableLocation): TableAlignment {
  const raw = loc.cellNode.attrs?.align as TableAlignment | undefined;
  return raw ?? null;
}

export function setTableColumnAlign(
  editor: Editor,
  loc: TableLocation,
  align: TableAlignment,
): void {
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(loc.tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return;

  const tr = state.tr;
  const tableContentStart = loc.tablePos + 1;
  let rowOffset = 0;

  for (let r = 0; r < tableNode.childCount; r += 1) {
    const rowNode = tableNode.child(r);
    let cellOffset = 0;
    for (let c = 0; c < rowNode.childCount; c += 1) {
      const cellNode = rowNode.child(c);
      if (c === loc.colIndex) {
        const cellPos = tableContentStart + rowOffset + 1 + cellOffset;
        tr.setNodeMarkup(cellPos, undefined, {
          ...cellNode.attrs,
          align,
        });
        break;
      }
      cellOffset += cellNode.nodeSize;
    }
    rowOffset += rowNode.nodeSize;
  }

  view.dispatch(tr);
  view.focus();
}

export function reorderTableRow(
  editor: Editor,
  tablePos: number,
  fromRow: number,
  toRow: number,
  focusCol = 0,
): boolean {
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;

  // Keep header row (row 0) pinned at the top for valid GFM tables
  if (fromRow <= 0 || fromRow >= tableNode.childCount) return false;
  const clampedTo = Math.max(1, Math.min(toRow, tableNode.childCount - 1));
  if (clampedTo === fromRow) return false;

  const rows: ProseMirrorNode[] = [];
  for (let r = 0; r < tableNode.childCount; r += 1) {
    rows.push(tableNode.child(r));
  }

  const [moved] = rows.splice(fromRow, 1);
  rows.splice(clampedTo, 0, moved);

  const nextTable = tableNode.type.create(tableNode.attrs, rows);
  const tr = state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);

  const nextCellPos = getCellPosInTable(nextTable, tablePos, clampedTo, focusCol);
  if (nextCellPos !== null) {
    focusTableCell(editor, nextCellPos, false);
  }
  return true;
}

export function moveTableRow(
  editor: Editor,
  loc: TableLocation,
  direction: 'up' | 'down',
): boolean {
  const targetRow = direction === 'up' ? loc.rowIndex - 1 : loc.rowIndex + 1;
  return reorderTableRow(editor, loc.tablePos, loc.rowIndex, targetRow, loc.colIndex);
}

export function reorderTableColumn(
  editor: Editor,
  tablePos: number,
  fromCol: number,
  toCol: number,
  focusRow = 0,
): boolean {
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table' || tableNode.childCount === 0) return false;

  const colCount = tableNode.child(0).childCount;
  if (fromCol < 0 || fromCol >= colCount) return false;
  const clampedTo = Math.max(0, Math.min(toCol, colCount - 1));
  if (clampedTo === fromCol) return false;

  const nextRows: ProseMirrorNode[] = [];
  for (let r = 0; r < tableNode.childCount; r += 1) {
    const rowNode = tableNode.child(r);
    const cells: ProseMirrorNode[] = [];
    for (let c = 0; c < rowNode.childCount; c += 1) {
      cells.push(rowNode.child(c));
    }
    if (fromCol < cells.length && clampedTo < cells.length) {
      const [moved] = cells.splice(fromCol, 1);
      cells.splice(clampedTo, 0, moved);
    }
    nextRows.push(rowNode.type.create(rowNode.attrs, cells));
  }

  const nextTable = tableNode.type.create(tableNode.attrs, nextRows);
  const tr = state.tr.replaceWith(tablePos, tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);

  const clampedRow = Math.max(0, Math.min(focusRow, nextTable.childCount - 1));
  const nextCellPos = getCellPosInTable(nextTable, tablePos, clampedRow, clampedTo);
  if (nextCellPos !== null) {
    focusTableCell(editor, nextCellPos, false);
  }
  return true;
}

export function moveTableColumn(
  editor: Editor,
  loc: TableLocation,
  direction: 'left' | 'right',
): boolean {
  const targetCol = direction === 'left' ? loc.colIndex - 1 : loc.colIndex + 1;
  return reorderTableColumn(editor, loc.tablePos, loc.colIndex, targetCol, loc.rowIndex);
}

export function duplicateTableRow(editor: Editor, loc: TableLocation): boolean {
  if (loc.isHeaderRow) return false;
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(loc.tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;
  if (loc.rowIndex < 0 || loc.rowIndex >= tableNode.childCount) return false;

  const rows: ProseMirrorNode[] = [];
  for (let r = 0; r < tableNode.childCount; r += 1) {
    rows.push(tableNode.child(r));
  }

  const clonedRow = rows[loc.rowIndex].copy(rows[loc.rowIndex].content);
  rows.splice(loc.rowIndex + 1, 0, clonedRow);

  const nextTable = tableNode.type.create(tableNode.attrs, rows);
  const tr = state.tr.replaceWith(loc.tablePos, loc.tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);

  const nextCellPos = getCellPosInTable(nextTable, loc.tablePos, loc.rowIndex + 1, loc.colIndex);
  if (nextCellPos !== null) {
    focusTableCell(editor, nextCellPos, false);
  }
  return true;
}

export function clearTableRow(editor: Editor, loc: TableLocation): boolean {
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(loc.tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;
  if (loc.rowIndex < 0 || loc.rowIndex >= tableNode.childCount) return false;

  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;

  const rows: ProseMirrorNode[] = [];
  for (let r = 0; r < tableNode.childCount; r += 1) {
    const rowNode = tableNode.child(r);
    if (r !== loc.rowIndex) {
      rows.push(rowNode);
      continue;
    }
    const clearedCells: ProseMirrorNode[] = [];
    for (let c = 0; c < rowNode.childCount; c += 1) {
      const cellNode = rowNode.child(c);
      clearedCells.push(cellNode.type.create(cellNode.attrs, paragraphType.create()));
    }
    rows.push(rowNode.type.create(rowNode.attrs, clearedCells));
  }

  const nextTable = tableNode.type.create(tableNode.attrs, rows);
  const tr = state.tr.replaceWith(loc.tablePos, loc.tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);

  const nextCellPos = getCellPosInTable(nextTable, loc.tablePos, loc.rowIndex, loc.colIndex);
  if (nextCellPos !== null) {
    focusTableCell(editor, nextCellPos, false);
  }
  return true;
}

export function clearTableColumn(editor: Editor, loc: TableLocation): boolean {
  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(loc.tablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;

  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;

  const rows: ProseMirrorNode[] = [];
  for (let r = 0; r < tableNode.childCount; r += 1) {
    const rowNode = tableNode.child(r);
    const cells: ProseMirrorNode[] = [];
    for (let c = 0; c < rowNode.childCount; c += 1) {
      const cellNode = rowNode.child(c);
      if (c === loc.colIndex) {
        cells.push(cellNode.type.create(cellNode.attrs, paragraphType.create()));
      } else {
        cells.push(cellNode);
      }
    }
    rows.push(rowNode.type.create(rowNode.attrs, cells));
  }

  const nextTable = tableNode.type.create(tableNode.attrs, rows);
  const tr = state.tr.replaceWith(loc.tablePos, loc.tablePos + tableNode.nodeSize, nextTable);
  view.dispatch(tr);

  const nextCellPos = getCellPosInTable(nextTable, loc.tablePos, loc.rowIndex, loc.colIndex);
  if (nextCellPos !== null) {
    focusTableCell(editor, nextCellPos, false);
  }
  return true;
}

export function isTableRowEmpty(tableNode: ProseMirrorNode, rowIndex: number): boolean {
  if (rowIndex < 0 || rowIndex >= tableNode.childCount) return false;
  const rowNode = tableNode.child(rowIndex);
  for (let c = 0; c < rowNode.childCount; c += 1) {
    if (rowNode.child(c).textContent.trim().length > 0) {
      return false;
    }
  }
  return true;
}

export function exitTableBelow(editor: Editor, tablePos?: number): boolean {
  const resolvedTablePos =
    tablePos ?? getTableLocationAtPos(editor, editor.state.selection.from)?.tablePos;
  if (resolvedTablePos === undefined) return false;

  const { state, view } = editor;
  const tableNode = state.doc.nodeAt(resolvedTablePos);
  if (!tableNode || tableNode.type.name !== 'table') return false;

  const afterTablePos = resolvedTablePos + tableNode.nodeSize;
  const nextNode = afterTablePos < state.doc.content.size ? state.doc.nodeAt(afterTablePos) : null;

  if (nextNode && nextNode.type.name === 'paragraph') {
    const selection = TextSelection.near(state.doc.resolve(afterTablePos + 1));
    view.dispatch(state.tr.setSelection(selection).scrollIntoView());
    view.focus();
    return true;
  }

  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;

  const tr = state.tr.insert(afterTablePos, paragraphType.create());
  const selection = TextSelection.near(tr.doc.resolve(afterTablePos + 1));
  view.dispatch(tr.setSelection(selection).scrollIntoView());
  view.focus();
  return true;
}

export function appendTableRow(editor: Editor, tablePos: number): boolean {
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table' || tableNode.childCount === 0) return false;
  const lastRowIdx = tableNode.childCount - 1;
  const lastRowFirstCell = getCellPosInTable(tableNode, tablePos, lastRowIdx, 0);
  if (lastRowFirstCell === null) return false;

  focusTableCell(editor, lastRowFirstCell, false);
  const added = editor.chain().focus().addRowAfter().run();
  if (added) {
    const updatedTable = editor.state.doc.nodeAt(tablePos);
    if (updatedTable && updatedTable.type.name === 'table') {
      const newRowCell = getCellPosInTable(updatedTable, tablePos, lastRowIdx + 1, 0);
      if (newRowCell !== null) {
        focusTableCell(editor, newRowCell, false);
      }
    }
  }
  return added;
}

export function appendTableColumn(editor: Editor, tablePos: number): boolean {
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== 'table' || tableNode.childCount === 0) return false;
  const firstRow = tableNode.child(0);
  const lastColIdx = firstRow.childCount - 1;
  const lastColCell = getCellPosInTable(tableNode, tablePos, 0, lastColIdx);
  if (lastColCell === null) return false;

  focusTableCell(editor, lastColCell, false);
  const added = editor.chain().focus().addColumnAfter().run();
  if (added) {
    const updatedTable = editor.state.doc.nodeAt(tablePos);
    if (updatedTable && updatedTable.type.name === 'table') {
      const newColCell = getCellPosInTable(updatedTable, tablePos, 0, lastColIdx + 1);
      if (newColCell !== null) {
        focusTableCell(editor, newColCell, false);
      }
    }
  }
  return added;
}

export function handleTableEnterKey(editor: Editor): boolean {
  const loc = getTableLocationAtPos(editor, editor.state.selection.from);
  if (!loc) return false;

  if (loc.rowIndex < loc.rowCount - 1) {
    const nextCellPos = getCellPosInTable(
      loc.tableNode,
      loc.tablePos,
      loc.rowIndex + 1,
      loc.colIndex,
    );
    if (nextCellPos !== null) {
      return focusTableCell(editor, nextCellPos, true);
    }
    return false;
  }

  // On an empty trailing body row: remove the empty row and exit cleanly below the table
  if (!loc.isHeaderRow && loc.rowCount > 1 && isTableRowEmpty(loc.tableNode, loc.rowIndex)) {
    const { state, view } = editor;
    const rows: ProseMirrorNode[] = [];
    for (let r = 0; r < loc.tableNode.childCount - 1; r += 1) {
      rows.push(loc.tableNode.child(r));
    }
    const trimmedTable = loc.tableNode.type.create(loc.tableNode.attrs, rows);
    const tr = state.tr.replaceWith(
      loc.tablePos,
      loc.tablePos + loc.tableNode.nodeSize,
      trimmedTable,
    );
    view.dispatch(tr);
    return exitTableBelow(editor, loc.tablePos);
  }

  // On the last row: append a new row and focus the same column
  const added = editor.chain().focus().addRowAfter().run();
  if (added) {
    const updatedTable = editor.state.doc.nodeAt(loc.tablePos);
    if (updatedTable && updatedTable.type.name === 'table') {
      const nextCellPos = getCellPosInTable(
        updatedTable,
        loc.tablePos,
        loc.rowIndex + 1,
        loc.colIndex,
      );
      if (nextCellPos !== null) {
        focusTableCell(editor, nextCellPos, false);
      }
    }
  }
  return added;
}

export function handleTableTabKey(editor: Editor, shiftKey: boolean): boolean {
  if (shiftKey) return false;
  const loc = getTableLocationAtPos(editor, editor.state.selection.from);
  if (!loc) return false;

  // In the very last cell of the table: append a new row and focus column 0
  if (loc.rowIndex === loc.rowCount - 1 && loc.colIndex === loc.colCount - 1) {
    const added = editor.chain().focus().addRowAfter().run();
    if (added) {
      const updatedTable = editor.state.doc.nodeAt(loc.tablePos);
      if (updatedTable && updatedTable.type.name === 'table') {
        const nextCellPos = getCellPosInTable(updatedTable, loc.tablePos, loc.rowIndex + 1, 0);
        if (nextCellPos !== null) {
          focusTableCell(editor, nextCellPos, false);
        }
      }
    }
    return added;
  }

  return false;
}
