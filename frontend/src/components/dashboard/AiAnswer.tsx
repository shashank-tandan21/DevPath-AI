import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { pdfPageUrl, type ChatMessage } from "@/lib/askLesson";

/** An answer from the AI, with links to the PDF pages it was based on. */
const AiAnswer = ({ message, lessonId, className = "" }: { message: ChatMessage; lessonId?: string; className?: string }) => (
  <div>
    <div className={`prose text-foreground max-w-none prose-p:my-2 prose-strong:text-foreground prose-pre:bg-foreground ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
    </div>
    {lessonId && message.pages && message.pages.length > 0 && (
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        Read from your PDF:
        {message.pages.map(page => (
          <a key={page} href={pdfPageUrl(lessonId, page)} target="_blank" rel="noreferrer" className="rounded font-medium text-primary underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            page {page}
          </a>
        ))}
      </p>
    )}
  </div>
);

export default AiAnswer;
