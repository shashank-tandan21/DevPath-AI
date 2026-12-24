import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractVideoId } from "@/lib/youtube";

/** Takes a YouTube link and opens it on the New lesson page. */
const VideoLinkForm = ({ label, buttonClass = "" }: { label: string; buttonClass?: string }) => {
  const id = useId();
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [invalid, setInvalid] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (extractVideoId(url)) navigate(`/home?new=${encodeURIComponent(url.trim())}`);
    else setInvalid(true);
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={id} className="font-semibold">{label}</label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          value={url}
          onChange={e => { setUrl(e.target.value); setInvalid(false); }}
          placeholder="https://youtube.com/watch?v=..."
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className="h-12 rounded-full border-input bg-card px-5 text-foreground"
        />
        <Button type="submit" className={`h-12 shrink-0 rounded-full px-6 text-base font-semibold ${buttonClass}`}>Preview video</Button>
      </div>
      {invalid && <p id={`${id}-error`} role="alert" className="mt-2 w-fit rounded-lg bg-card px-3 py-1.5 text-sm text-destructive">That doesn't look like a YouTube video link. Check it and try again.</p>}
    </form>
  );
};

export default VideoLinkForm;
