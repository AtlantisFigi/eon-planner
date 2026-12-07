import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { ArrowUpRight, Calendar, Folder, Maximize2, Minus, Pin, Plus, X } from 'lucide-react';
import type { ThemeMode } from '../../types/planner';
import {
  getSearchHighlightIds,
  type NoteGraphData,
  type NoteGraphEdge,
  type NoteGraphNode,
} from '../../utils/noteGraph';

export interface NotesGraphViewHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitToView: () => void;
}

interface NotesGraphViewProps {
  graph: NoteGraphData;
  totalNotesCount: number;
  searchQuery: string;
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

export const NotesGraphView = forwardRef<NotesGraphViewHandle, NotesGraphViewProps>(
  function NotesGraphView(
    { graph, totalNotesCount, searchQuery, onCreateNote, theme, onOpenNote },
    ref,
  ) {
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
    const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef({ width: 960, height: 640 });
    const transformRef = useRef({ x: 480, y: 320, k: 1 });
    const hasInitializedCenterRef = useRef(false);
    const hasInitialFitRef = useRef(false);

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
    const lastClickRef = useRef<{ target: string; time: number } | null>(null);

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

      // 0. Subtle dot-grid paper background synced to world transform
      const isDark = document.documentElement.classList.contains('dark');
      const baseStep = 32;
      const screenStep = baseStep * k;
      const step =
        screenStep < 16 ? screenStep * 2 : screenStep > 72 ? screenStep / 2 : screenStep;
      const offsetX = ((tx % step) + step) % step;
      const offsetY = ((ty % step) + step) % step;
      ctx.fillStyle = isDark ? palette.inkMuted : palette.hairlineStrong;
      ctx.globalAlpha = clamp((step - 10) / 36, isDark ? 0.22 : 0.16, isDark ? 0.45 : 0.42);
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

        let alpha = isDark ? 0.65 : 0.72;
        let stroke = isDark ? palette.inkMuted : palette.hairlineStrong;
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

        if (isSelected || isHovered || isSearchMatch) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 5 / Math.sqrt(k), 0, Math.PI * 2);
          ctx.fillStyle = palette.accent;
          ctx.globalAlpha = isSelected ? 0.22 : 0.15;
          ctx.fill();
        }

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

        const isHubNode = node.pinned || (nodes.length > 45 && node.degree >= 7);
        const shouldShowLabel =
          isSelected ||
          isHovered ||
          isFocusNeighbor ||
          isSearchMatch ||
          (isHubNode && nodeAlpha > 0.4) ||
          (showAllLabels && nodeAlpha > 0.4) ||
          (k >= 0.78 && node.degree >= 3 && nodeAlpha > 0.4);

        if (shouldShowLabel) {
          const fontSize = clamp(12 / Math.sqrt(k), 9, 14);
          const label = truncateLabel(node.title);
          const labelY = node.y + node.radius + 5 / Math.sqrt(k);
          ctx.font = `${isSelected || isHovered || isSearchMatch ? '600' : '500'} ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`;
          ctx.lineJoin = 'round';
          ctx.lineWidth = 3.2 / Math.sqrt(k);
          ctx.strokeStyle = palette.canvas;
          ctx.globalAlpha =
            isSelected || isHovered || isSearchMatch ? 0.94 : Math.min(0.88, nodeAlpha);
          ctx.strokeText(label, node.x, labelY);
          ctx.fillStyle =
            isSelected || isHovered || isSearchMatch ? palette.ink : palette.inkSecondary;
          ctx.globalAlpha =
            isSelected || isHovered || isSearchMatch ? 1 : Math.min(0.92, nodeAlpha);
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

    const computeFitTransform = useCallback(() => {
      const nodes = simNodesRef.current;
      const { width, height } = sizeRef.current;
      if (nodes.length === 0) {
        transformRef.current = { x: width / 2, y: height / 2, k: 1 };
        return;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const node of nodes) {
        minX = Math.min(minX, node.x - node.radius - 44);
        maxX = Math.max(maxX, node.x + node.radius + 44);
        minY = Math.min(minY, node.y - node.radius - 18);
        maxY = Math.max(maxY, node.y + node.radius + 28);
      }

      const padTop = 28;
      const padBottom = 48;
      const padX = 44;
      const availW = Math.max(160, width - padX * 2);
      const availH = Math.max(160, height - padTop - padBottom);
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const nextK = clamp(Math.min(availW / spanX, availH / spanY), 0.25, 1.45);
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      const centerScreenY = padTop + availH / 2;

      transformRef.current = {
        x: width / 2 - midX * nextK,
        y: centerScreenY - midY * nextK,
        k: nextK,
      };
    }, []);

    const fitGraphToView = useCallback(() => {
      computeFitTransform();
      scheduleDraw();
    }, [computeFitTransform, scheduleDraw]);

    const zoomAtPoint = useCallback(
      (factor: number, sx: number, sy: number) => {
        const { x: tx, y: ty, k } = transformRef.current;
        const nextK = clamp(k * factor, 0.2, 3.5);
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

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => {
          const { width, height } = sizeRef.current;
          zoomAtPoint(1.25, width / 2, height / 2);
        },
        zoomOut: () => {
          const { width, height } = sizeRef.current;
          zoomAtPoint(0.8, width / 2, height / 2);
        },
        fitToView: fitGraphToView,
      }),
      [zoomAtPoint, fitGraphToView],
    );

    useEffect(() => {
      const syncPalette = () => {
        window.requestAnimationFrame(() => {
          paletteRef.current = readCanvasPalette();
          scheduleDraw();
        });
      };
      syncPalette();
      if (theme !== 'system') return;
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener('change', syncPalette);
      return () => mql.removeEventListener('change', syncPalette);
    }, [theme, scheduleDraw]);

    useEffect(() => {
      scheduleDraw();
    }, [selectedNodeId, hoveredNodeId, searchQuery, scheduleDraw]);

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

    // Pre-warm d3-force layout synchronously before first paint (zero delayed zoom jump)
    useEffect(() => {
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          sizeRef.current = {
            width: Math.max(240, rect.width),
            height: Math.max(240, rect.height),
          };
          hasInitializedCenterRef.current = true;
        }
      }

      const cache = positionCacheRef.current;
      const count = Math.max(1, graph.nodes.length);

      let hasNewNodes = false;
      const simNodes: SimNode[] = graph.nodes.map((node, index) => {
        const cached = cache.get(node.id);
        if (cached) {
          return { ...node, x: cached.x, y: cached.y };
        }
        hasNewNodes = true;
        const angle = (index / count) * Math.PI * 2;
        const spreadX = Math.min(480, 70 + Math.sqrt(count) * 48);
        const spreadY = Math.min(320, 50 + Math.sqrt(count) * 32);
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

      const linkDistance = count > 80 ? 115 : 140;
      const chargeStrength = count > 80 ? -360 : -420;
      const collidePad = count > 80 ? 22 : 32;

      const simulation = forceSimulation<SimNode>(simNodes)
        .force(
          'link',
          forceLink<SimNode, SimLink>(simLinks)
            .id((d) => d.id)
            .distance(linkDistance)
            .strength(0.28),
        )
        .force('charge', forceManyBody<SimNode>().strength(chargeStrength).distanceMax(620))
        .force('center', forceCenter<SimNode>(0, 0).strength(0.05))
        .force('x', forceX<SimNode>(0).strength(0.025))
        .force('y', forceY<SimNode>(0).strength(0.05))
        .force(
          'collide',
          forceCollide<SimNode>((d) => d.radius + collidePad).iterations(2),
        )
        .alphaDecay(0.035)
        .stop();

      const warmupTicks = hasNewNodes ? (count > 80 ? 160 : 140) : 25;
      simulation.tick(warmupTicks);
      for (const node of simNodes) {
        cache.set(node.id, { x: node.x, y: node.y });
      }

      if (!hasInitialFitRef.current) {
        hasInitialFitRef.current = true;
        computeFitTransform();
      }

      simulation.on('tick', () => {
        for (const node of simNodes) {
          cache.set(node.id, { x: node.x, y: node.y });
        }
        scheduleDraw();
      });

      simRef.current = simulation;
      paletteRef.current = readCanvasPalette();
      renderCanvas();

      return () => {
        for (const node of simNodes) {
          cache.set(node.id, { x: node.x, y: node.y });
        }
        simulation.stop();
      };
    }, [graph, scheduleDraw, computeFitTransform, renderCanvas]);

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
        const nextK = clamp(drag.initialK * (dist / drag.initialDist), 0.2, 3.5);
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
          if (prev && prev.target === drag.node.id && now - prev.time < 320) {
            lastClickRef.current = null;
            onOpenNote(drag.node.id);
          } else {
            lastClickRef.current = { target: drag.node.id, time: now };
            setSelectedNodeId(drag.node.id);
          }
        }
        dragStateRef.current = { kind: 'none' };
        return;
      }

      if (drag.kind === 'pan' && drag.pointerId === event.pointerId) {
        if (!drag.moved) {
          const now = Date.now();
          const prev = lastClickRef.current;
          if (prev && prev.target === '__canvas__' && now - prev.time < 320) {
            lastClickRef.current = null;
            fitGraphToView();
          } else {
            lastClickRef.current = { target: '__canvas__', time: now };
            setSelectedNodeId(null);
          }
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

        {/* Quiet paper caption in bottom-left */}
        <div
          className={`pointer-events-none absolute bottom-3 left-4 sm:bottom-4 sm:left-6 items-center gap-1.5 text-[11px] text-ink-muted ${
            selectedNode ? 'hidden sm:flex' : 'flex'
          }`}
        >
          <span>
            {graph.nodes.length} {graph.nodes.length === 1 ? 'note' : 'notes'}
          </span>
          <span>·</span>
          <span>
            {connectedCount} {connectedCount === 1 ? 'link' : 'links'}
          </span>
          {searchActive && (
            <>
              <span>·</span>
              <span className="text-accent font-medium">
                {searchMatchCount} {searchMatchCount === 1 ? 'match' : 'matches'}
              </span>
            </>
          )}
        </div>

        {/* Mobile floating zoom controls (hidden when a node preview card is open) */}
        {!selectedNode && graph.nodes.length > 0 && (
          <div
            role="group"
            aria-label="Graph zoom controls"
            className="sm:hidden absolute bottom-3 right-3.5 inline-flex items-center gap-0.5 rounded-xl border border-hairline bg-surface/90 backdrop-blur-md p-1 shadow-sm"
          >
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
              onClick={fitGraphToView}
              aria-label="Fit graph to view"
              title="Fit to view"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>
          </div>
        )}

        {/* Empty state */}
        {graph.nodes.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center pointer-events-none">
            <p className="text-sm text-ink-secondary max-w-xs">
              {totalNotesCount === 0
                ? 'No notes yet. Create a note and link it with @Title to grow your graph.'
                : 'No notes to display in this filter.'}
            </p>
            {totalNotesCount === 0 && (
              <button
                type="button"
                onClick={onCreateNote}
                className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-accent-soft text-accent hover:bg-accent-soft/80 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>New note</span>
              </button>
            )}
          </div>
        )}

        {/* Bottom-right floating preview card when a node is selected */}
        {selectedNode && (
          <div className="absolute bottom-3.5 left-3.5 right-3.5 sm:bottom-5 sm:right-5 sm:left-auto sm:w-[390px] rounded-2xl border border-hairline bg-surface/95 backdrop-blur-md shadow-xl p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-medium text-ink truncate">
                    {selectedNode.title}
                  </span>
                  {selectedNode.pinned && (
                    <Pin
                      className="h-3 w-3 shrink-0 text-accent"
                      strokeWidth={2}
                      aria-label="Pinned"
                    />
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
                    {selectedNode.degree}{' '}
                    {selectedNode.degree === 1 ? 'connection' : 'connections'}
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
  },
);
