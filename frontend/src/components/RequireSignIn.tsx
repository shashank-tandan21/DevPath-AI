import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Navigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { signInPath } from "@/lib/api";
import { useSession, type User } from "@/lib/useSession";

/** Shows a page only to people who are signed in, and sends everyone else to sign in first. */
const RequireSignIn = ({ children }: { children: (user: User | null) => ReactNode }) => {
  const { session, retry } = useSession();

  if (session.status === "ready") {
    return session.needsSignIn && !session.user ? <Navigate to={signInPath()} replace /> : <>{children(session.user)}</>;
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background p-6 text-center text-foreground">
      {session.status === "loading" ? (
        <p role="status" className="flex items-center gap-3 text-muted-foreground">
          <Loader2 size={18} className="shrink-0 animate-spin" />
          {session.isSlow ? "Waking up the server. This can take a minute." : "Opening your lessons"}
        </p>
      ) : (
        <>
          <p role="alert" className="max-w-sm leading-relaxed">Couldn't reach the server. Check your connection, then try again.</p>
          <Button className="h-12 rounded-full px-7 font-semibold" onClick={retry}>Try again</Button>
        </>
      )}
    </main>
  );
};

export default RequireSignIn;
