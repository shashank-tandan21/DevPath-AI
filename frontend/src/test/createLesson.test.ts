import { afterEach, describe, expect, it, vi } from "vitest";
import { createLesson } from "@/lib/createLesson";

// Splits the reply into small pieces, so events arrive cut in half as they can on a real network
const reply = (text: string, status = 200) => {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  const read = async () => at < bytes.length
    ? { value: bytes.slice(at, (at += 7)), done: false }
    : { value: undefined, done: true };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status === 200, status, json: async () => JSON.parse(text), body: { getReader: () => ({ read }) } })));
};

afterEach(() => vi.unstubAllGlobals());

describe("createLesson", () => {
  it("reports each step and returns the lesson id", async () => {
    reply('{"type":"step","step":"captions"}\n{"type":"step","step":"written","part":"quiz"}\n{"type":"done","moduleData":{"id":"é1"}}\n');
    const steps: string[] = [];
    expect(await createLesson("url", p => steps.push(p.step === "written" ? `${p.step}:${p.part}` : p.step))).toBe("é1");
    expect(steps).toEqual(["captions", "written:quiz"]);
  });

  it("uploads a PDF as a file", async () => {
    reply('{"type":"done","moduleData":{"id":"p1"}}\n');
    const file = new File(["%PDF-"], "Notes.pdf");
    expect(await createLesson(file, () => {})).toBe("p1");
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toContain("analyze-pdf");
    expect((options?.body as FormData).get("file")).toEqual(file);
  });

  it("shows why a file was refused", async () => {
    reply('{"error":"This file isn\'t a PDF."}', 400);
    await expect(createLesson(new File([""], "a.pdf"), () => {})).rejects.toThrow("isn't a PDF");
  });

  it("passes on the backend's explanation when it fails", async () => {
    reply('{"type":"step","step":"captions"}\n{"type":"error","message":"Bad key"}\n');
    await expect(createLesson("url", () => {})).rejects.toThrow("Bad key");
  });

  it("fails when the connection ends early or the backend is down", async () => {
    reply('{"type":"step","step":"captions"}\n');
    await expect(createLesson("url", () => {})).rejects.toThrow("connection dropped");
    reply("", 502);
    await expect(createLesson("url", () => {})).rejects.toThrow("backend");
  });
});
