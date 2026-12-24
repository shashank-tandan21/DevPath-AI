import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const Navbar = () => (
  <header className="sticky top-0 z-50 bg-board">
    <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
      <Link to="/" className="font-display text-2xl font-extrabold tracking-tight">DevPath AI</Link>
      <nav aria-label="Main" className="flex items-center gap-1 md:gap-2">
        <a href="#quiz" className="hidden rounded-md px-3 py-2 text-sm text-foreground/80 hover:text-foreground md:block">Try a quiz</a>
        <a href="#code" className="hidden rounded-md px-3 py-2 text-sm text-foreground/80 hover:text-foreground md:block">Coding tasks</a>
        <a href="#graph" className="hidden rounded-md px-3 py-2 text-sm text-foreground/80 hover:text-foreground md:block">Concept graph</a>
        <Button asChild className="ml-2 rounded-full px-5 font-semibold"><Link to="/auth">Get started</Link></Button>
      </nav>
    </div>
  </header>
);

export default Navbar;
