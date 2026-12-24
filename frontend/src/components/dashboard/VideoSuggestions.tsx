import { useState } from "react";
import { Loader2, Youtube } from "lucide-react";
import { api } from "@/lib/api";

interface Suggestion {
  id: string;
  title: string;
  channel: string;
  minutes: number;
  views: number;
}

type Language = "hindi" | "english";
const languages: { id: Language; label: string }[] = [
  { id: "hindi", label: "Hindi / Hinglish" },
  { id: "english", label: "English" },
];

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** Finds YouTube videos that teach one concept, once asked to. */
const VideoSuggestions = ({ lessonId, concept }: { lessonId: string; concept: string }) => {
  const [state, setState] = useState<"idle" | "loading" | "failed" | "ready">("idle");
  const [videos, setVideos] = useState<Record<Language, Suggestion[]>>({ hindi: [], english: [] });
  const [language, setLanguage] = useState<Language>("hindi");

  const search = async () => {
    setState("loading");
    try {
      const res = await api(`/api/tutorial-modules/${lessonId}/videos?concept=${encodeURIComponent(concept)}`);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const found: Record<Language, Suggestion[]> = await res.json();
      setVideos(found);
      if (!found.hindi.length && found.english.length) setLanguage("english");
      setState("ready");
    } catch (err) {
      console.error("Failed to find videos", err);
      setState("failed");
    }
  };

  if (state !== "ready") {
    return (
      <div>
        <button type="button" onClick={search} disabled={state === "loading"} className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground/10 px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {state === "loading" ? <Loader2 size={16} className="animate-spin" /> : <Youtube size={16} />}
          {state === "loading" ? "Searching YouTube" : "Find videos on this"}
        </button>
        {state === "failed" && <p role="alert" className="mt-2 text-sm text-destructive">Couldn't search YouTube. Try again in a moment.</p>}
      </div>
    );
  }

  return (
    <div>
      <div role="group" aria-label="Video language" className="flex rounded-xl bg-foreground/10 p-1">
        {languages.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={language === id} onClick={() => setLanguage(id)} className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${language === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-2 space-y-1">
        {videos[language].map(v => (
          <li key={v.id}>
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="flex gap-3 rounded-xl p-2 transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" className="aspect-video w-24 shrink-0 self-start rounded-md object-cover" />
              <span className="min-w-0">
                <span className="line-clamp-2 text-sm font-medium leading-snug">{v.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{v.channel}, {v.minutes} min, {compact.format(v.views)} views</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {videos[language].length === 0 && <p className="mt-3 text-sm text-muted-foreground">No good match in this language.</p>}
    </div>
  );
};

export default VideoSuggestions;
