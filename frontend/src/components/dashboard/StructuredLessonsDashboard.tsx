import { useEffect, useState } from "react";
import { Code2, ListChecks, Loader2, Play, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LessonCover } from "@/components/LessonCover";
import VideoLinkForm from "@/components/VideoLinkForm";
import PdfDrop from "./PdfDrop";
import { api } from "@/lib/api";

export interface Lesson {
  id: string;
  title: string;
  description?: string;
  difficulty?: string;
  category?: string;
  estimated_time_minutes?: number;
  source_video_id?: string;
  created_at?: string;
  content?: { practice_tasks?: unknown[] };
}

/** Lessons on subjects without programming have no coding tasks */
export const hasTasks = (lesson?: Lesson) => lesson?.content?.practice_tasks?.length !== 0;

interface Attempt {
  moduleId: string;
  score: number;
  totalQuestions: number;
}

const categoryOf = (l: Lesson) => l.category || "General";
const factsOf = (l: Lesson) => [categoryOf(l), l.difficulty].filter(Boolean).join(", ");

const CreatePanel = ({ onPdf }: { onPdf: (file: File) => void }) => (
  <section aria-label="Create a lesson" className="grid items-end gap-5 rounded-3xl bg-board/60 p-5 md:p-6 xl:grid-cols-[3fr_2fr] xl:gap-8">
    <VideoLinkForm label="Turn a YouTube video into a lesson" />
    <PdfDrop onPick={onPdf} />
  </section>
);

export default function StructuredLessonsDashboard({ lessons, status, lastLessonId, onOpen, onDelete, onPdf }: {
  lessons: Lesson[];
  status: "loading" | "error" | "ready";
  lastLessonId: string | null;
  onOpen: (id: string, tab?: "learn" | "quiz" | "code") => void;
  onDelete: (lesson: Lesson) => void;
  onPdf: (file: File) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [attempts, setAttempts] = useState<Attempt[]>([]);

  useEffect(() => {
    api("/api/tutorial-modules/quiz/attempts")
      .then(res => res.json())
      .then(data => Array.isArray(data) && setAttempts(data))
      .catch(err => console.error("Failed to load quiz scores", err));
  }, []);

  const bestScore = (id: string) => {
    const scores = attempts
      .filter(a => a.moduleId === id && a.totalQuestions > 0)
      .map(a => Math.round((a.score / a.totalQuestions) * 100));
    return scores.length ? Math.max(...scores) : null;
  };

  if (status === "loading") {
    return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Loading lessons</p>;
  }
  if (status === "error") {
    return <p role="alert" className="text-sm text-destructive">Couldn't load your lessons. Check that the backend is running, then refresh the page.</p>;
  }

  if (lessons.length === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl pt-[8vh]">
        <h1 className="font-display text-5xl font-extrabold leading-[0.95] tracking-tight md:text-7xl">Make your first lesson</h1>
        <div className="mt-10"><CreatePanel onPdf={onPdf} /></div>
      </div>
    );
  }

  const newestFirst = [...lessons].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  const lastOpened = lessons.find(l => l.id === lastLessonId);
  const featured = lastOpened ?? newestFirst[0];
  const featuredScore = bestScore(featured.id);

  const categories = ["All", ...new Set(lessons.map(categoryOf))];
  const activeCategory = categories.includes(category) ? category : "All";
  const query = search.trim().toLowerCase();
  const visible = newestFirst.filter(l =>
    (activeCategory === "All" || categoryOf(l) === activeCategory)
    && `${l.title} ${l.description ?? ""}`.toLowerCase().includes(query));

  return (
    <div className="mx-auto w-full max-w-7xl">
      <section aria-labelledby="featured-title" className="grid items-center overflow-hidden rounded-3xl bg-primary text-primary-foreground lg:grid-cols-[6fr_5fr]">
        <div className="p-6 md:p-10">
          <p className="font-semibold text-highlight">{lastOpened ? "Pick up where you left off" : "Your newest lesson"}</p>
          <h1 id="featured-title" className="mt-3 font-display text-4xl font-extrabold leading-[0.95] tracking-tight [overflow-wrap:anywhere] md:text-6xl">{featured.title}</h1>
          <p className="mt-5 line-clamp-2 max-w-xl text-lg leading-relaxed">{featured.description}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button className="h-12 rounded-full bg-highlight px-7 text-base font-semibold text-highlight-foreground hover:bg-highlight/85" onClick={() => onOpen(featured.id)}><Play className="fill-current" /> {lastOpened ? "Continue" : "Start learning"}</Button>
            <Button className="h-12 rounded-full bg-white px-7 text-base font-semibold text-primary hover:bg-white/90" onClick={() => onOpen(featured.id, "quiz")}>
              {featuredScore === null ? "Take the quiz" : `Beat your ${featuredScore}%`}
            </Button>
          </div>
        </div>
        <div className="p-6 pt-0 lg:p-8 lg:pl-0">
          <div className="aspect-video overflow-hidden rounded-2xl shadow-xl shadow-foreground/30"><LessonCover lesson={featured} large /></div>
        </div>
      </section>

      <div className="mt-6"><CreatePanel onPdf={onPdf} /></div>

      <div className="mt-14 flex flex-col gap-4 md:flex-row md:items-center">
        <h2 className="font-display text-3xl font-extrabold tracking-tight md:mr-4">Your lessons</h2>
        {categories.length > 2 && (
          <div className="flex flex-wrap gap-2">
            {categories.map(c => (
              <button
                key={c}
                type="button"
                aria-pressed={activeCategory === c}
                onClick={() => setCategory(c)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeCategory === c ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-accent"}`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
        <div className="relative md:ml-auto md:w-64">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search lessons" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search lessons" className="h-11 rounded-full border-transparent bg-secondary pl-10" />
        </div>
      </div>

      <ul className="mt-7 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map(lesson => {
          const best = bestScore(lesson.id);
          return (
            // The title button covers the whole card; the other buttons sit above it
            <li key={lesson.id} className="group relative flex flex-col rounded-3xl border border-border bg-card p-3 transition duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 motion-reduce:transform-none">
              <div className="relative aspect-video overflow-hidden rounded-2xl bg-secondary">
                <LessonCover lesson={lesson} className="transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                {lesson.estimated_time_minutes && <span className="absolute bottom-3 right-3 rounded-full bg-card px-2.5 py-1 text-xs font-semibold">{lesson.estimated_time_minutes} min</span>}
                {best !== null && <span className="absolute bottom-3 left-3 rounded-full bg-highlight px-2.5 py-1 text-xs font-semibold text-highlight-foreground">Best score {best}%</span>}
              </div>
              <div className="flex flex-1 flex-col p-2 pt-4">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold leading-snug">
                    <button type="button" onClick={() => onOpen(lesson.id)} className="text-left after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
                      {lesson.title}
                    </button>
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">{factsOf(lesson)}</p>
                </div>
                <div className="relative mt-4 flex w-fit items-center gap-2 self-stretch">
                  {[
                    { label: "Quiz", icon: ListChecks, onClick: () => onOpen(lesson.id, "quiz"), show: true, look: "bg-highlight/50 px-4 hover:bg-highlight" },
                    { label: "Code", icon: Code2, onClick: () => onOpen(lesson.id, "code"), show: hasTasks(lesson), look: "bg-code/35 px-4 hover:bg-code" },
                    { label: "Delete", icon: Trash2, onClick: () => onDelete(lesson), show: true, look: "px-2.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" },
                  ].filter(a => a.show).map(({ label, icon: Icon, onClick, look }) => (
                    <button key={label} type="button" onClick={onClick} title={label} aria-label={`${label}: ${lesson.title}`} className={`flex h-10 items-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${look}`}>
                      <Icon size={16} /> {label !== "Delete" && label}
                    </button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && <p className="py-8 text-sm text-muted-foreground">No lessons match your search.</p>}
    </div>
  );
}
