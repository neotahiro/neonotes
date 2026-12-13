"use client";
import { useEffect, useRef } from "react";
import { formatDay, type HeatCell, type HeatColumn } from "@/lib/stats/record";
import { cn } from "@/lib/utils";

/** Soft, theme-coloured shades: the accent blended into the page, so it never glares in light or dark mode. */
const SHADE: Record<HeatCell["level"], string> = {
  0: "color-mix(in srgb, var(--line) 55%, var(--paper))",
  1: "color-mix(in srgb, var(--accent) 22%, var(--paper))",
  2: "color-mix(in srgb, var(--accent) 40%, var(--paper))",
  3: "color-mix(in srgb, var(--accent) 62%, var(--paper))",
  4: "color-mix(in srgb, var(--accent) 85%, var(--paper))",
};

const SIZE = 13;
const GAP = 3;
const STEP = SIZE + GAP;

interface Props {
  columns: HeatColumn[];
  selected: string | null;
  onSelect: (day: string) => void;
}

export function Heatmap({ columns, selected, onSelect }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  // Start at the right-hand end, where today is.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);

  return (
    <div className="flex gap-2">
      <div aria-hidden className="grid shrink-0 pt-[18px] text-[10px] text-muted" style={{ gridTemplateRows: `repeat(7, ${SIZE}px)`, rowGap: GAP }}>
        {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
          <span key={i} className="flex items-center leading-none">{d}</span>
        ))}
      </div>
      <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto pb-1">
        <div style={{ width: columns.length * STEP - GAP }}>
          <div aria-hidden className="relative h-[18px] text-[10px] text-muted">
            {columns.map((c, i) => c.month && (
              <span key={i} className="absolute top-0 whitespace-nowrap" style={{ left: i * STEP }}>{c.month}</span>
            ))}
          </div>
          <div role="grid" aria-label="Words written each day" className="grid grid-flow-col" style={{ gridTemplateRows: `repeat(7, ${SIZE}px)`, gridAutoColumns: SIZE, gap: GAP }}>
            {columns.flatMap((c) =>
              c.cells.map((cell) =>
                cell.future ? (
                  <span key={cell.day} aria-hidden />
                ) : (
                  <button
                    key={cell.day}
                    type="button"
                    onClick={() => onSelect(cell.day)}
                    aria-label={`${formatDay(cell.day)}: ${cell.words} ${cell.words === 1 ? "word" : "words"}`}
                    aria-pressed={selected === cell.day}
                    title={`${formatDay(cell.day)}: ${cell.words.toLocaleString("en-US")} words`}
                    className={cn("rounded-[3px]", selected === cell.day && "outline outline-2 outline-offset-1 outline-ink")}
                    style={{ background: SHADE[cell.level] }}
                  />
                ),
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Less ▢ ▢ ▢ ▢ ▢ More" */
export function HeatLegend() {
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted" aria-hidden>
      Less
      {([0, 1, 2, 3, 4] as const).map((l) => (
        <span key={l} className="h-[11px] w-[11px] rounded-[3px]" style={{ background: SHADE[l] }} />
      ))}
      More
    </div>
  );
}
