export class SignInError extends Error {
  /** `problem` is a code that the sign-in page turns into a message. */
  constructor(readonly problem: string) {
    super(`Sign-in failed: ${problem}`);
  }
}

const readJson = async (response: Response) => {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new SignInError(body.reason ?? "failed");
  return body;
};

const firebaseProblems: Record<string, string> = {
  "auth/user-disabled": "blocked",
  "auth/operation-not-allowed": "setup",
  "auth/network-request-failed": "google",
};

/** The last step after coming back from Google: Firebase says who this is, and the backend verifies it. Resolves to the page to open. */
export const finishSignIn = async (): Promise<string> => {
  const { googleToken } = await readJson(await fetch("/api/auth/pending"));
  let token: string;
  try {
    const { signInToFirebase } = await import("./firebase"); // large, and only needed here
    token = await signInToFirebase(googleToken);
  } catch (error) {
    console.error("Firebase sign-in failed:", error);
    throw new SignInError(firebaseProblems[(error as { code?: string }).code ?? ""] ?? "firebase");
  }
  const { next } = await readJson(await fetch("/api/auth/firebase", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  }));
  return next;
};
