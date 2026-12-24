import { api } from "./api";

export type AnalysisStep = "captions" | "audio" | "reading" | "planning" | "writing" | "checking" | "fixing" | "saving";
export type LessonPart = "summary" | "quiz" | "tasks" | "graph";

/** "written" marks one part as finished while the others are still being written. */
export type AnalysisProgress =
  | { step: Exclude<AnalysisStep, "writing" | "fixing"> }
  | { step: "written"; part: LessonPart }
  | { step: "writing" | "fixing"; parts: LessonPart[] };

type AnalysisEvent =
  | ({ type: "step" } & AnalysisProgress)
  | { type: "done"; moduleData: { id: string } }
  | { type: "error"; message: string };

/** Creates a lesson from a YouTube link or a PDF, reporting each step as the backend reaches it. Resolves to the new lesson's id. */
export const createLesson = async (source: string | File, onProgress: (progress: AnalysisProgress) => void): Promise<string> => {
  const headers = { Accept: "application/x-ndjson" };
  let response: Response;
  if (typeof source === "string") {
    response = await api("/api/tutorial-modules/analyze-video", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl: source }),
    });
  } else {
    const form = new FormData();
    form.append("file", source);
    response = await api("/api/tutorial-modules/analyze-pdf", { method: "POST", headers, body: form });
  }
  if (!response.ok || !response.body) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error ?? "Couldn't reach the backend. Check that it's running, then try again.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event: AnalysisEvent = JSON.parse(line);
      if (event.type === "step") onProgress(event);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "done") return event.moduleData.id;
    }
    if (done) throw new Error("The connection dropped, but the lesson may still be finished. Check your lessons in a few minutes before trying again.");
  }
};
