import { RARITY_LABEL, type Rarity } from "@/lib/stats/record";

/** One soft colour per rarity, mixed with the theme's own colours so it is easy on the eye in light and dark. */
const HUE: Record<Rarity, string> = {
  common: "#7d8b87",
  uncommon: "#3f9a6b",
  rare: "#3f7fc4",
  epic: "#8f5fc9",
  legendary: "#cf952a",
  secret: "#c0587f",
};

export const rarityStyle = (r: Rarity) => ({
  color: `color-mix(in srgb, ${HUE[r]} 72%, var(--ink))`,
  background: `color-mix(in srgb, ${HUE[r]} 14%, var(--paper))`,
  borderColor: `color-mix(in srgb, ${HUE[r]} 35%, var(--paper))`,
});

export const rarityAccent = (r: Rarity) => `color-mix(in srgb, ${HUE[r]} 80%, var(--paper))`;

export function RarityChip({ rarity, points }: { rarity: Rarity; points: number }) {
  return (
    <span style={rarityStyle(rarity)} className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none">
      {RARITY_LABEL[rarity]} <span aria-hidden>·</span> {points} pts
    </span>
  );
}
