import { cn } from "@/lib/utils";

/** A captured app screen (1280x800). On phones it zooms in on the content so the text stays readable. */
const Screen = ({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) => (
  <div className={cn("aspect-[4/5] overflow-hidden rounded-3xl border border-foreground/10 shadow-2xl shadow-foreground/20 sm:aspect-[8/5]", className)}>
    <img src={src} alt={alt} width={1920} height={1200} loading={eager ? "eager" : "lazy"} className="h-full w-full object-cover object-[35%_0]" />
  </div>
);

export default Screen;
