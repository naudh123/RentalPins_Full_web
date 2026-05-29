"use client";

interface Props {
  message: string;
  onZoomIn?: () => void;
}

/** Subtle luxury hint when the viewport may not show every listing. */
export default function MapDensityBanner({ message, onZoomIn }: Props) {
  return (
    <div
      className="pointer-events-auto absolute bottom-32 left-3 right-3 z-10 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[var(--brand-orange)]/25 bg-[var(--surface)]/95 px-4 py-2.5 text-xs text-[var(--brand-navy)] shadow-[0_8px_32px_rgba(30,58,110,0.12)] backdrop-blur-sm md:bottom-16 md:left-4 md:right-auto"
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-2">
        <span
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-orange)]/15 text-[10px] text-[var(--brand-orange)]"
          aria-hidden
        >
          ◎
        </span>
        {message}
      </span>
      {onZoomIn && (
        <button
          type="button"
          onClick={onZoomIn}
          className="shrink-0 rounded-full bg-[var(--brand-navy)] px-3 py-1.5 text-[10px] font-semibold text-white transition-opacity hover:opacity-90"
        >
          Zoom in
        </button>
      )}
    </div>
  );
}
