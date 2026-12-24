import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addEdge, Background, BackgroundVariant, Controls, MiniMap, ReactFlow, useEdgesState, useNodesState,
  type Connection as NewEdge, type Edge, type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FileText, Loader2, Moon, Plus, Sun } from "lucide-react";
import { askLesson, type ChatMessage } from "@/lib/askLesson";
import { layoutGraph, NODE_WIDTH, type GraphNode } from "@/lib/graphLayout";
import ConceptNode, { GraphContext, type ConceptNodeType, type Connection, type Subtopic } from "./ConceptNode";
import { api } from "@/lib/api";

type Kind = "Start" | "Process" | "Display" | "Decision" | "Error" | "End";

// Each entry is [background, text, border]
const palettes: Record<"dark" | "light", Record<Kind, [string, string, string]>> = {
  dark: {
    Start: ["#7d8fff", "#14143a", "#7d8fff"],
    Process: ["#26265c", "#ffffff", "#5e6ad6"],
    Display: ["#ffd23d", "#14143a", "#ffd23d"],
    Decision: ["#ff865c", "#14143a", "#ff865c"],
    Error: ["#ff99cc", "#14143a", "#ff99cc"],
    End: ["#ffffff", "#14143a", "#ffffff"],
  },
  light: {
    Start: ["#2f4bff", "#ffffff", "#2f4bff"],
    Process: ["#ffffff", "#14143a", "#8fa5ff"],
    Display: ["#ffd23d", "#14143a", "#ffd23d"],
    Decision: ["#ffb59c", "#14143a", "#ff865c"],
    Error: ["#ffd1e8", "#14143a", "#ff85c0"],
    End: ["#14143a", "#ffffff", "#14143a"],
  },
};

const legend: { kind: Kind; label: string }[] = [
  { kind: "Start", label: "Start here" },
  { kind: "Process", label: "Learn" },
  { kind: "Decision", label: "Choose" },
  { kind: "Display", label: "Use it" },
  { kind: "Error", label: "Common mistakes" },
  { kind: "End", label: "Finish" },
];

const nodeTypes = { concept: ConceptNode };
const DROPDOWN_WIDTH = 340;
const PREVIEW_WIDTH = 300;

type SavedNode = GraphNode & { explanation?: string; subtopics?: Subtopic[]; page?: number; passage?: string };

/** The hover card. It sits on the canvas, not in the box, so zooming out doesn't shrink its text. */
type Preview = { id: string; left: number } & ({ top: number } | { bottom: number });

const ProjectFlowchart = ({ moduleId }: { moduleId: string }) => {
  const [isDark, setIsDark] = useState(false);
  const [nodes, setNodes, onNodesChange] = useNodesState<ConceptNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [status, setStatus] = useState<"loading" | "missing" | "ready">("loading");
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [askingId, setAskingId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<Preview | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ReactFlowInstance<ConceptNodeType> | null>(null);
  const palette = palettes[isDark ? "dark" : "light"];

  useEffect(() => {
    setStatus("loading");
    api(`/api/tutorial-modules/${moduleId}/graph`)
      .then(res => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((data: { nodes: SavedNode[]; edges?: Edge[]; chats?: Record<string, ChatMessage[]> }) => {
        setChats(data.chats ?? {});
        setNodes(layoutGraph(data.nodes).map(({ id, position, label, type, explanation, subtopics, page, passage }) => ({
          id, position, type: "concept", width: NODE_WIDTH,
          data: { label, kind: type in palettes.dark ? type : "Process", explanation, subtopics, page, passage },
        })));
        setEdges((data.edges ?? []).map(e => ({ id: String(e.id), source: String(e.source), target: String(e.target), label: e.label })));
        setStatus("ready");
      })
      .catch(err => {
        console.error("Failed to load graph:", err);
        setStatus("missing");
      });
  }, [moduleId, setNodes, setEdges]);

  // Opens on the first rows at a readable size instead of shrinking the whole graph to fit
  const showStart = useCallback((flow: ReactFlowInstance<ConceptNodeType>) => {
    flowRef.current = flow;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const all = flow.getNodes();
    const left = Math.min(...all.map(n => n.position.x));
    const right = Math.max(...all.map(n => n.position.x)) + NODE_WIDTH;
    const zoom = Math.min(1, Math.max(0.6, (canvas.clientWidth - 48) / (right - left)));
    const start = all.reduce((a, b) => (b.position.y < a.position.y ? b : a));
    const fits = (right - left) * zoom <= canvas.clientWidth;
    const centre = fits ? (left + right) / 2 : start.position.x + NODE_WIDTH / 2;
    flow.setViewport({ x: canvas.clientWidth / 2 - centre * zoom, y: 72 - start.position.y * zoom, zoom });
  }, []);

  const explain = useCallback(async (id: string) => {
    setLoadingId(id);
    setError(null);
    try {
      const res = await api(`/api/tutorial-modules/${moduleId}/graph/${encodeURIComponent(id)}/explain`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.details ?? "Couldn't get an explanation. Check that the backend is running.");
      setNodes(prev => prev.map(n => (n.id === id ? { ...n, data: { ...n.data, ...body } } : n)));
    } catch (err) {
      console.error("Failed to explain a concept:", err);
      setError((err as Error).message);
    } finally {
      setLoadingId(prev => (prev === id ? null : prev));
    }
  }, [moduleId, setNodes]);

  const ask = useCallback(async (id: string, question: string) => {
    const history = chats[id] ?? [];
    setAskingId(id);
    setChats(prev => ({ ...prev, [id]: [...history, { role: "user", content: question }] }));
    const answer = await askLesson(moduleId, question, history, id);
    setChats(prev => ({ ...prev, [id]: [...(prev[id] ?? []), answer] }));
    setAskingId(null);
  }, [chats, moduleId]);

  const preview = useCallback((id: string | null, box?: HTMLElement) => {
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!id || !box || !canvas) {
      setHovered(null);
      return;
    }
    const rect = box.getBoundingClientRect();
    const centre = rect.left + rect.width / 2 - canvas.left - PREVIEW_WIDTH / 2;
    const left = Math.max(12, Math.min(centre, canvas.width - PREVIEW_WIDTH - 12));
    // On whichever side of the box has more room
    const isAbove = rect.top - canvas.top > canvas.bottom - rect.bottom;
    setHovered(isAbove ? { id, left, bottom: canvas.bottom - rect.top + 10 } : { id, left, top: rect.bottom - canvas.top + 10 });
  }, []);

  const onConnect = useCallback((params: NewEdge) => setEdges(prev => addEdge(params, prev)), [setEdges]);

  const toggle = useCallback((id: string) => {
    setError(null);
    setHovered(null);
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    const node = nodes.find(n => n.id === id);
    const canvas = canvasRef.current;
    if (!node || !canvas) return;
    // Bring the box to the top of the canvas so its dropdown has room
    const zoom = Math.min(1, (canvas.clientWidth - 24) / DROPDOWN_WIDTH);
    flowRef.current?.setViewport(
      { x: canvas.clientWidth / 2 - (node.position.x + NODE_WIDTH / 2) * zoom, y: 64 - node.position.y * zoom, zoom },
      { duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 350 },
    );
    if (!node.data.explanation && !node.data.isOwn && loadingId !== id) explain(id);
  }, [openId, nodes, loadingId, explain]);

  const connections = useMemo<Connection[]>(() => {
    const labelOf = new Map(nodes.map(n => [n.id, n.data.label]));
    return edges.flatMap<Connection>(e => {
      if (e.target === openId) return [{ id: e.source, label: labelOf.get(e.source) ?? "", direction: "before" }];
      if (e.source === openId) return [{ id: e.target, label: labelOf.get(e.target) ?? "", direction: "after" }];
      return [];
    });
  }, [nodes, edges, openId]);

  // While a box is open, everything it isn't linked to steps back
  const styledNodes = useMemo(() => {
    const near = new Set([openId, ...connections.map(c => c.id)]);
    return nodes.map(n => ({ ...n, zIndex: n.id === openId ? 1000 : 0, style: { opacity: openId && !near.has(n.id) ? 0.35 : 1, transition: "opacity 200ms" } }));
  }, [nodes, openId, connections]);

  const styledEdges = useMemo(() => edges.map(e => {
    const isLinked = openId !== null && (e.source === openId || e.target === openId);
    return {
      ...e,
      animated: isLinked,
      style: { stroke: isLinked ? palette.Start[0] : isDark ? "#7a83c9" : "#8f9ccc", strokeWidth: isLinked ? 3 : 2, opacity: openId && !isLinked ? 0.25 : 1 },
      labelStyle: { fill: isDark ? "#dfe3ff" : "#4a4c7a", fontWeight: 500, fontSize: 13, opacity: openId && !isLinked ? 0.25 : 1 },
      labelBgPadding: [6, 4] as [number, number],
      labelBgBorderRadius: 4,
      labelBgStyle: { fill: isDark ? "#14143a" : "#eef4ff" },
    };
  }), [edges, openId, isDark, palette]);

  const colours = useCallback((kind: string) => palette[kind as Kind] ?? palette.Process, [palette]);
  const actions = useMemo(
    () => ({ lessonId: moduleId, openId, loadingId, error, colours, connections, toggle, explain, chats, askingId, ask, preview }),
    [moduleId, openId, loadingId, error, colours, connections, toggle, explain, chats, askingId, ask, preview],
  );

  if (status === "loading") {
    return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Loading graph</p>;
  }
  if (status === "missing") {
    return <p className="text-sm text-muted-foreground">There's no concept graph for this lesson.</p>;
  }

  const addBox = () => {
    const label = window.prompt("What should the box say?")?.trim();
    if (!label) return;
    const lowest = Math.max(...nodes.map(n => n.position.y));
    setNodes(prev => [...prev, {
      id: `added_${Date.now()}`, type: "concept", width: NODE_WIDTH,
      position: { x: nodes[0].position.x + NODE_WIDTH + 60, y: Math.min(lowest, 0) },
      data: { label, kind: "Process", isOwn: true },
    }]);
  };

  const hoveredData = hovered && hovered.id !== openId ? nodes.find(n => n.id === hovered.id)?.data : undefined;
  const hasPages = nodes.some(n => n.data.page);
  const usedKinds = legend.filter(({ kind }) => nodes.some(n => n.data.kind === kind));
  const tool = `flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDark ? "bg-[#26265c] text-white hover:bg-[#34347a]" : "bg-white text-foreground shadow-sm hover:bg-accent"}`;

  return (
    <div className="flex h-full min-h-[560px] flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="font-medium">{hasPages ? "Each box links to a page of your PDF. Open one to ask questions and find videos." : "Open a box to learn about it, ask questions and find videos."}</p>
        <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
          {usedKinds.map(({ kind, label }) => (
            <li key={kind} className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-full border-2" style={{ background: palette[kind][0], borderColor: palette[kind][2] }} />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <div ref={canvasRef} className={`relative min-h-0 flex-1 overflow-hidden rounded-3xl border border-foreground/10 ${isDark ? "bg-[#14143a]" : "bg-[#eef4ff]"}`}>
        <GraphContext.Provider value={actions}>
          <ReactFlow
            nodes={styledNodes}
            edges={styledEdges}
            nodeTypes={nodeTypes}
            colorMode={isDark ? "dark" : "light"}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onInit={showStart}
            onMoveStart={() => setHovered(null)}
            onNodeDragStart={() => setHovered(null)}
            onPaneClick={() => setOpenId(null)}
            nodesFocusable={false}
            panOnScroll
            minZoom={0.2}
            style={{ background: "transparent" }}
            attributionPosition="bottom-right"
          >
            <Controls showInteractive={false} className={openId ? "max-md:!hidden" : ""} />
            <MiniMap<ConceptNodeType>
              nodeColor={n => colours(n.data.kind)[2]}
              maskColor={isDark ? "rgba(20, 20, 58, 0.7)" : "rgba(238, 244, 255, 0.7)"}
              style={{ backgroundColor: isDark ? "#1d1d4b" : "#ffffff", width: 130, height: 130 }}
              className="hidden overflow-hidden rounded-xl xl:block"
            />
            <Background bgColor="transparent" variant={BackgroundVariant.Dots} gap={28} size={2} color={isDark ? "#34347a" : "#c3d2f7"} />
          </ReactFlow>
        </GraphContext.Provider>
        {hovered && hoveredData && (hoveredData.page || hoveredData.explanation) && (
          <div
            role="status"
            style={{ left: hovered.left, width: PREVIEW_WIDTH, ...("top" in hovered ? { top: hovered.top } : { bottom: hovered.bottom }) }}
            className="pointer-events-none absolute z-20 rounded-2xl border border-foreground/15 bg-popover p-4 text-popover-foreground shadow-2xl shadow-foreground/20 animate-in fade-in motion-reduce:animate-none"
          >
            {hoveredData.page && <p className="flex items-center gap-1.5 text-sm font-semibold text-primary"><FileText size={14} /> Page {hoveredData.page} of your PDF</p>}
            {hoveredData.explanation && <p className="mt-1.5 line-clamp-6 text-sm leading-relaxed first:mt-0">{hoveredData.explanation}</p>}
          </div>
        )}
        <div className="absolute right-3 top-3 z-10 flex gap-2">
          <button type="button" onClick={addBox} className={tool}><Plus size={16} /> Add box</button>
          <button type="button" onClick={() => setIsDark(!isDark)} className={tool} aria-label={isDark ? "Use light graph" : "Use dark graph"} title={isDark ? "Use light graph" : "Use dark graph"}>
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProjectFlowchart;
