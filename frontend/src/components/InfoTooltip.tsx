import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface TooltipLegendItem {
  dotColor?: string;
  label: string;
  value?: string;
  detail?: string;
}

interface InfoTooltipProps {
  title?: string;
  badge?: string;
  badgeTone?: "green" | "red" | "amber" | "neutral";
  description: string;
  items?: TooltipLegendItem[];
  footer?: string;
  align?: "left" | "right" | "center";
  side?: "bottom" | "top";
  widthClass?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function InfoTooltip({
  title,
  badge,
  badgeTone = "neutral",
  description,
  items,
  footer,
  align = "center",
  side = "bottom",
  widthClass = "w-72",
  disabled = false,
  className = "inline-flex",
  children,
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const tooltip = tooltipRef.current;
    if (!anchor || !tooltip) return;

    const fitViewport = () => {
      const { left, right, width } = anchor.getBoundingClientRect();
      const tooltipWidth = tooltip.offsetWidth;
      const gutter = 12;
      const maxLeft = document.documentElement.clientWidth - gutter - tooltipWidth;
      const preferredLeft =
        align === "left" ? left : align === "right" ? right - tooltipWidth : left + (width - tooltipWidth) / 2;
      const panelLeft = Math.max(gutter, Math.min(preferredLeft, maxLeft));
      tooltip.style.left = `${panelLeft - left}px`;
    };

    fitViewport();
    window.addEventListener("resize", fitViewport);
    return () => window.removeEventListener("resize", fitViewport);
  }, [align, open, disabled]);

  const badgeClasses =
    badgeTone === "green"
      ? "bg-[#10B981]/20 text-[#4ADE80]"
      : badgeTone === "red"
      ? "bg-[#EF3124]/20 text-[#FCA5A5]"
      : badgeTone === "amber"
      ? "bg-[#F59E0B]/20 text-[#FCD34D]"
      : "bg-white/10 text-[#9CA3AF]";

  const sideClasses = side === "top" ? "bottom-full pb-2" : "top-full pt-2";

  return (
    <div
      ref={anchorRef}
      className={`relative ${className}`}
      onMouseEnter={() => {
        if (!disabled) setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onClick={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      onFocus={() => {
        if (!disabled) setOpen(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      {children}

      {open && !disabled && (
        <div
          ref={tooltipRef}
          role="tooltip"
          className={`pointer-events-none absolute left-0 z-50 max-w-[calc(100vw_-_1.5rem)] transition-none ${sideClasses} ${widthClass}`}
        >
          <div className="modal-pop rounded-xl border border-white/12 bg-[#181A20]/98 p-3.5 text-left text-white shadow-[0_16px_40px_rgba(0,0,0,0.48)]">
            {(title || badge) && (
              <div className="mb-1.5 flex items-center justify-between gap-2">
                {title && (
                  <span className="text-xs font-bold leading-snug text-white">
                    {title}
                  </span>
                )}
                {badge && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none ${badgeClasses}`}
                  >
                    {badge}
                  </span>
                )}
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-[#D1D5DB]">{description}</p>

            {items && items.length > 0 && (
              <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2">
                {items.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-[11px]">
                    {item.dotColor && (
                      <span
                        style={{ backgroundColor: item.dotColor }}
                        className="mt-1 h-2 w-2 shrink-0 rounded-full"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 font-semibold text-white">
                        <span>{item.label}</span>
                        {item.value && (
                          <span className="shrink-0 tabular-nums text-[10px] text-[#D1D5DB]">
                            {item.value}
                          </span>
                        )}
                      </div>
                      {item.detail && (
                        <p className="mt-0.5 text-[10px] leading-snug text-[#9CA3AF]">
                          {item.detail}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {footer && (
              <div className="mt-2.5 border-t border-white/10 pt-2 text-[10px] leading-snug text-[#9CA3AF]">
                {footer}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
