import { useState, type ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface ProgressiveImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  wrapperClassName?: string;
  aspectClassName?: string;
  fallbackLabel?: string;
  showFrame?: boolean;
}

export function ProgressiveImage({
  src,
  alt = "",
  className,
  wrapperClassName,
  aspectClassName,
  fallbackLabel,
  showFrame = false,
  loading = "lazy",
  decoding = "async",
  ...rest
}: ProgressiveImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-[#140E0B]",
        aspectClassName,
        showFrame && "border border-[#D5A644]/25 rounded-xl",
        wrapperClassName,
      )}
    >
      {!loaded && !errored && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#1B120D] via-[#261911] to-[#0B0908] animate-pulse"
        />
      )}

      {errored || !src ? (
        <div
          role="img"
          aria-label={alt || fallbackLabel || "Archaeological plate"}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_30%,rgba(213,166,68,0.12),rgba(11,9,8,0.96))] p-4 text-center"
        >
          <svg
            viewBox="0 0 48 48"
            className="w-8 h-8 text-[#D5A644]/65"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M8 38h32M12 38V20M36 38V20M18 38V22M30 38V22" />
            <path d="M10 20c0-7.732 6.268-14 14-14s14 6.268 14 14H10z" />
            <circle cx="24" cy="14" r="2.2" fill="currentColor" />
          </svg>
          {fallbackLabel && (
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B5A58E]/80 line-clamp-1">
              {fallbackLabel}
            </span>
          )}
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding={decoding}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={cn(
            "w-full h-full object-cover transition-[opacity,transform] duration-500 ease-out",
            loaded ? "opacity-100 scale-100" : "opacity-0 scale-[1.015]",
            className,
          )}
          {...rest}
        />
      )}
    </div>
  );
}

export default ProgressiveImage;
