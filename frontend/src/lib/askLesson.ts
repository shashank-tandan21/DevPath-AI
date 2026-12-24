import { api } from "./api";

export interface ChatMessage {
  role: "user" | "ai";
  content: string;
  /** Pages of the lesson's PDF the answer was based on */
  pages?: number[];
}

export const pdfPageUrl = (lessonId: string, page: number) => `/api/tutorial-modules/${lessonId}/pdf#page=${page}`;

const UNREACHABLE = "I couldn't reach the backend. Check that it's running, then ask again.";

/** Asks the AI about a lesson, or about one concept in its graph. A failure comes back as a message that says what to do. */
export const askLesson = async (lessonId: string, question: string, chatHistory: ChatMessage[], nodeId = ""): Promise<ChatMessage> => {
  try {
    const response = await api("/api/tutorial-modules/ask-video-question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonId, nodeId, question, chatHistory, save: true }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { role: "ai", content: body.details ?? UNREACHABLE };
    return { role: "ai", content: body.answer, pages: body.pages };
  } catch (error) {
    console.error("Failed to ask about the lesson:", error);
    return { role: "ai", content: UNREACHABLE };
  }
};
