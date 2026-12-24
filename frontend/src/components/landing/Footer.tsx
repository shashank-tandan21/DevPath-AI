import { Link } from "react-router-dom";
import VideoLinkForm from "@/components/VideoLinkForm";

const Footer = () => (
  <footer className="bg-primary text-primary-foreground">
    <div className="mx-auto max-w-7xl px-5 pb-8 pt-16 md:px-8 md:pt-28">
      <div className="grid gap-10 lg:grid-cols-2 lg:items-end lg:gap-20">
        <h2 className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.025em] md:text-7xl">Got a tutorial saved for later?</h2>
        <VideoLinkForm label="Turn it into a lesson now" buttonClass="bg-highlight text-highlight-foreground hover:bg-highlight/85" />
      </div>
      <div className="mt-16 flex flex-wrap items-center justify-between gap-4 border-t border-white/25 pt-6 text-sm text-white/85 md:mt-28">
        <span className="font-display text-lg font-extrabold tracking-tight text-white">DevPath AI</span>
        <nav aria-label="Footer" className="flex gap-6">
          <Link to="/home" className="hover:text-white">Your lessons</Link>
          <Link to="/privacy" className="hover:text-white">Privacy</Link>
          <a href="https://github.com/shashank-tandan21/DevPath-AI" className="hover:text-white">GitHub</a>
        </nav>
      </div>
    </div>
  </footer>
);

export default Footer;
