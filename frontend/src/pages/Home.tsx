import { useState, useEffect } from "react";
import { BookOpen, Code2, FileText, LayoutDashboard, ListChecks, LogOut, Menu, MessageSquare, MoreHorizontal, Network, Plus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { User } from "@/lib/useSession";
import { LessonCover } from "@/components/LessonCover";
import NewLesson from "@/components/dashboard/NewLesson";
import TutorialModules from "@/components/dashboard/TutorialModules";
import StructuredLessonsDashboard, { hasTasks, type Lesson } from "@/components/dashboard/StructuredLessonsDashboard";
import QuizView from "@/components/dashboard/QuizView";
import GuidedCodingView from "@/components/dashboard/GuidedCodingView";
import ProjectFlowchart from "@/components/dashboard/ProjectFlowchart";
import { api } from "@/lib/api";

type LessonTab = "learn" | "quiz" | "code" | "graph" | "ask";
type Pane = "video" | "quiz" | "code" | "graph";

const lessonTabs: { id: LessonTab; label: string; icon: typeof BookOpen; active: string; glow: string }[] = [
  { id: "learn", label: "Learn", icon: BookOpen, active: "bg-primary text-primary-foreground", glow: "from-primary/20" },
  { id: "quiz", label: "Quiz", icon: ListChecks, active: "bg-highlight", glow: "from-highlight/50" },
  { id: "code", label: "Code", icon: Code2, active: "bg-code", glow: "from-code/40" },
  { id: "graph", label: "Graph", icon: Network, active: "bg-graph", glow: "from-graph/45" },
  { id: "ask", label: "Ask AI", icon: MessageSquare, active: "bg-ask", glow: "from-ask/45" },
];

// Learn and Ask AI share one pane so the video and chat history carry over between them
const paneFor = (tab: LessonTab): Pane => (tab === "learn" || tab === "ask" ? "video" : tab);

const LessonView = ({ lessonId, lesson, tab, onTabChange }: {
  lessonId: string;
  /** Undefined until the lesson list has loaded */
  lesson?: Lesson;
  tab: LessonTab;
  onTabChange: (tab: LessonTab) => void;
}) => {
  const pane = paneFor(tab);
  const tabs = lessonTabs.filter(t => t.id !== "code" || hasTasks(lesson));
  // Opened panes stay mounted so switching tabs keeps typed code and quiz answers
  const [opened, setOpened] = useState<Pane[]>([pane]);

  useEffect(() => {
    setOpened(prev => (prev.includes(pane) ? prev : [...prev, pane]));
  }, [pane]);

  const renderPane = (p: Pane) => {
    switch (p) {
      case "quiz":
        return <QuizView moduleId={lessonId} onBack={() => onTabChange("learn")} />;
      case "code":
        return <GuidedCodingView moduleId={lessonId} />;
      case "graph":
        return <ProjectFlowchart moduleId={lessonId} />;
      default:
        return <TutorialModules initialModuleId={lessonId} initialTab={tab === "ask" ? "chat" : "summary"} />;
    }
  };

  return (
    <div className="relative isolate flex h-full flex-col">
      <div aria-hidden="true" className={`absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b to-transparent ${lessonTabs.find(t => t.id === tab)?.glow}`} />
      <header className="flex shrink-0 flex-col gap-3 px-4 pt-4 md:px-8 md:pt-6 xl:flex-row xl:items-center xl:justify-between">
        <h1 className="min-w-0 truncate font-display text-2xl font-extrabold tracking-tight md:text-3xl">{lesson?.title ?? "Lesson"}</h1>
        <nav aria-label="Lesson sections" className="flex shrink-0 self-stretch rounded-full bg-card p-1 shadow-sm sm:self-start xl:self-auto">
          {tabs.map(({ id, label, icon: Icon, active }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => onTabChange(id)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-2 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4 ${tab === id
                ? active
                : "text-foreground/75 hover:text-foreground"
                }`}
            >
              <Icon size={16} className="hidden sm:block" />
              {label}
            </button>
          ))}
        </nav>
      </header>
      {opened.map(p => (
        <div key={p} className={p === pane ? "min-h-0 flex-1 overflow-y-auto p-4 md:p-8" : "hidden"}>
          {renderPane(p)}
        </div>
      ))}
    </div>
  );
};

const LessonItem = ({ lesson, isActive, onOpen, onRename, onDelete }: {
  lesson: Lesson;
  isActive: boolean;
  onOpen: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    const commit = () => {
      onRename(draft.trim());
      setDraft(null);
    };
    return (
      <input
        autoFocus
        aria-label="Lesson name"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
    );
  }

  return (
    <div className={`flex items-center rounded-xl transition-colors ${isActive ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"}`}>
      <button
        type="button"
        onClick={onOpen}
        title={lesson.title}
        aria-current={isActive ? "page" : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="h-9 w-14 shrink-0 overflow-hidden rounded-lg bg-secondary">
          {lesson.source_video_id ? <LessonCover lesson={lesson} /> : <FileText className="mx-auto h-full w-5 text-primary" />}
        </span>
        <span className="truncate">{lesson.title}</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Options for ${lesson.title}`}
          className="mr-1 rounded p-1.5 hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal size={16} />
        </DropdownMenuTrigger>
        {/* Keep focus on the rename field instead of returning it to the menu button */}
        <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuItem onSelect={() => setDraft(lesson.title)}>Rename</DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete} className="text-destructive">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

const LAST_LESSON_KEY = "devpath:last-lesson";

const Home = ({ user }: { user: User | null }) => {
  const navigate = useNavigate();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  // The address holds what's open, so refresh, links and the Back button all work
  const [params, setParams] = useSearchParams();
  const lessonId = params.get("lesson");
  const newUrl = params.get("new");
  const view = lessonId ? "lesson" : newUrl !== null ? "new" : "dashboard";
  const tab = lessonTabs.find(t => t.id === params.get("tab"))?.id ?? "learn";
  const [menuOpen, setMenuOpen] = useState(false);
  const [pdf, setPdf] = useState<File | null>(null); // chosen on the dashboard, used on the New lesson page
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");

  const fetchLessons = async () => {
    try {
      const response = await api('/api/tutorial-modules');
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      setLessons(await response.json());
      setStatus("ready");
    } catch (err) {
      console.error('Failed to fetch lessons', err);
      setStatus("error");
    }
  };

  useEffect(() => {
    fetchLessons();
  }, []);

  useEffect(() => {
    if (lessonId) localStorage.setItem(LAST_LESSON_KEY, lessonId);
  }, [lessonId]);

  const go = (next: Record<string, string>) => {
    setParams(next);
    setMenuOpen(false);
  };

  const startNew = (file: File | null = null) => {
    setPdf(file);
    go({ new: "" });
  };

  const openLesson = (id: string, nextTab: LessonTab = "learn") => go({ lesson: id, tab: nextTab });

  const renameLesson = async (id: string, title: string) => {
    const old = lessons.find(l => l.id === id)?.title;
    if (!title || !old || title === old) return;
    const show = (name: string) => setLessons(prev => prev.map(l => (l.id === id ? { ...l, title: name } : l)));
    show(title);
    try {
      const res = await api(`/api/tutorial-modules/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
      if (!res.ok) throw new Error(`Rename failed (${res.status})`);
    } catch (err) {
      console.error(err);
      show(old);
      alert("Could not rename the lesson. Please try again.");
    }
  };

  const logOut = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error(`Log out failed (${res.status})`);
      localStorage.removeItem(LAST_LESSON_KEY);
      navigate("/");
    } catch (err) {
      console.error(err);
      alert("Could not log you out. Please try again.");
    }
  };

  const deleteLesson = async (lesson: Lesson) => {
    if (!window.confirm(`Are you sure you want to delete "${lesson.title}"?`)) return;
    try {
      const res = await api(`/api/tutorial-modules/${lesson.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Delete failed (${res.status})`);
      setLessons(prev => prev.filter(l => l.id !== lesson.id));
      if (view === "lesson" && lessonId === lesson.id) go({});
    } catch (err) {
      console.error(err);
      alert("Could not delete the lesson. Please try again.");
    }
  };

  const brand = (
    <button type="button" onClick={() => navigate("/")} className="font-display text-xl font-extrabold tracking-tight">
      DevPath AI
    </button>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-20 shrink-0 items-center px-6">{brand}</div>
      <div className="space-y-1 px-3">
        <button
          type="button"
          onClick={() => go({})}
          aria-current={view === "dashboard" ? "page" : undefined}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${view === "dashboard" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"}`}
        >
          <LayoutDashboard size={18} /> Dashboard
        </button>
      </div>
      <div className="mt-6 flex min-h-0 flex-1 flex-col px-3">
        <h2 className="px-3 pb-2 text-sm font-semibold text-muted-foreground">Lessons</h2>
        <div className="min-h-0 space-y-0.5 overflow-y-auto">
          {lessons.map(lesson => (
            <LessonItem
              key={lesson.id}
              lesson={lesson}
              isActive={view === "lesson" && lessonId === lesson.id}
              onOpen={() => openLesson(lesson.id)}
              onRename={(title) => renameLesson(lesson.id, title)}
              onDelete={() => deleteLesson(lesson)}
            />
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => startNew()} className="mt-3 h-11 w-full shrink-0 rounded-full border-none bg-highlight font-semibold hover:bg-highlight/80 hover:text-foreground">
          <Plus size={16} /> New lesson
        </Button>
      </div>
      {user && (
        <div className="flex items-center gap-3 p-3 pl-5">
          {user.picture
            ? <img src={user.picture} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full" />
            : <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">{user.name.charAt(0)}</span>}
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-muted-foreground" title={user.email}>{user.email}</p>
          </div>
          <button type="button" onClick={logOut} aria-label="Log out" title="Log out" className="shrink-0 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <LogOut size={18} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground lg:flex-row">
      <aside className="hidden w-72 shrink-0 lg:block">{sidebar}</aside>

      <div className="flex h-14 shrink-0 items-center gap-2 px-3 lg:hidden">
        <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setMenuOpen(true)} className="hover:bg-secondary hover:text-foreground">
          <Menu size={20} />
        </Button>
        {brand}
      </div>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 border-none bg-background p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Dashboard and lessons</SheetDescription>
          {sidebar}
        </SheetContent>
      </Sheet>

      <main className="min-h-0 min-w-0 flex-1 overflow-hidden bg-card lg:my-2 lg:mr-2 lg:rounded-3xl lg:border lg:border-border">
        {view === "lesson" && lessonId ? (
          <LessonView
            key={lessonId}
            lessonId={lessonId}
            lesson={lessons.find(l => l.id === lessonId)}
            tab={tab}
            onTabChange={(next) => openLesson(lessonId, next)}
          />
        ) : (
          <div className="h-full overflow-y-auto p-4 md:p-8">
            {view === "new" ? (
              <NewLesson
                key={newUrl}
                initialUrl={newUrl ?? ""}
                initialFile={newUrl ? null : pdf}
                onCreated={(id, stillHere) => {
                  fetchLessons();
                  if (stillHere) openLesson(id);
                }}
              />
            ) : (
              <StructuredLessonsDashboard
                lessons={lessons}
                status={status}
                lastLessonId={localStorage.getItem(LAST_LESSON_KEY)}
                onOpen={openLesson}
                onDelete={deleteLesson}
                onPdf={startNew}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default Home;
