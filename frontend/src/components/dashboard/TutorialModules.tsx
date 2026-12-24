import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Maximize2, Minimize2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { askLesson, type ChatMessage } from "@/lib/askLesson";
import ChatPanel from "./ChatPanel";
import { api } from "@/lib/api";

// What the learner should know when the lesson agent couldn't get a part past its own checks
const unfinishedNotes: Record<string, string> = {
  summary: "Some of this summary may be wrong, so check it against the original.",
  quiz: "Quiz questions that failed our checks were left out.",
  tasks: "Some coding tasks may not work as described.",
  graph: "There's no concept graph, because it didn't pass our checks.",
};

interface LessonContent {
  url: string;
  /** Missing for lessons made from a PDF */
  videoId?: string;
  pagesRead?: number;
  pagesTotal?: number;
  summary: string;
  objectives: string[];
  concepts: string[];
  fromDescriptionOnly: boolean;
  unfinishedParts: string[];
}

/** The Learn and Ask AI tabs. They share one video or PDF, so it keeps its place between them. */
const TutorialModules = ({ initialModuleId, initialTab }: { initialModuleId: string; initialTab: "summary" | "chat" }) => {
  const [lesson, setLesson] = useState<LessonContent | null>(null);
  const [failed, setFailed] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isChatting, setIsChatting] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [headings, setHeadings] = useState<string[]>([]);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api(`/api/tutorial-modules/${initialModuleId}`)
      .then(res => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then(module => {
        const content = module.content ?? {};
        const fromDescriptionOnly = module.transcript_source === "description" || content.transcript_text === "[TRANSCRIPT UNAVAILABLE]";
        setLesson({
          url: module.source_url || `https://www.youtube.com/watch?v=${module.source_video_id}`,
          videoId: module.source_video_id,
          pagesRead: module.pages_read,
          pagesTotal: module.pages_total,
          // The page already shows the lesson title, so drop a title line at the top of the summary
          summary: (content.raw_markdown || "").replace(/^\s*# [^\n]*\n/, ""),
          objectives: content.learning_objectives || [],
          concepts: content.key_concepts || [],
          fromDescriptionOnly,
          unfinishedParts: module.unfinished_parts || [],
        });
        const greeting = fromDescriptionOnly
          ? "I couldn't get this video's transcript, so I only know its title. I can still help with the topic."
          : module.source_video_id ? "Ask me anything about this video. I've read its transcript." : "Ask me anything about this PDF. I've read it.";
        setMessages([{ role: "ai", content: greeting }, ...(module.chats?.lesson ?? [])]);
      })
      .catch(err => {
        console.error("Error loading lesson:", err);
        setFailed(true);
      });
  }, [initialModuleId]);

  const headingEls = () => Array.from(summaryRef.current?.querySelectorAll("h1, h2") ?? []);

  useEffect(() => {
    setHeadings(headingEls().map(h => h.textContent ?? ""));
  }, [lesson, initialTab]);

  const ask = async (question: string) => {
    if (!lesson) return;
    setMessages(prev => [...prev, { role: "user", content: question }]);
    setIsChatting(true);
    const answer = await askLesson(initialModuleId, question, messages);
    setMessages(prev => [...prev, answer]);
    setIsChatting(false);
  };

  if (failed) {
    return <p role="alert" className="text-sm text-destructive">Couldn't load this lesson. Check that the backend is running, then refresh the page.</p>;
  }
  if (!lesson) {
    return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Loading lesson</p>;
  }

  const isChat = initialTab === "chat";
  const kind = lesson.videoId ? "video" : "PDF";
  const pdfUrl = `/api/tutorial-modules/${initialModuleId}/pdf`;

  return (
    <div className={`mx-auto grid w-full max-w-7xl gap-6 lg:items-start lg:gap-8 ${isChat ? "lg:grid-cols-2" : "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"}`}>
      {lesson.videoId ? (
        <div className="aspect-video w-full overflow-hidden rounded-3xl bg-black shadow-2xl shadow-foreground/20">
          <iframe
            className="h-full w-full"
            src={`https://www.youtube.com/embed/${lesson.videoId}`}
            title="Lesson video"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : (
        <div>
          {/* Phones can't show a PDF inside a page, so they only get the link */}
          <iframe src={`${pdfUrl}#navpanes=0&view=FitH`} title="Lesson PDF" className={`hidden w-full rounded-3xl bg-card md:block ${isChat ? "h-[calc(100dvh-14rem)]" : "h-[60dvh]"}`} />
          <a href={pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-foreground/10 px-5 py-3 text-sm font-semibold transition-colors hover:bg-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:mt-3">
            <FileText size={16} /> Open the PDF in a new tab
          </a>
        </div>
      )}

      {isChat ? (
        <ChatPanel
          title={`Ask about this ${kind}`}
          lessonId={initialModuleId}
          messages={messages}
          isBusy={isChatting}
          onSend={ask}
          placeholder={`Ask a question about this ${kind}`}
          suggestions={["Sum this up in three points", ...lesson.concepts.slice(0, 2).map(c => `Explain "${c}" simply`), "Ask me a question to test me"]}
          className={isMaximized ? "fixed inset-2 z-40 md:inset-4 lg:left-[304px]" : "h-[65dvh] lg:h-[calc(100dvh-12rem)]"}
          action={
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => setIsMaximized(!isMaximized)}
              aria-label={isMaximized ? "Exit full screen" : "Full screen"}
              title={isMaximized ? "Exit full screen" : "Full screen"}
            >
              {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </Button>
          }
        />
      ) : (
        <>
          {lesson.objectives.length > 0 && (
            <section className="rounded-3xl border border-foreground/10 bg-card/70 p-7 backdrop-blur">
              <h2 className="font-display text-2xl font-extrabold tracking-tight">What you'll learn</h2>
              <ul className="mt-4 list-disc space-y-3 pl-5 leading-snug text-foreground/85 marker:text-primary">
                {lesson.objectives.map(o => <li key={o}>{o}</li>)}
              </ul>
            </section>
          )}

          <div className="min-w-0 lg:col-start-1">
            {lesson.fromDescriptionOnly && (
              <p className="mb-6 rounded-2xl bg-highlight px-5 py-4 font-medium leading-relaxed text-highlight-foreground">
                This video's transcript wasn't available, so this lesson is based only on its title and description. Check it against the video.
              </p>
            )}
            {lesson.pagesRead !== undefined && lesson.pagesTotal !== undefined && lesson.pagesRead < lesson.pagesTotal && (
              <p className="mb-6 rounded-2xl border border-highlight bg-highlight/25 px-5 py-4 leading-relaxed">
                This PDF is long, so the lesson covers only pages 1 to {lesson.pagesRead} of {lesson.pagesTotal}. Ask AI can still answer from every page.
              </p>
            )}
            {lesson.unfinishedParts.length > 0 && (
              <div className="mb-6 rounded-2xl border border-highlight bg-highlight/25 px-5 py-4 leading-relaxed">
                {lesson.unfinishedParts.map(part => <p key={part}>{unfinishedNotes[part]}</p>)}
              </div>
            )}
            {lesson.summary ? (
              <div
                ref={summaryRef}
                className="prose text-foreground max-w-[68ch] prose-headings:scroll-mt-4 prose-headings:font-display prose-headings:font-extrabold prose-headings:tracking-tight prose-headings:text-foreground prose-h1:text-3xl prose-h2:mt-12 prose-h2:text-3xl prose-h3:text-xl prose-a:text-primary prose-strong:text-foreground prose-li:marker:text-primary prose-pre:rounded-2xl prose-pre:bg-foreground md:prose-lg md:prose-h1:text-4xl md:prose-h2:text-4xl md:prose-h3:text-2xl [&>:first-child]:mt-0"
              >
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{lesson.summary}</ReactMarkdown>
              </div>
            ) : (
              <p className="text-muted-foreground">
                This lesson has no summary. {lesson.videoId && <Link className="text-primary underline" to={`/home?new=${encodeURIComponent(lesson.url)}`}>Create it again from the video</Link>}
              </p>
            )}
          </div>

          {headings.length > 2 && (
            <nav aria-label="In this summary" className="hidden lg:sticky lg:top-0 lg:block">
              <h2 className="font-semibold">In this summary</h2>
              <ul className="mt-3 max-h-[70dvh] space-y-1 overflow-y-auto">
                {headings.map((h, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => headingEls()[i]?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      className="w-full rounded-md py-1.5 text-left text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {h}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </>
      )}
    </div>
  );
};

export default TutorialModules;
