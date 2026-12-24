import { useState } from "react";
import { BookOpen, Code2, ListChecks, Network } from "lucide-react";
import VideoLinkForm from "@/components/VideoLinkForm";
import HeroVideo from "./HeroVideo";
import Screen from "./Screen";

// The same colours mark these parts inside a lesson
const parts = [
  { name: "Read it", detail: "A clear written summary", icon: BookOpen, colour: "bg-primary text-primary-foreground", src: "/screens/learn.webp", alt: "A lesson in DevPath AI, with the video and learning goals above a written summary" },
  { name: "Test yourself", detail: "A quiz with explanations", icon: ListChecks, colour: "bg-highlight", src: "/screens/quiz.webp", alt: "A quiz question in DevPath AI with four answers to choose from" },
  { name: "Code it", detail: "Small tasks and an editor", icon: Code2, colour: "bg-code", src: "/screens/code.webp", alt: "A Python coding task in DevPath AI, with the editor and the AI mentor" },
  { name: "See the big picture", detail: "A map of how ideas connect", icon: Network, colour: "bg-graph", src: "/screens/graph.webp", alt: "A concept graph in DevPath AI showing how the ideas in a lesson connect" },
];

const HeroSection = () => {
  const [selected, setSelected] = useState(0);
  return (
    <section className="bg-board">
      <div className="mx-auto max-w-7xl px-5 pb-16 pt-12 md:px-8 md:pb-24 md:pt-16">
        <h1 className="font-display text-[clamp(2.85rem,10vw,8.5rem)] font-extrabold leading-[0.9] tracking-[-0.025em]">
          Stop watching.<br />Start building.
        </h1>
        <div className="mt-8 grid gap-8 md:mt-10 lg:grid-cols-2 lg:gap-16">
          <p className="max-w-xl text-lg leading-relaxed md:text-xl">
            Paste a YouTube tutorial or upload a PDF. DevPath AI turns it into a lesson with a written summary, a quiz, coding tasks and a map of the ideas.
          </p>
          <VideoLinkForm label="Which tutorial are you learning from?" />
        </div>

        <div className="mt-12 grid gap-6 md:mt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] lg:gap-8">
          <div>
            <HeroVideo />
            {/* The line runs from the video through each part it becomes */}
            <div role="group" aria-label="What a video becomes" className="relative grid grid-cols-2 gap-3 pt-6 before:absolute before:bottom-8 before:left-8 before:top-0 before:hidden before:border-l-4 before:border-dotted before:border-foreground/40 lg:grid-cols-1 lg:before:block">
              {parts.map(({ name, detail, icon: Icon, colour }, i) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={selected === i}
                  onClick={() => setSelected(i)}
                  className={`relative flex items-center gap-3 rounded-2xl p-3 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transform-none ${selected === i ? "bg-card shadow-lg shadow-foreground/10 lg:translate-x-3" : "hover:bg-card/60 lg:hover:translate-x-1"}`}
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${colour}`}><Icon size={20} /></span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-tight">{name}</span>
                    <span className="mt-0.5 hidden text-sm text-muted-foreground sm:block">{detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Screen key={selected} src={parts[selected].src} alt={parts[selected].alt} eager className="animate-in fade-in slide-in-from-right-4 duration-300 motion-reduce:animate-none" />
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
