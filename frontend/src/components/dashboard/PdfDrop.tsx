import { useState } from "react";
import { FileUp } from "lucide-react";

const MAX_MB = 25;

/** Takes a PDF by drag and drop or from the file picker. */
const PdfDrop = ({ onPick, className = "" }: { onPick: (file: File) => void; className?: string }) => {
  const [isOver, setIsOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const take = (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) setProblem("That's not a PDF. Choose a file ending in .pdf.");
    else if (file.size > MAX_MB * 1024 * 1024) setProblem(`That PDF is larger than ${MAX_MB} MB. Split it, then upload one part.`);
    else {
      setProblem(null);
      onPick(file);
    }
  };

  return (
    <label
      onDragOver={e => { e.preventDefault(); setIsOver(true); }}
      onDragLeave={() => setIsOver(false)}
      onDrop={e => { e.preventDefault(); setIsOver(false); take(e.dataTransfer.files[0]); }}
      className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-5 transition-colors focus-within:ring-2 focus-within:ring-ring ${isOver ? "border-primary bg-primary/10" : "border-foreground/20 hover:border-foreground/40 hover:bg-foreground/5"} ${className}`}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-highlight text-highlight-foreground"><FileUp size={22} /></span>
      <span>
        <span className="block font-semibold">Upload a PDF</span>
        <span role={problem ? "alert" : undefined} className={`block text-sm ${problem ? "text-destructive" : "text-muted-foreground"}`}>
          {problem ?? `Notes, a chapter or a paper. Drop it here, up to ${MAX_MB} MB.`}
        </span>
      </span>
      <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={e => { take(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
};

export default PdfDrop;
