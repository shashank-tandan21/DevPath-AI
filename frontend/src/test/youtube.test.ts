import { describe, it, expect } from "vitest";
import { extractVideoId } from "@/lib/youtube";

describe("extractVideoId", () => {
  it.each([
    "https://www.youtube.com/watch?v=x7X9w_GIm1s",
    "https://www.youtube.com/watch?list=abc&v=x7X9w_GIm1s&t=5",
    "https://youtu.be/x7X9w_GIm1s?si=abc",
    "https://youtube.com/shorts/x7X9w_GIm1s",
  ])("reads the id from %s", (url) => {
    expect(extractVideoId(url)).toBe("x7X9w_GIm1s");
  });

  it.each(["", "hello", "https://example.com", "https://youtu.be/short"])("rejects %s", (url) => {
    expect(extractVideoId(url)).toBeNull();
  });
});
