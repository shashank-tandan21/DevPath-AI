import { beforeEach, describe, expect, it, vi } from "vitest";
import { finishSignIn } from "@/lib/finishSignIn";

const signInToFirebase = vi.hoisted(() => vi.fn());
vi.mock("@/lib/firebase", () => ({ signInToFirebase }));

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("finishSignIn", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signInToFirebase.mockReset().mockResolvedValue("firebase-token");
  });

  it("swaps the Google token for a Firebase one and lets the backend decide", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(200, { googleToken: "google-token" })).mockResolvedValueOnce(reply(200, { next: "/home?new=x" }));
    vi.stubGlobal("fetch", fetch);
    await expect(finishSignIn()).resolves.toBe("/home?new=x");
    expect(signInToFirebase).toHaveBeenCalledWith("google-token");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ token: "firebase-token" });
  });

  it("reports blocked accounts, and stops when the backend refuses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (path: string) => (path.endsWith("pending") ? reply(200, { googleToken: "g" }) : reply(401, { reason: "firebase" }))));
    await expect(finishSignIn()).rejects.toMatchObject({ problem: "firebase" });
    signInToFirebase.mockRejectedValue({ code: "auth/user-disabled" });
    await expect(finishSignIn()).rejects.toMatchObject({ problem: "blocked" });
  });
});
