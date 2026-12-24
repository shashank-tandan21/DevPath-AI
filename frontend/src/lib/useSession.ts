import { useCallback, useEffect, useState } from "react";

export interface User {
  name: string;
  email: string;
  picture: string;
}

export type Session =
  | { status: "loading"; isSlow: boolean }
  | { status: "unreachable" }
  /** needsSignIn is false when the backend runs without Google, on someone's own computer */
  | { status: "ready"; needsSignIn: boolean; user: User | null };

/** Who is signed in. */
export const useSession = () => {
  const [session, setSession] = useState<Session>({ status: "loading", isSlow: false });

  const load = useCallback(async () => {
    setSession({ status: "loading", isSlow: false });
    // A free server sleeps when nobody uses it, and takes about a minute to wake
    const timer = setTimeout(() => setSession({ status: "loading", isSlow: true }), 4000);
    try {
      const response = await fetch("/api/auth/me");
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const { needsSignIn, user } = await response.json();
      setSession({ status: "ready", needsSignIn, user });
    } catch (error) {
      console.error("Couldn't check who is signed in:", error);
      setSession({ status: "unreachable" });
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { session, retry: load };
};
