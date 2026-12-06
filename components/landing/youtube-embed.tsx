"use client";

import { Play } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

type YouTubeEmbedProps = {
  videoId: string;
  title: string;
};

/** Lightweight click-to-play YouTube facade so mobile initial load avoids iframe/JS overhead. */
export function YouTubeEmbed({ videoId, title }: YouTubeEmbedProps) {
  const [active, setActive] = useState(false);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
      {active ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className="h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setActive(true)}
          aria-label={title}
          className="group relative flex h-full w-full items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Image
            src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
            alt={title}
            fill
            unoptimized
            sizes="(max-width: 896px) 100vw, 896px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          <span className="absolute inset-0 bg-black/30 transition-colors duration-300 group-hover:bg-black/20" />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-brand-from to-brand-to text-white shadow-xl transition-transform duration-300 group-hover:scale-110 sm:h-20 sm:w-20">
            <Play className="ml-1 h-7 w-7 fill-current sm:h-8 sm:w-8" aria-hidden />
          </span>
        </button>
      )}
    </div>
  );
}
