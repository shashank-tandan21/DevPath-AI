import { FileText } from "lucide-react";

export interface CoverLesson {
  title: string;
  source_video_id?: string;
}

const thumbnail = (videoId: string, size: "maxresdefault" | "mqdefault") => `https://i.ytimg.com/vi/${videoId}/${size}.jpg`;

/** The lesson's picture: its video thumbnail, or a page with the title for PDFs. Fills its parent. */
export const LessonCover = ({ lesson, large = false, className = "" }: { lesson: CoverLesson; large?: boolean; className?: string }) => {
  const videoId = lesson.source_video_id;
  if (!videoId) {
    return (
      <div aria-hidden="true" className={`flex h-full w-full items-end justify-center overflow-hidden bg-board ${className}`}>
        <div className="flex h-[82%] w-[58%] flex-col rounded-t-lg bg-card p-[7%] text-foreground shadow-xl">
          <FileText className="h-[14%] w-auto shrink-0 self-start text-primary" />
          <span className="mt-2 line-clamp-3 font-display text-sm font-extrabold leading-tight">{lesson.title}</span>
        </div>
      </div>
    );
  }
  return (
    <img
      src={thumbnail(videoId, large ? "maxresdefault" : "mqdefault")}
      // Older videos have no large thumbnail; YouTube answers with a tiny grey placeholder instead
      onLoad={e => { if (large && e.currentTarget.naturalWidth < 200) e.currentTarget.src = thumbnail(videoId, "mqdefault"); }}
      alt=""
      loading={large ? "eager" : "lazy"}
      className={`h-full w-full object-cover ${className}`}
    />
  );
};
