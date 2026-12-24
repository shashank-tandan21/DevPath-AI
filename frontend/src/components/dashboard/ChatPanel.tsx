import { useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ChatMessage } from "@/lib/askLesson";
import AiAnswer from "./AiAnswer";

/** A conversation with the AI. Suggestions show until the first question is asked. */
const ChatPanel = ({ title, lessonId, messages, isBusy, onSend, suggestions, placeholder, action, className = "" }: {
  title: string;
  /** Lets answers link to the pages of the lesson's PDF */
  lessonId?: string;
  messages: ChatMessage[];
  isBusy: boolean;
  onSend: (text: string) => void;
  suggestions: string[];
  placeholder: string;
  action?: React.ReactNode;
  className?: string;
}) => {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list && messages.length > 1) list.scrollTop = list.scrollHeight;
  }, [messages, isBusy]);

  return (
    <section aria-label={title} className={`flex min-w-0 flex-col overflow-hidden rounded-3xl border border-foreground/10 bg-card/90 ${className}`}>
      <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-3">
        <h2 className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
        {action}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5" aria-live="polite">
        {messages.map((msg, i) => msg.role === "user" ? (
          <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 leading-relaxed text-primary-foreground [overflow-wrap:anywhere]">{msg.content}</p>
        ) : (
          <AiAnswer key={i} message={msg} lessonId={lessonId} />
        ))}
        {isBusy && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Thinking</p>}
        {!messages.some(m => m.role === "user") && (
          <ul className="flex flex-wrap gap-2 pt-1">
            {suggestions.map(s => (
              <li key={s}>
                <button type="button" onClick={() => onSend(s)} disabled={isBusy} className="rounded-full border border-primary/30 px-4 py-2 text-left text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!text.trim() || isBusy) return;
          onSend(text.trim());
          setText("");
        }}
        className="flex shrink-0 gap-2 p-3"
      >
        <Input aria-label={placeholder} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} className="h-12 rounded-full border-transparent bg-secondary px-5" />
        <Button type="submit" size="icon" className="h-12 w-12 shrink-0 rounded-full" aria-label="Send" disabled={!text.trim() || isBusy}>
          <Send size={16} />
        </Button>
      </form>
    </section>
  );
};

export default ChatPanel;
