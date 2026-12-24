import { useEffect, useRef, useState } from "react";
import { Check, FileText, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createLesson, type AnalysisStep, type LessonPart } from "@/lib/createLesson";
import { extractVideoId } from "@/lib/youtube";
import PdfDrop from "./PdfDrop";

const partNames: Record<LessonPart, string> = { summary: "Summary", quiz: "Quiz", tasks: "Coding tasks", graph: "Graph" };

const NewLesson = ({ initialUrl, initialFile, onCreated }: {
  initialUrl: string;
  initialFile: File | null;
  /** `stillHere` is false when the person has moved to another page while waiting */
  onCreated: (id: string, stillHere: boolean) => void;
}) => {
  const [url, setUrl] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(initialFile);
  const [step, setStep] = useState<AnalysisStep | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [usedAudio, setUsedAudio] = useState(false);
  const [writing, setWriting] = useState<LessonPart[]>([]);
  const [written, setWritten] = useState<LessonPart[]>([]);
  const [fixing, setFixing] = useState<LessonPart[]>([]);
  const [error, setError] = useState<string | null>(null);
  const hereRef = useRef(true);
  const videoId = extractVideoId(url);
  const source = file ?? (videoId ? url.trim() : null);
  const isWorking = step !== null;

  useEffect(() => {
    hereRef.current = true;
    return () => { hereRef.current = false; };
  }, []);

  useEffect(() => {
    if (!isWorking) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isWorking]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!source || isWorking) return;
    setError(null);
    setUsedAudio(false);
    setWritten([]);
    setFixing([]);
    setStep(file ? "reading" : "captions");
    try {
      const id = await createLesson(source, progress => {
        if (progress.step === "written") {
          setWritten(prev => [...prev, progress.part]);
          return;
        }
        setStep(progress.step);
        if (progress.step === "audio") setUsedAudio(true);
        if (progress.step === "writing") setWriting(progress.parts);
        if (progress.step === "fixing") setFixing(progress.parts);
      });
      onCreated(id, hereRef.current);
    } catch (err) {
      console.error(err);
      setError(err instanceof TypeError ? "Couldn't reach the backend. Check that it's running, then try again." : (err as Error).message);
      setStep(null);
    }
  };

  const steps: { id: AnalysisStep; label: string }[] = [
    file ? { id: "reading", label: "Read the PDF" } : { id: "captions", label: "Get the transcript" },
    ...(usedAudio ? [{ id: "audio" as const, label: "No captions found, so listen to the audio" }] : []),
    { id: "planning", label: "Plan what to teach" },
    { id: "writing", label: "Write the lesson" },
    { id: "checking", label: `Check it against the ${file ? "PDF" : "video"}` },
    // Only shown when the check finds something, which it often does
    ...(fixing.length ? [{ id: "fixing" as const, label: "Fix what the check found" }] : []),
    { id: "saving", label: "Save the lesson" },
  ];
  const current = steps.findIndex(s => s.id === step);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <h1 className="font-display text-5xl font-extrabold tracking-tight md:text-7xl">New lesson</h1>

      <div className="mt-8 grid gap-8 md:mt-12 lg:grid-cols-[3fr_2fr] lg:gap-12">
        <div className={`aspect-video overflow-hidden rounded-3xl bg-secondary ${file || videoId ? "" : "hidden lg:block"}`}>
          {file ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 bg-board p-6 text-center">
              <FileText size={56} className="text-primary" />
              <p className="font-display text-2xl font-extrabold tracking-tight [overflow-wrap:anywhere] md:text-3xl">{file.name}</p>
            </div>
          ) : videoId ? (
            <iframe
              className="h-full w-full"
              src={`https://www.youtube.com/embed/${videoId}`}
              title="Video preview"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <p className="flex h-full items-center justify-center p-6 text-center text-muted-foreground">Your video or PDF will show up here.</p>
          )}
        </div>

        {isWorking ? (
          <div role="status">
            <h2 className="font-display text-2xl font-extrabold tracking-tight">Creating your lesson</h2>
            <ol className="mt-6 space-y-5">
              {steps.map(({ id, label }, i) => (
                <li key={id} aria-current={i === current ? "step" : undefined} className={`flex items-start gap-4 text-lg ${i > current ? "text-muted-foreground" : ""}`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 ${i < current ? "border-success bg-success text-white" : i === current ? "border-primary text-primary" : "border-input"}`}>
                    {i < current ? <Check size={18} aria-label="Done" /> : i === current && <Loader2 size={18} className="animate-spin" />}
                  </span>
                  <div className="pt-1">
                    <span className={i === current ? "font-semibold" : ""}>{label}</span>
                    {i === current && (id === "writing" || id === "fixing") && (
                      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-base">
                        {(id === "writing" ? writing : fixing).map(part => {
                          const isDone = id === "writing" && written.includes(part);
                          return (
                            <li key={part} className={`flex items-center gap-1.5 ${isDone ? "" : "text-muted-foreground"}`}>
                              {isDone && <Check size={16} className="text-success" aria-label="Done" />}
                              {partNames[part]}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-muted-foreground">
              <span aria-hidden="true">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} so far. </span>
              You can open another lesson while you wait.
            </p>
          </div>
        ) : (
          <form onSubmit={create}>
            {file ? (
              <div className="flex items-center gap-3 rounded-2xl bg-foreground/10 py-3 pl-5 pr-3">
                <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
                <button type="button" aria-label="Remove the PDF" onClick={() => { setFile(null); setError(null); }} className="rounded-full p-2 hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
              </div>
            ) : (
              <>
            <label htmlFor="lesson-url" className="block font-semibold">YouTube link</label>
            <Input id="lesson-url" className="mt-2 h-12 rounded-full border-input bg-card px-5" placeholder="https://youtube.com/watch?v=..." value={url} onChange={e => { setUrl(e.target.value); setError(null); }} />
            {url && !videoId && <p className="mt-2 text-sm text-destructive">That doesn't look like a YouTube video link.</p>}
            <p className="my-4 text-sm text-muted-foreground">or</p>
            <PdfDrop onPick={picked => { setFile(picked); setError(null); }} />
              </>
            )}
            <p className="mt-5 leading-relaxed text-muted-foreground">You'll get an explanation to read, a quiz and a graph of how the ideas connect. Programming lessons also get coding tasks.</p>
            <Button type="submit" disabled={!source} className="mt-6 h-12 w-full rounded-full text-base font-semibold sm:w-auto sm:px-8">Create lesson</Button>
            {error && <p role="alert" className="mt-5 rounded-2xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
};

export default NewLesson;
