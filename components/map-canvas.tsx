"use client";

import { CoverageBanner } from "@/components/coverage-banner";
import { CategoryRail } from "@/components/category-rail";
import { DetailPane } from "@/components/detail-pane";
import { DirectionEdge } from "@/components/direction-edge";
import { MapShell } from "@/components/map-shell";
import { routeKey, RoutesTable } from "@/components/routes-table";
import { useLocale } from "@/components/locale-provider";
import { messagesFor } from "@/lib/messages";
import {
  ListScrollContext,
  MapHoverContext,
  ModuleNode,
  type ModuleFlowNode,
  type ModuleNodeData,
} from "@/components/module-node";
import { inRailCategory, railItems } from "@/lib/map/rail";
import { buildMap, type MapEdge, type MapNode } from "@/lib/map/present";
import {
  edgeInView,
  shownFiles,
  type MapHighlight,
  type MapSelection,
} from "@/lib/map/selection";
import { GENERIC_ADAPTER } from "@/parser/taxonomy";
import type { ParseResult } from "@/parser/types";
import {
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Edge,
  type NodeMouseHandler,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "@xyflow/react/dist/style.css";

const nodeTypes = { module: ModuleNode };
const edgeTypes = { direction: DirectionEdge };

export function MapCanvas({
  analysisId,
  result,
}: {
  analysisId: number;
  result: ParseResult;
}) {
  return (
    <ReactFlowProvider>
      <MapView analysisId={analysisId} result={result} />
    </ReactFlowProvider>
  );
}

function MapView({
  analysisId,
  result,
}: {
  analysisId: number;
  result: ParseResult;
}) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [selection, setSelection] = useState<MapSelection>(null);
  const [category, setCategory] = useState<string | null>(null);
  const copy = messagesFor(useLocale());
  const [view, setView] = useState<"map" | "routes">("map");
  const [routeKeySelected, setRouteKeySelected] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<MapHighlight>(null);
  const [zoomLabel, setZoomLabel] = useState<string | null>(null);
  const zoomHide = useRef(0);
  const lastZoom = useRef<number | null>(null);
  const [fitRequest, setFitRequest] = useState<{
    zoom: number;
    ids: string[];
    token: number;
  } | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const open = useMemo(() => new Set(openIds), [openIds]);
  const pendingScroll = useRef<Record<string, number>>({});
  const scrollFrame = useRef(0);
  const [scrollTops, setScrollTops] = useState<Record<string, number>>({});
  const onListScroll = useCallback((id: string, top: number) => {
    pendingScroll.current[id] = top;
    cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      const next = pendingScroll.current;
      pendingScroll.current = {};
      setScrollTops((current) => ({ ...current, ...next }));
    });
  }, []);
  const scroll = useMemo(() => new Map(Object.entries(scrollTops)), [scrollTops]);
  const model = useMemo(() => buildMap(result, open, scroll), [result, open, scroll]);
  const { fitView, getZoom } = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();
  const nodesReady = useNodesInitialized();
  const fitted = useRef(false);

  useEffect(() => {
    const read = () => {
      setTheme(
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!nodesReady || fitted.current) return;
    fitted.current = true;
    // The first fitView runs before node boxes exist and leaves the graph tiny.
    fitView({ padding: 0.08, duration: 0, maxZoom: 1.25 });
  }, [nodesReady, fitView]);

  useEffect(() => {
    if (!fitRequest) return;
    // Measure after the opened panel sizes are in the document, not the collapsed box.
    updateNodeInternals(fitRequest.ids);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        fitView({
          nodes: fitRequest.ids.map((nodeId) => ({ id: nodeId })),
          maxZoom: fitRequest.zoom,
          padding: 0.12,
          duration: 0,
        });
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [fitRequest, model, fitView, updateNodeInternals]);

  useEffect(() => {
    updateNodeInternals(openIds);
  }, [scrollTops, openIds, updateNodeInternals]);

  useEffect(() => () => window.clearTimeout(zoomHide.current), []);

  const actions = useMemo(
    () => ({
      openNode(id: string) {
        if (openIds.includes(id)) return;
        const next = [...openIds, id].sort();
        setOpenIds(next);
        setFitRequest({ zoom: getZoom(), ids: [id], token: Date.now() });
        setSelection({ kind: "node", id });
      },
      closeNode(id: string) {
        setOpenIds((current) => current.filter((item) => item !== id));
        setSelection((current) =>
          current?.kind === "node" && current.id === id ? null : current,
        );
      },
      selectNode(id: string) {
        setSelection((current) =>
          current?.kind === "node" && current.id === id
            ? null
            : { kind: "node", id },
        );
      },
      selectFile(path: string, nodeId: string) {
        setSelection((current) =>
          current?.kind === "file" && current.path === path
            ? { kind: "node", id: nodeId }
            : { kind: "file", path },
        );
      },
    }),
    [getZoom, openIds],
  );

  const categoryFiles = useMemo(() => {
    if (!category) return null;
    return new Set(
      result.files
        .filter((file) => inRailCategory(result.adapter, file, category))
        .map((file) => file.path),
    );
  }, [category, result.adapter, result.files]);
  const rail = useMemo(() => railItems(result.adapter, result.files), [result.adapter, result.files]);
  const derivedNodes = useMemo(
    () => toFlowNodes(model.nodes, selection, highlight, model.links, categoryFiles),
    [model, selection, highlight, categoryFiles],
  );
  const derivedEdges = useMemo(
    () => toFlowEdges(model.edges, selection, model.nodes, model.links, categoryFiles),
    [model, selection, categoryFiles],
  );
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(derivedNodes);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState(derivedEdges);

  useEffect(() => {
    setFlowNodes(derivedNodes);
  }, [derivedNodes, setFlowNodes]);

  useEffect(() => {
    setFlowEdges(derivedEdges);
  }, [derivedEdges, setFlowEdges]);

  const selectedRoute =
    result.routes.find((route) => routeKey(route) === routeKeySelected) ?? null;

  const onNodeClick: NodeMouseHandler<ModuleFlowNode> = (event, node) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const file = target.closest("[data-file]");
    if (file instanceof HTMLElement && file.dataset.file) {
      actions.selectFile(file.dataset.file, node.id);
      return;
    }
    if (target.closest("[data-close]")) {
      actions.closeNode(node.id);
      return;
    }
    if (node.data.open) {
      actions.selectNode(node.id);
      return;
    }
    actions.openNode(node.id);
  };

  return (
    <ListScrollContext.Provider value={onListScroll}>
    <MapHoverContext.Provider value={setHighlight}>
      <CoverageBanner result={result} />
      <MapShell
        rail={
          <CategoryRail
            items={rail}
            selected={category}
            onSelect={(key) => setCategory((current) => (current === key ? null : key))}
          />
        }
        tabs={
          <div role="tablist" className="flex shrink-0 items-center gap-4 border-b border-border px-4 text-[13px]">
            <ViewTab active={view === "map"} onSelect={() => setView("map")}>
              {copy.viewMap}
            </ViewTab>
            <ViewTab active={view === "routes"} onSelect={() => setView("routes")}>
              {copy.routes}
              {result.adapter === GENERIC_ADAPTER ? null : (
                <span className="ml-1.5 text-muted tabular-nums">{result.routes.length}</span>
              )}
            </ViewTab>
          </div>
        }
        canvas={
          <>
          {view === "routes" ? (
            <div className="absolute inset-0 z-10 overflow-y-auto bg-background">
              <RoutesTable
                routes={result.routes}
                adapter={result.adapter}
                selectedKey={routeKeySelected}
                onSelect={(route) => {
                  const key = routeKey(route);
                  setRouteKeySelected((current) => (current === key ? null : key));
                }}
              />
            </div>
          ) : null}
          <div className="absolute inset-0" inert={view === "routes"}>
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              colorMode={theme}
              onNodeClick={onNodeClick}
              onNodeMouseLeave={(event) => {
                // Leaving a node for the detail pane must not wipe a highlight
                // the path under the pointer just set.
                const next = event.relatedTarget;
                if (!(next instanceof Element)) return;
                if (!next.closest(".react-flow")) return;
                if (next.closest(".react-flow__node")) return;
                setHighlight(null);
              }}
              onMove={(event, viewport) => {
                if (!event || viewport.zoom === lastZoom.current) return;
                lastZoom.current = viewport.zoom;
                setZoomLabel(`${Math.round(viewport.zoom * 100)}%`);
                window.clearTimeout(zoomHide.current);
                zoomHide.current = window.setTimeout(() => setZoomLabel(null), 800);
              }}
              minZoom={0.15}
              maxZoom={2}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              panOnDrag
              panOnScroll
              zoomOnDoubleClick={false}
              noPanClassName="nopan"
              onPaneClick={() => {
                setOpenIds([]);
                setSelection(null);
                setHighlight(null);
              }}
              proOptions={{ hideAttribution: true }}
              style={{ background: "transparent" }}
            />
          </div>
          </>
        }
        zoom={zoomLabel}
        detail={
          <DetailPane
            analysisId={analysisId}
            result={result}
            route={view === "routes" ? selectedRoute : null}
            selection={selection}
            highlight={highlight}
            nodes={model.nodes}
            onSelectFile={(path) => {
              setRouteKeySelected(null);
              setView("map");
              const file = result.files.some((item) => item.path === path);
              const node = file
                ? model.nodes.find((item) => item.files.includes(path))
                : model.nodes.find((item) => item.id === path);
              if (node) {
                setOpenIds((current) =>
                  current.includes(node.id) ? current : [...current, node.id].sort(),
                );
                setFitRequest({
                  zoom: Math.max(getZoom(), 0.8),
                  ids: [node.id],
                  token: Date.now(),
                });
              }
              if (file) setSelection({ kind: "file", path });
              else if (node) setSelection({ kind: "node", id: node.id });
            }}
            onHoverPath={(path) =>
              setHighlight((current) => {
                if (path === null) return current === null ? current : null;
                if (current?.kind === "file" && current.path === path) return current;
                return { kind: "file", path };
              })
            }
          />
        }
      />
    </MapHoverContext.Provider>
    </ListScrollContext.Provider>
  );
}

function toFlowNodes(
  nodes: readonly MapNode[],
  selection: MapSelection,
  highlight: MapHighlight,
  links: readonly { from: string; to: string }[],
  category: ReadonlySet<string> | null,
): ModuleFlowNode[] {
  const bright = shownFiles(selection, category, nodes, links);
  return nodes.map((node) => {
    const nodeBright = bright === null || node.files.some((file) => bright.has(file));
    const nodeHovered =
      (highlight?.kind === "node" && highlight.id === node.id) ||
      (highlight?.kind === "file" && node.files.includes(highlight.path));
    const data: ModuleNodeData = {
      label: node.label,
      open: node.open,
      fileCount: node.fileCount,
      fanIn: node.fanIn,
      fanOut: node.fanOut,
      dimmed: !nodeBright && !nodeHovered,
      selected: selection?.kind === "node" && selection.id === node.id,
      hovered: nodeHovered,
      matched: category === null ? null : node.files.filter((file) => category.has(file)).length,
      rows: node.rows.map((row) => ({
        path: row.path,
        label: row.label,
        fanIn: row.fanIn,
        fanOut: row.fanOut,
        height: row.height,
        color: row.color,
        dimmed:
          bright !== null &&
          !bright.has(row.path) &&
          !(highlight?.kind === "file" && highlight.path === row.path),
        selected: selection?.kind === "file" && selection.path === row.path,
        hovered: highlight?.kind === "file" && highlight.path === row.path,
        placement: row.placement,
      })),
    };
    return {
      id: node.id,
      type: "module",
      position: { x: node.x, y: node.y },
      data,
      width: node.width,
      height: node.height,
      initialWidth: node.width,
      initialHeight: node.height,
      style: {
        width: node.width,
        height: node.height,
        // React Flow drops pointer events when a node is neither draggable nor
        // selectable and no node click handler is registered. Clicks have to land.
        pointerEvents: "all",
      },
      draggable: false,
      connectable: false,
      selectable: false,
      zIndex: nodeHovered ? 6 : node.open ? 2 : 1,
    };
  });
}

function toFlowEdges(
  edges: readonly MapEdge[],
  selection: MapSelection,
  nodes: readonly MapNode[],
  links: readonly { from: string; to: string }[],
  category: ReadonlySet<string> | null,
): Edge[] {
  const bright = shownFiles(selection, category, nodes, links);
  return edges.map((edge) => {
    const lit = edgeInView(edge, selection, bright, category);
    const colored = lit && (selection !== null || category !== null);
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      type: "direction",
      zIndex: colored ? 1 : 0,
      data: { colored },
      style: {
        opacity: lit ? 1 : 0.08,
      },
    };
  });
}

function ViewTab({
  active,
  onSelect,
  children,
}: {
  active: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={`-mb-px border-b-2 py-2 ${active ? "border-accent text-foreground" : "border-transparent text-muted"}`}
    >
      {children}
    </button>
  );
}
