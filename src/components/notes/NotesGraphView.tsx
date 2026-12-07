import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import {
  ArrowUpRight,
  Calendar,
  CircleDot,
  Folder,
  List,
  Maximize2,
  Minus,
  Network,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { KeepNote, ThemeMode } from '../../types/planner';
import {
  buildNoteGraph,
  getSearchHighlightIds,
  type NoteGraphEdge,
  type NoteGraphNode,
} from '../../utils/noteGraph';

export type GraphNoteFilter = 'all' | 'notes' | 'daily';

interface NotesGraphViewProps {
  visibleNotes: KeepNote[];
  allNotes: KeepNote[];
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  noteFilter: GraphNoteFilter;
  onNoteFilterChange: (next: GraphNoteFilter) => void;
  onSwitchToList: () => void;
  onCreateNote: () => void;
  theme: ThemeMode;
  onOpenNote: (noteId: string) => void;
}

interface SimNode extends SimulationNodeDatum, NoteGraphNode {
  x: number;
  y: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  id: string;
  source: string | SimNode;
  target: string | SimNode;
  bidirectional: boolean;
}

interface CanvasPalette {
  canvas: string;
  surface: string;
  subtle: string;
  hairline: string;
  hairlineStrong: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
}

const FILTER_OPTIONS: { value: GraphNoteFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'notes', label: 'Notes' },
  { value: 'daily', label: 'Daily' },
];

function readCanvasPalette(): CanvasPalette {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    canvas: read('--bg-canvas', '#FAF8F4'),
    surface: read('--bg-surface', '#FFFFFF'),
    subtle: read('--bg-surface-subtle', '#F6F3EC'),
    hairline: read('--border-hairline', '#E8E3D9'),
    hairlineStrong: read('--border-strong', '#D8D1C4'),
    ink: read('--text-primary', '#26231F'),
    inkSecondary: read('--text-secondary', '#665F55'),
    inkMuted: read('--text-muted', '#978E82'),
    accent: read('--accent', '#C46D4E'),
    accentSoft: read('--accent-soft', '#F6E6DF'),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function truncateLabel(text: string, maxLen = 28): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function NotesGraphView({
  visibleNotes,
  allNotes,
  searchQuery,
  onSearchQueryChange,
  noteFilter,
  onNoteFilterChange,
  onSwitchToList,
  onCreateNote,
  theme,
  onOpenNote,
}: NotesGraphViewProps) {
  const [showOrphans, setShowOrphans] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ width: 960, height: 640 });
  const transformRef = useRef({ x: 480, y: 320, k: 1 });
  const hasInitializedCenterRef = useRef(false);
  const userInteractedRef = useRef(false);
  const hasAutoFittedRef = useRef(false);

  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const simNodesRef = useRef<SimNode[]>([]);
  const simLinksRef = useRef<SimLink[]>([]);
  const positionCacheRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const paletteRef = useRef<CanvasPalette>(readCanvasPalette());
  const drawFrameRef = useRef<number | null>(null);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<
    | { kind: 'none' }
    | {
        kind: 'pan';
        pointerId: number;
        startX: number;
        startY: number;
        originX: number;
        originY: number;
        moved: boolean;
      }
    | {
        kind: 'node';
        pointerId: number;
        node: SimNode;
        startX: number;
        startY: number;
        moved: boolean;
      }
    | {
        kind: 'pinch';
        initialDist: number;
        initialK: number;
        worldCenterX: number;
        worldCenterY: number;
      }
  >({ kind: 'none' });
  const lastClickRef = useRef<{ nodeId: string; time: number } | null>(null);

  const graph = useMemo(
    () => buildNoteGraph(visibleNotes, allNotes, { showOrphans }),
    [visibleNotes, allNotes, showOrphans],
  );

  const searchHighlight = useMemo(
    () => getSearchHighlightIds(graph, searchQuery),
    [graph, searchQuery],
  );

  const selectedNode = useMemo(
    () => (selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [graph.nodes, selectedNodeId],
  );

  useEffect(() => {
    if (selectedNodeId && !graph.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [graph.nodes, selectedNodeId]);

  const highlightStateRef = useRef({
    selectedNodeId: null as string | null,
    hoveredNodeId: null as string | null,
    hasSearch: false,
    matchedIds: new Set<string>(),
    highlightIds: new Set<string>(),
    adjacency: graph.adjacency,
  });

  highlightStateRef.current = {
    selectedNodeId,
    hoveredNodeId,
    hasSearch: searchQuery.trim() !== '',
    matchedIds: searchHighlight.matchedIds,
    highlightIds: searchHighlight.highlightIds,
    adjacency: graph.adjacency,
  };

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.floor(width * dpr));
    const targetH = Math.max(1, Math.floor(height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const palette = paletteRef.current;
    const { x: tx, y: ty, k } = transformRef.current;
    const nodes = simNodesRef.current;
    const links = simLinksRef.current;
    const {
      selectedNodeId: selId,
      hoveredNodeId: hovId,
      hasSearch,
      matchedIds,
      highlightIds,
      adjacency,
    } = highlightStateRef.current;

    const focusId = hovId ?? selId;
    const focusNeighbors = focusId ? adjacency.get(focusId) ?? null : null;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // 0. Subtle dot-grid paper background in screen space synced to world transform
    const baseStep = 32;
    const screenStep = baseStep * k;
    const step = screenStep < 16 ? screenStep * 2 : screenStep > 72 ? screenStep / 2 : screenStep;
    const offsetX = ((tx % step) + step) % step;
    const offsetY = ((ty % step) + step) % step;
    ctx.fillStyle = palette.hairlineStrong;
    ctx.globalAlpha = clamp((step - 10) / 36, 0.14, 0.42);
    for (let gx = offsetX; gx < width; gx += step) {
      for (let gy = offsetY; gy < height; gy += step) {
        ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
      }
    }

    ctx.translate(tx, ty);
    ctx.scale(k, k);

    // 1. Draw edges
    for (const link of links) {
      const src = link.source as SimNode;
      const tgt = link.target as SimNode;
      if (typeof src === 'string' || typeof tgt === 'string') continue;

      const srcId = src.id;
      const tgtId = tgt.id;

      let alpha = 0.72;
      let stroke = palette.hairlineStrong;
      let lineWidth = link.bidirectional ? 1.35 / Math.sqrt(k) : 1 / Math.sqrt(k);

      if (focusId) {
        const isConnectedToFocus = srcId === focusId || tgtId === focusId;
        if (isConnectedToFocus) {
          stroke = palette.accent;
          alpha = 0.85;
          lineWidth = 1.75 / Math.sqrt(k);
        } else {
          alpha = 0.14;
        }
      } else if (hasSearch) {
        const bothHighlighted = highlightIds.has(srcId) && highlightIds.has(tgtId);
        const touchesMatch = matchedIds.has(srcId) || matchedIds.has(tgtId);
        if (bothHighlighted && touchesMatch) {
          stroke = palette.accent;
          alpha = 0.75;
          lineWidth = 1.45 / Math.sqrt(k);
        } else {
          alpha = 0.12;
        }
      }

      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(tgt.x, tgt.y);
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }

    // 2. Draw nodes & labels
    const showAllLabels = nodes.length <= 45 || k >= 1.05;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (const node of nodes) {
      const isSelected = node.id === selId;
      const isHovered = node.id === hovId;
      const isFocusNeighbor = Boolean(focusNeighbors && focusNeighbors.has(node.id));
      const isSearchMatch = hasSearch && matchedIds.has(node.id);
      const isSearchNeighbor = hasSearch && highlightIds.has(node.id) && !isSearchMatch;

      let nodeAlpha = 1;
      if (focusId) {
        if (!isSelected && !isHovered && !isFocusNeighbor) {
          nodeAlpha = 0.18;
        }
      } else if (hasSearch) {
        if (!isSearchMatch && !isSearchNeighbor) {
          nodeAlpha = 0.16;
        } else if (isSearchNeighbor) {
          nodeAlpha = 0.78;
        }
      }

      const isAccent = isSelected || isHovered || isSearchMatch || node.pinned;

      // Soft halo for selected / hovered / search match
      if (isSelected || isHovered || isSearchMatch) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 5 / Math.sqrt(k), 0, Math.PI * 2);
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = isSelected ? 0.22 : 0.15;
        ctx.fill();
      }

      // Main node circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.globalAlpha = nodeAlpha;

      if (node.isDaily && !isSelected && !isHovered && !isSearchMatch) {
        ctx.fillStyle = palette.canvas;
        ctx.fill();
        ctx.lineWidth = 1.9 / Math.sqrt(k);
        ctx.strokeStyle = node.pinned ? palette.accent : palette.inkSecondary;
        ctx.stroke();
      } else {
        ctx.fillStyle = isAccent
          ? palette.accent
          : node.degree > 0
            ? palette.inkSecondary
            : palette.inkMuted;
        ctx.fill();
        ctx.lineWidth = 1.4 / Math.sqrt(k);
        ctx.strokeStyle = palette.canvas;
        ctx.stroke();
      }

      // Label rendering with subtle canvas-colored halo
      const shouldShowLabel =
        isSelected ||
        isHovered ||
        isFocusNeighbor ||
        isSearchMatch ||
        (showAllLabels && nodeAlpha > 0.4) ||
        (k >= 0.8 && node.degree >= 2 && nodeAlpha > 0.4);

      if (shouldShowLabel) {
        const fontSize = clamp(12 / Math.sqrt(k), 9, 14);
        const label = truncateLabel(node.title);
        const labelY = node.y + node.radius + 5 / Math.sqrt(k);
        ctx.font = `${isSelected || isHovered || isSearchMatch ? '600' : '500'} ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.2 / Math.sqrt(k);
        ctx.strokeStyle = palette.canvas;
        ctx.globalAlpha = isSelected || isHovered || isSearchMatch ? 0.94 : Math.min(0.88, nodeAlpha);
        ctx.strokeText(label, node.x, labelY);
        ctx.fillStyle =
          isSelected || isHovered || isSearchMatch ? palette.ink : palette.inkSecondary;
        ctx.globalAlpha = isSelected || isHovered || isSearchMatch ? 1 : Math.min(0.92, nodeAlpha);
        ctx.fillText(label, node.x, labelY);
      }
    }

    ctx.restore();
  }, []);

  const scheduleDraw = useCallback(() => {
    if (drawFrameRef.current !== null) return;
    drawFrameRef.current = window.requestAnimationFrame(() => {
      drawFrameRef.current = null;
      renderCanvas();
    });
  }, [renderCanvas]);

  useEffect(() => {
    return () => {
      if (drawFrameRef.current !== null) {
        window.cancelAnimationFrame(drawFrameRef.current);
        drawFrameRef.current = null;
      }
    };
  }, []);

  const fitGraphToView = useCallback(() => {
    const nodes = simNodesRef.current;
    const { width, height } = sizeRef.current;
    if (nodes.length === 0) {
      transformRef.current = { x: width / 2, y: height / 2, k: 1 };
      scheduleDraw();
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      minX = Math.min(minX, node.x - node.radius - 48);
      maxX = Math.max(maxX, node.x + node.radius + 48);
      minY = Math.min(minY, node.y - node.radius - 20);
      maxY = Math.max(maxY, node.y + node.radius + 30);
    }

    const padTop = 92;
    const padBottom = 84;
    const padX = 56;
    const availW = Math.max(160, width - padX * 2);
    const availH = Math.max(160, height - padTop - padBottom);
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const nextK = clamp(Math.min(availW / spanX, availH / spanY), 0.35, 1.5);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const centerScreenY = padTop + availH / 2;

    transformRef.current = {
      x: width / 2 - midX * nextK,
      y: centerScreenY - midY * nextK,
      k: nextK,
    };
    scheduleDraw();
  }, [scheduleDraw]);

  // Re-read palette when theme changes
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      paletteRef.current = readCanvasPalette();
      scheduleDraw();
    });
    return () => window.cancelAnimationFrame(id);
  }, [theme, scheduleDraw]);

  // Redraw when highlight state changes
  useEffect(() => {
    scheduleDraw();
  }, [selectedNodeId, hoveredNodeId, searchQuery, scheduleDraw]);

  // ResizeObserver for full-bleed crisp high-DPI canvas
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(240, rect.width);
      const nextHeight = Math.max(240, rect.height);
      const prev = sizeRef.current;
      sizeRef.current = { width: nextWidth, height: nextHeight };

      if (!hasInitializedCenterRef.current) {
        transformRef.current = { x: nextWidth / 2, y: nextHeight / 2, k: 1 };
        hasInitializedCenterRef.current = true;
      } else {
        transformRef.current = {
          ...transformRef.current,
          x: transformRef.current.x + (nextWidth - prev.width) / 2,
          y: transformRef.current.y + (nextHeight - prev.height) / 2,
        };
      }
      scheduleDraw();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [scheduleDraw]);

  // Build / update d3-force simulation when graph data changes
  useEffect(() => {
    const cache = positionCacheRef.current;
    const count = Math.max(1, graph.nodes.length);

    const simNodes: SimNode[] = graph.nodes.map((node, index) => {
      const cached = cache.get(node.id);
      if (cached) {
        return { ...node, x: cached.x, y: cached.y };
      }
      const angle = (index / count) * Math.PI * 2;
      const spreadX = Math.min(340, 60 + Math.sqrt(count) * 44);
      const spreadY = Math.min(220, 45 + Math.sqrt(count) * 28);
      return {
        ...node,
        x: Math.cos(angle) * spreadX,
        y: Math.sin(angle) * spreadY,
      };
    });

    const simLinks: SimLink[] = graph.edges.map((edge: NoteGraphEdge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      bidirectional: edge.bidirectional,
    }));

    simNodesRef.current = simNodes;
    simLinksRef.current = simLinks;

    simRef.current?.stop();

    let ticks = 0;
    const simulation = forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance(140)
          .strength(0.28),
      )
      .force('charge', forceManyBody<SimNode>().strength(-420).distanceMax(580))
      .force('center', forceCenter<SimNode>(0, 0).strength(0.05))
      .force('x', forceX<SimNode>(0).strength(0.026))
      .force('y', forceY<SimNode>(0).strength(0.052))
      .force(
        'collide',
        forceCollide<SimNode>((d) => d.radius + 32).iterations(2),
      )
      .alphaDecay(0.032)
      .on('tick', () => {
        ticks += 1;
        for (const node of simNodes) {
          cache.set(node.id, { x: node.x, y: node.y });
        }
        if (!hasAutoFittedRef.current && !userInteractedRef.current && ticks === 42) {
          hasAutoFittedRef.current = true;
          fitGraphToView();
          return;
        }
        scheduleDraw();
      });

    simRef.current = simulation;
    scheduleDraw();

    return () => {
      for (const node of simNodes) {
        cache.set(node.id, { x: node.x, y: node.y });
      }
      simulation.stop();
    };
  }, [graph, scheduleDraw, fitGraphToView]);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, sx: 0, sy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { x: tx, y: ty, k } = transformRef.current;
    return {
      x: (sx - tx) / k,
      y: (sy - ty) / k,
      sx,
      sy,
    };
  }, []);

  const findNodeAt = useCallback((worldX: number, worldY: number): SimNode | null => {
    const nodes = simNodesRef.current;
    const hitPadding = 9 / Math.sqrt(transformRef.current.k);
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const node = nodes[i];
      const dx = worldX - node.x;
      const dy = worldY - node.y;
      const hitRadius = node.radius + hitPadding;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return node;
      }
    }
    return null;
  }, []);

  const zoomAtPoint = useCallback(
    (factor: number, sx: number, sy: number) => {
      userInteractedRef.current = true;
      const { x: tx, y: ty, k } = transformRef.current;
      const nextK = clamp(k * factor, 0.25, 3.5);
      const scaleChange = nextK / k;
      transformRef.current = {
        x: sx - (sx - tx) * scaleChange,
        y: sy - (sy - ty) * scaleChange,
        k: nextK,
      };
      scheduleDraw();
    },
    [scheduleDraw],
  );

  // Non-passive wheel listener so zooming doesn't scroll the page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.12 : 0.89;
      zoomAtPoint(factor, sx, sy);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [zoomAtPoint]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);

    const pt = screenToWorld(event.clientX, event.clientY);
    activePointersRef.current.set(event.pointerId, { x: pt.sx, y: pt.sy });

    if (activePointersRef.current.size === 2) {
      userInteractedRef.current = true;
      if (dragStateRef.current.kind === 'node') {
        dragStateRef.current.node.fx = null;
        dragStateRef.current.node.fy = null;
        simRef.current?.alphaTarget(0);
      }
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midSx = (pts[0].x + pts[1].x) / 2;
      const midSy = (pts[0].y + pts[1].y) / 2;
      const { x: tx, y: ty, k } = transformRef.current;
      dragStateRef.current = {
        kind: 'pinch',
        initialDist: dist,
        initialK: k,
        worldCenterX: (midSx - tx) / k,
        worldCenterY: (midSy - ty) / k,
      };
      return;
    }

    const hit = findNodeAt(pt.x, pt.y);
    if (hit) {
      hit.fx = hit.x;
      hit.fy = hit.y;
      dragStateRef.current = {
        kind: 'node',
        pointerId: event.pointerId,
        node: hit,
        startX: pt.sx,
        startY: pt.sy,
        moved: false,
      };
    } else {
      dragStateRef.current = {
        kind: 'pan',
        pointerId: event.pointerId,
        startX: pt.sx,
        startY: pt.sy,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
        moved: false,
      };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = screenToWorld(event.clientX, event.clientY);
    if (activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, { x: pt.sx, y: pt.sy });
    }

    const drag = dragStateRef.current;

    if (drag.kind === 'pinch' && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midSx = (pts[0].x + pts[1].x) / 2;
      const midSy = (pts[0].y + pts[1].y) / 2;
      const nextK = clamp(drag.initialK * (dist / drag.initialDist), 0.25, 3.5);
      transformRef.current = {
        x: midSx - drag.worldCenterX * nextK,
        y: midSy - drag.worldCenterY * nextK,
        k: nextK,
      };
      scheduleDraw();
      return;
    }

    if (drag.kind === 'node' && drag.pointerId === event.pointerId) {
      const dist = Math.hypot(pt.sx - drag.startX, pt.sy - drag.startY);
      if (!drag.moved && dist >= 4) {
        drag.moved = true;
        userInteractedRef.current = true;
        simRef.current?.alphaTarget(0.25).restart();
      }
      if (drag.moved) {
        drag.node.fx = pt.x;
        drag.node.fy = pt.y;
        scheduleDraw();
      }
      return;
    }

    if (drag.kind === 'pan' && drag.pointerId === event.pointerId) {
      const dx = pt.sx - drag.startX;
      const dy = pt.sy - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) >= 4) {
        drag.moved = true;
        userInteractedRef.current = true;
      }
      if (drag.moved) {
        transformRef.current = {
          ...transformRef.current,
          x: drag.originX + dx,
          y: drag.originY + dy,
        };
        scheduleDraw();
      }
      return;
    }

    // Hover hit test on desktop mouse
    if (event.pointerType === 'mouse') {
      const hit = findNodeAt(pt.x, pt.y);
      const nextHover = hit ? hit.id : null;
      if (nextHover !== hoveredNodeId) {
        setHoveredNodeId(nextHover);
      }
    }
  };

  const handlePointerUpOrCancel = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    activePointersRef.current.delete(event.pointerId);

    const drag = dragStateRef.current;
    if (drag.kind === 'node' && drag.pointerId === event.pointerId) {
      drag.node.fx = null;
      drag.node.fy = null;
      if (drag.moved) {
        simRef.current?.alphaTarget(0);
      } else {
        const now = Date.now();
        const prev = lastClickRef.current;
        if (prev && prev.nodeId === drag.node.id && now - prev.time < 320) {
          lastClickRef.current = null;
          onOpenNote(drag.node.id);
        } else {
          lastClickRef.current = { nodeId: drag.node.id, time: now };
          setSelectedNodeId(drag.node.id);
        }
      }
      dragStateRef.current = { kind: 'none' };
      return;
    }

    if (drag.kind === 'pan' && drag.pointerId === event.pointerId) {
      if (!drag.moved) {
        setSelectedNodeId(null);
      }
      dragStateRef.current = { kind: 'none' };
      return;
    }

    if (drag.kind === 'pinch' && activePointersRef.current.size < 2) {
      dragStateRef.current = { kind: 'none' };
    }
  };

  const connectedCount = graph.edges.length;
  const searchActive = searchQuery.trim() !== '';
  const searchMatchCount = searchHighlight.matchedIds.size;

  return (
    <div
      ref={containerRef}
      className="relative w-full flex-1 min-h-0 bg-canvas overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={() => setHoveredNodeId(null)}
        aria-label="Notes connection graph"
        className={`block w-full h-full touch-none ${
          hoveredNodeId ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Top floating paper HUD */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 right-3.5 sm:top-5 sm:left-5 sm:right-5 flex flex-wrap items-center justify-between gap-2">
        {/* Left group: View toggle + Search + Filter */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Notes view mode"
            className="inline-flex items-center rounded-xl border border-hairline bg-surface/90 backdrop-blur-md p-0.5 shadow-xs"
          >
            <button
              type="button"
              onClick={onSwitchToList}
              aria-pressed={false}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>List</span>
            </button>
            <button
              type="button"
              aria-pressed={true}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface-subtle text-ink shadow-xs cursor-default"
            >
              <Network className="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
              <span>Graph</span>
            </button>
          </div>

          <div className="relative w-44 sm:w-60">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted"
              strokeWidth={1.85}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => onSearchQueryChange(event.target.value)}
              placeholder="Highlight notes..."
              aria-label="Search notes"
              className="w-full rounded-xl border border-hairline bg-surface/90 backdrop-blur-md pl-8 pr-7 py-1.5 text-xs text-ink placeholder:text-ink-muted shadow-xs focus:outline-none focus:border-accent transition-colors"
            />
            {searchQuery !== '' && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter notes"
            className="hidden sm:inline-flex items-center rounded-xl border border-hairline bg-surface/90 backdrop-blur-md p-0.5 shadow-xs"
          >
            {FILTER_OPTIONS.map((option) => {
              const active = noteFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onNoteFilterChange(option.value)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-surface-subtle text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right group: New note + Zoom controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onCreateNote}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-accent bg-accent-soft/85 hover:bg-accent-soft hover:text-accent-hover backdrop-blur-md border border-accent/20 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span className="hidden sm:inline">New note</span>
          </button>

          <div className="flex items-center gap-0.5 rounded-xl border border-hairline bg-surface/90 backdrop-blur-md p-0.5 shadow-xs">
            <button
              type="button"
              onClick={() => {
                const { width, height } = sizeRef.current;
                zoomAtPoint(1.25, width / 2, height / 2);
              }}
              aria-label="Zoom in"
              title="Zoom in"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => {
                const { width, height } = sizeRef.current;
                zoomAtPoint(0.8, width / 2, height / 2);
              }}
              aria-label="Zoom out"
              title="Zoom out"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => {
                userInteractedRef.current = true;
                fitGraphToView();
              }}
              aria-label="Fit graph to view"
              title="Fit to view"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-left overlay: stats & orphan toggle */}
      <div
        className={`pointer-events-none absolute bottom-3.5 left-3.5 sm:bottom-5 sm:left-5 flex flex-wrap items-center gap-1.5 ${
          selectedNode ? 'hidden sm:flex' : 'flex'
        }`}
      >
        <span className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-hairline bg-surface/90 backdrop-blur-md shadow-xs text-[11px] text-ink-secondary">
          <span>
            {graph.nodes.length} {graph.nodes.length === 1 ? 'note' : 'notes'}
          </span>
          <span className="text-ink-muted">·</span>
          <span>
            {connectedCount} {connectedCount === 1 ? 'link' : 'links'}
          </span>
          {searchActive && (
            <>
              <span className="text-ink-muted">·</span>
              <span className="text-accent font-medium">
                {searchMatchCount} {searchMatchCount === 1 ? 'match' : 'matches'}
              </span>
            </>
          )}
        </span>

        {graph.orphanCount > 0 && (
          <button
            type="button"
            onClick={() => setShowOrphans((prev) => !prev)}
            aria-pressed={!showOrphans}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium backdrop-blur-md shadow-xs transition-colors cursor-pointer ${
              showOrphans
                ? 'border-hairline bg-surface/90 text-ink-secondary hover:text-ink'
                : 'border-accent/30 bg-accent-soft/85 text-accent'
            }`}
          >
            <CircleDot className="h-3 w-3" strokeWidth={1.85} />
            <span>{showOrphans ? 'Hide unlinked' : `Show unlinked (${graph.orphanCount})`}</span>
          </button>
        )}
      </div>

      {/* Empty state */}
      {graph.nodes.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center pointer-events-none">
          <p className="text-sm text-ink-secondary max-w-xs">
            {allNotes.length === 0
              ? 'No notes yet. Create a note and link it with @Title to grow your graph.'
              : !showOrphans && graph.orphanCount > 0
                ? 'No linked notes yet. Link notes by typing @Title inside any note.'
                : 'No notes to display in this filter.'}
          </p>
          {allNotes.length === 0 ? (
            <button
              type="button"
              onClick={onCreateNote}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-accent-soft text-accent hover:bg-accent-soft/80 transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>New note</span>
            </button>
          ) : !showOrphans && graph.orphanCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowOrphans(true)}
              className="pointer-events-auto px-3 py-1.5 rounded-xl text-xs font-medium bg-accent-soft text-accent hover:bg-accent-soft/80 transition-colors cursor-pointer"
            >
              Show {graph.orphanCount} unlinked {graph.orphanCount === 1 ? 'note' : 'notes'}
            </button>
          ) : null}
        </div>
      )}

      {/* Bottom-right floating preview card when a node is selected */}
      {selectedNode && (
        <div className="absolute bottom-3.5 left-3.5 right-3.5 sm:bottom-5 sm:left-auto sm:right-5 sm:w-[390px] rounded-2xl border border-hairline bg-surface/95 backdrop-blur-md shadow-xl p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-medium text-ink truncate">
                  {selectedNode.title}
                </span>
                {selectedNode.pinned && (
                  <Pin className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} aria-label="Pinned" />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {selectedNode.isDaily && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-subtle border border-hairline/70 text-[10px] text-ink-muted">
                    <Calendar className="h-2.5 w-2.5" strokeWidth={1.85} />
                    <span>Daily</span>
                  </span>
                )}
                {selectedNode.folder && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-subtle border border-hairline/70 text-[10px] text-ink-muted max-w-[190px]">
                    <Folder className="h-2.5 w-2.5 shrink-0" strokeWidth={1.85} />
                    <span className="truncate">{selectedNode.folder}</span>
                  </span>
                )}
                <span className="text-[11px] text-ink-muted">
                  {selectedNode.degree} {selectedNode.degree === 1 ? 'connection' : 'connections'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              aria-label="Close preview"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedNode.preview !== '' && (
            <p className="text-xs text-ink-secondary line-clamp-3 leading-relaxed">
              {selectedNode.preview}
            </p>
          )}

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => onOpenNote(selectedNode.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-accent bg-accent-soft/75 hover:bg-accent-soft transition-colors cursor-pointer"
            >
              <span>Open note</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
