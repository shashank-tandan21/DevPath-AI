import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const NotFound = () => (
  <main className="flex min-h-dvh flex-col items-start justify-center bg-board p-6 md:p-16">
    <h1 className="max-w-4xl font-display text-6xl font-extrabold leading-[0.9] tracking-tight md:text-8xl">This page doesn't exist</h1>
    <p className="mt-6 text-lg text-foreground/80">The link may be old or mistyped.</p>
    <Button asChild className="mt-8 h-12 rounded-full px-7 text-base font-semibold"><Link to="/home">Go to your lessons</Link></Button>
  </main>
);

export default NotFound;
