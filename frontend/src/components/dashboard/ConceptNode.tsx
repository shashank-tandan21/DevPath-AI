import { createContext, useContext, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ArrowDownRight, ArrowUpLeft, ChevronDown, FileText, Loader2, Send } from "lucide-react";
import { pdfPageUrl, type ChatMessage } from "@/lib/askLesson";
import AiAnswer from "./AiAnswer";
import VideoSuggestions from "./VideoSuggestions";

export interface Subtopic {
  label: string;
  explanation: string;
}

export type ConceptData = {
  label: string;
  kind: string;
  explanation?: string;
  subtopics?: Subtopic[];
  /** Where the lesson's PDF covers this, and the words that matched */
  page?: number;
  passage?: string;
  /** Boxes the person added themselves aren't saved, so the backend can't explain them */
  isOwn?: boolean;
};
export type ConceptNodeType = Node<ConceptData, "concept">;

export interface Connection {
  id: string;
  label: string;
  direction: "before" | "after";
}

interface GraphActions {
  lessonId: string;
  openId: string | null;
  loadingId: string | null;
  error: string | null;
  colours: (kind: string) => [background: string, text: string, border: string];
  connections: Connection[];
  toggle: (id: string) => void;
  explain: (id: string) => void;
  /** Questions asked in each box, kept while the graph is open */
  chats: Record<string, ChatMessage[]>;
  askingId: string | null;
  ask: (id: string, question: string) => void;
  /** Shows or hides the small card with a box's page and description */
  preview: (id: string | null, box?: HTMLElement) => void;
}
export const GraphContext = createContext<GraphActions | null>(null);

const SubtopicItem = ({ topic, lessonId }: { topic: Subtopic; lessonId: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li className="overflow-hidden rounded-xl bg-foreground/5">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {topic.label}
        <ChevronDown size={16} className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && (
        <div className="space-y-3 px-3 pb-3">
          <p className="text-sm leading-relaxed text-foreground/85">{topic.explanation}</p>
          <VideoSuggestions lessonId={lessonId} concept={topic.label} />
        </div>
      )}
    </li>
  );
};

/** Lets the learner ask the AI about one concept, starting with a simpler explanation. */
const AskAboutConcept = ({ id, label }: { id: string; label: string }) => {
  const [text, setText] = useState("");
  const graph = useContext(GraphContext);
  if (!graph) return null;
  const messages = graph.chats[id] ?? [];
  const isAsking = graph.askingId === id;
  const isBusy = graph.askingId !== null;

  return (
    <section aria-label={`Ask about ${label}`} className="space-y-3">
      {messages.length > 0 && (
        <div aria-live="polite" className="space-y-3">
          {messages.map((message, i) => message.role === "user" ? (
            <p key={i} className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-md bg-primary px-3 py-2 text-sm text-primary-foreground [overflow-wrap:anywhere]">{message.content}</p>
          ) : (
            <AiAnswer key={i} message={message} lessonId={graph.lessonId} className="prose-sm" />
          ))}
        </div>
      )}
      {isAsking && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Thinking</p>}
      <button type="button" disabled={isBusy} onClick={() => graph.ask(id, messages.length ? "Explain that even more simply." : "Explain this more simply.")} className="w-full rounded-xl bg-highlight px-4 py-2.5 text-sm font-semibold text-highlight-foreground transition-colors hover:bg-highlight/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
        {messages.length ? "Explain it even more simply" : "Explain it more simply"}
      </button>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!text.trim() || isBusy) return;
          graph.ask(id, text.trim());
          setText("");
        }}
        className="flex gap-2"
      >
        <input aria-label={`Ask a question about ${label}`} value={text} onChange={e => setText(e.target.value)} placeholder="Ask about this part" className="h-10 min-w-0 flex-1 rounded-xl bg-foreground/10 px-3 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm" />
        <button type="submit" aria-label="Send" disabled={!text.trim() || isBusy} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
          <Send size={15} />
        </button>
      </form>
    </section>
  );
};

/** One box in the concept graph. It opens in place into an explanation, subtopics, linked concepts and videos. */
const ConceptNode = ({ id, data }: NodeProps<ConceptNodeType>) => {
  const graph = useContext(GraphContext);
  if (!graph) return null;
  const isOpen = graph.openId === id;
  const isLoading = graph.loadingId === id;
  const [background, color, borderColor] = graph.colours(data.kind);
  const canBreakDown = !data.isOwn && !data.subtopics && !isLoading;

  return (
    <>
      <Handle type="target" position={Position.Top} />
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => graph.toggle(id)}
        onPointerEnter={e => { if (e.pointerType === "mouse") graph.preview(id, e.currentTarget); }}
        onPointerLeave={() => graph.preview(null)}
        onFocus={e => { if (e.currentTarget.matches(":focus-visible")) graph.preview(id, e.currentTarget); }}
        onBlur={() => graph.preview(null)}
        style={{ background, color, borderColor }}
        className={`flex w-full items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3.5 text-left text-[17px] font-semibold leading-tight transition-shadow hover:shadow-[0_0_0_4px_hsl(var(--primary)/0.25)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring ${isOpen ? "shadow-[0_0_0_4px_hsl(var(--primary)/0.45)]" : ""}`}
      >
        {data.label}
        <ChevronDown size={18} className={`shrink-0 opacity-70 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      <Handle type="source" position={Position.Bottom} />

      {isOpen && (
        <div className="nodrag nopan nowheel absolute left-1/2 top-full mt-3 max-h-[min(58dvh,30rem)] w-[340px] -translate-x-1/2 cursor-auto select-text space-y-5 overflow-y-auto rounded-2xl border border-foreground/15 bg-popover p-4 text-popover-foreground shadow-2xl shadow-foreground/20 animate-in fade-in slide-in-from-top-2 motion-reduce:animate-none">
          {data.explanation && <p className="leading-relaxed">{data.explanation}</p>}
          {data.page && (
            <figure className="rounded-xl bg-foreground/5 p-3">
              {data.passage && <blockquote className="line-clamp-4 text-sm leading-relaxed text-foreground/85">{data.passage}</blockquote>}
              <figcaption className="mt-2">
                <a href={pdfPageUrl(graph.lessonId, data.page)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <FileText size={14} /> Open page {data.page} of your PDF
                </a>
              </figcaption>
            </figure>
          )}
          {!data.isOwn && data.explanation && <AskAboutConcept id={id} label={data.label} />}
          {isLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Writing an explanation</p>}
          {canBreakDown && (
            <div>
              {graph.error && <p role="alert" className="mb-2 text-sm leading-relaxed text-destructive">{graph.error}</p>}
              <button type="button" onClick={() => graph.explain(id)} className="w-full rounded-xl bg-foreground/10 px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {graph.error ? "Try again" : data.explanation ? "Break it into smaller topics" : "Explain this"}
              </button>
            </div>
          )}
          {data.subtopics && data.subtopics.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-muted-foreground">Inside this concept</h3>
              <ul className="mt-2 space-y-1.5">{data.subtopics.map(t => <SubtopicItem key={t.label} topic={t} lessonId={graph.lessonId} />)}</ul>
            </section>
          )}
          {graph.connections.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-muted-foreground">Connected to</h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {graph.connections.map(c => (
                  <li key={`${c.direction}-${c.id}`}>
                    <button type="button" onClick={() => graph.toggle(c.id)} title={c.direction === "before" ? "Learn this first" : "This comes next"} className="flex items-center gap-1.5 rounded-full border border-foreground/20 px-3 py-1.5 text-left text-sm transition-colors hover:bg-foreground hover:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {c.direction === "before" ? <ArrowUpLeft size={14} aria-label="Before:" /> : <ArrowDownRight size={14} aria-label="Next:" />}
                      {c.label}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <VideoSuggestions lessonId={graph.lessonId} concept={data.label} />
        </div>
      )}
    </>
  );
};

export default ConceptNode;
