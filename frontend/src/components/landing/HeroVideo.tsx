import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

/** The looping clip in the landing page's little video player. */
const HeroVideo = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) {
      video.pause();
      return;
    }
    video.play().catch((error: DOMException) => {
      // Battery savers can refuse autoplay; show the button as "play" when they do
      if (error.name === "NotAllowedError") setPaused(true);
    });
  }, [paused]);

  const label = paused ? "Play video" : "Pause video";
  return (
    <div className="relative aspect-video overflow-hidden rounded-3xl bg-foreground shadow-xl shadow-foreground/20">
      <video ref={videoRef} src="/video/typing-code.mp4" poster="/video/typing-code.webp" autoPlay={!paused} preload={paused ? "none" : "auto"} muted loop playsInline aria-hidden="true" tabIndex={-1} className="h-full w-full object-cover" />
      <button type="button" onClick={() => setPaused(!paused)} aria-label={label} title={label} className="absolute bottom-3 left-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-foreground transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transform-none">
        {paused ? <Play size={18} className="fill-current" /> : <Pause size={18} className="fill-current" />}
      </button>
    </div>
  );
};

export default HeroVideo;
