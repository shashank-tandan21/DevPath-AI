import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { finishSignIn, SignInError } from "@/lib/finishSignIn";
import { useSession } from "@/lib/useSession";

const problems: Record<string, string> = {
  expired: "You've been signed out. Sign in again to carry on.",
  cancelled: "Sign-in was cancelled. Nothing was shared.",
  drive: "DevPath AI needs permission to save files in your Google Drive. Sign in again and tick the Google Drive box.",
  setup: "Google sign-in isn't set up correctly. If this is your app, check the client ID, secret and redirect address in Google Cloud, and that Google is turned on in Firebase.",
  firebase: "Firebase couldn't confirm this Google account. Try again.",
  blocked: "This account has been blocked from DevPath AI.",
  google: "Google didn't answer. Try again in a moment.",
};

const Auth = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { session, retry } = useSession();
  const next = params.get("next") ?? "/home";
  const problem = params.get("problem");
  const isFinishing = params.has("finish");
  const hasStarted = useRef(false);

  useEffect(() => {
    if (!isFinishing || hasStarted.current) return;
    hasStarted.current = true;
    finishSignIn()
      .then(path => navigate(path, { replace: true }))
      .catch(error => {
        console.error(error);
        setParams({ problem: error instanceof SignInError ? error.problem : "google" }, { replace: true });
      });
  }, [isFinishing, navigate, setParams]);

  const isReady = session.status === "ready";
  const isIn = isReady && (!session.needsSignIn || session.user !== null);
  const button = "h-12 w-full rounded-full text-base font-semibold";

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-board">
      {/* A learning path: each stop has the colour of one part of a lesson */}
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
        <path d="M-40 640C180 640 120 260 330 220S560 700 800 660 900 170 1240 190" fill="none" strokeWidth="16" strokeLinecap="round" strokeDasharray="2 34" className="stroke-white" />
        <circle cx="95" cy="580" r="58" className="fill-primary" />
        <circle cx="265" cy="245" r="40" className="fill-highlight" />
        <circle cx="905" cy="560" r="52" className="fill-code" />
        <circle cx="1090" cy="195" r="66" className="fill-ask" />
      </svg>
      <Link to="/" className="relative w-fit p-6 font-display text-2xl font-extrabold tracking-tight md:p-10">DevPath AI</Link>
      <main className="relative flex flex-1 items-center justify-center p-5 pb-24">
        <div className="w-full max-w-md rounded-3xl bg-card p-8 shadow-2xl shadow-foreground/20 md:p-10">
          <h1 className="font-display text-5xl font-extrabold leading-[0.95] tracking-tight">Ready when you are</h1>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            {isReady && !session.needsSignIn
              ? "Google sign-in isn't set up on this copy, so lessons are kept on this computer."
              : "Your lessons and PDFs are saved in your own Google Drive, so they're there whenever you sign in. DevPath AI can only see the files it makes, not the rest of your Drive."}
          </p>
          {problem && !isIn && <p role="alert" className="mt-5 rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-destructive">{problems[problem] ?? "Sign-in didn't work. Try again."}</p>}
          <div className="mt-8">
            {isFinishing ? (
              <p role="status" className="flex h-12 items-center justify-center gap-3 text-muted-foreground"><Loader2 size={18} className="shrink-0 animate-spin" /> Signing you in</p>
            ) : isIn ? (
              <Button asChild className={button}><Link to="/home">Open your lessons</Link></Button>
            ) : isReady ? (
              <Button asChild className={`${button} gap-3 border-2 border-input bg-white text-[#1f1f1f] hover:border-primary hover:bg-white`}>
                <a href={`/api/auth/google/login?${new URLSearchParams({ next })}`}>
                  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  Continue with Google
                </a>
              </Button>
            ) : session.status === "loading" ? (
              <p role="status" className="flex h-12 items-center justify-center gap-3 text-muted-foreground">
                <Loader2 size={18} className="shrink-0 animate-spin" /> {session.isSlow ? "Waking up the server. This can take a minute." : "One moment"}
              </p>
            ) : (
              <>
                <p role="alert" className="mb-4 text-sm leading-relaxed text-destructive">Couldn't reach the server. Check your connection, then try again.</p>
                <Button className={button} onClick={retry}>Try again</Button>
              </>
            )}
          </div>
          <p className="mt-6 text-sm text-muted-foreground"><Link to="/privacy" className="underline underline-offset-4 hover:text-foreground">What happens to your data</Link></p>
        </div>
      </main>
    </div>
  );
};

export default Auth;
