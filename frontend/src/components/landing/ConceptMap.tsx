import { useState } from "react";

// A small version of the graph every lesson gets. Positions are percentages of the map.
const ideas = [
  { label: "What a list is", x: 28, y: 12, text: "A list keeps several values together, in order, under one name. Everything else on this map builds on it.", colour: "bg-primary text-primary-foreground border-primary" },
  { label: "Indexes", x: 26, y: 37, text: "Each value has a position, starting at 0. Use it to read or change one value: scores[0].", colour: "bg-card border-primary/50" },
  { label: "Add and remove", x: 74, y: 28, text: "append() puts a value at the end, and remove() takes one out. The list itself changes.", colour: "bg-card border-primary/50" },
  { label: "Slicing", x: 26, y: 67, text: "Take several values at once with a start and an end: scores[1:3]. The end isn't included.", colour: "bg-code border-code" },
  { label: "Loops", x: 74, y: 56, text: "A for loop visits every value in turn, so the same code works for 3 values or 3,000.", colour: "bg-highlight border-highlight" },
  { label: "List comprehensions", x: 70, y: 87, text: "Build a new list from an old one in a single line: [s * 2 for s in scores].", colour: "bg-foreground text-background border-foreground" },
];
const links = [[0, 1], [0, 2], [1, 3], [2, 4], [1, 4], [4, 5]];

const ConceptMap = () => {
  const [open, setOpen] = useState(0);
  const near = links.filter(link => link.includes(open));
  const connected = near.map(([a, b]) => (a === open ? b : a));

  return (
    <div className="grid overflow-hidden rounded-3xl bg-card shadow-2xl shadow-foreground/10 lg:grid-cols-[3fr_2fr]">
      <div className="relative h-[27rem] bg-background md:h-[32rem]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full">
          {links.map(link => {
            const [a, b] = link.map(i => ideas[i]);
            const isNear = near.includes(link);
            return <line key={link.join()} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" strokeWidth={isNear ? 5 : 3} className={`transition-colors ${isNear ? "stroke-primary" : "stroke-input/60"}`} />;
          })}
        </svg>
        {ideas.map(({ label, x, y, colour }, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={open === i}
            onClick={() => setOpen(i)}
            style={{ left: `${x}%`, top: `${y}%` }}
            className={`absolute w-max max-w-[46%] -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 px-4 py-3 text-sm font-semibold leading-tight transition duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transition-none md:px-6 md:py-4 md:text-lg ${colour} ${open === i ? "scale-105 ring-4 ring-primary/30" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="flex flex-col justify-center p-7 md:p-10">
        <div key={open} className="animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
          <h3 className="font-display text-3xl font-extrabold tracking-tight">{ideas[open].label}</h3>
          <p className="mt-3 text-lg leading-relaxed">{ideas[open].text}</p>
        </div>
        <p className="mt-6 text-sm font-semibold text-muted-foreground">Connected to</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {connected.map(i => (
            <button key={i} type="button" onClick={() => setOpen(i)} className="rounded-full bg-secondary px-4 py-2 text-sm font-semibold transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{ideas[i].label}</button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ConceptMap;
