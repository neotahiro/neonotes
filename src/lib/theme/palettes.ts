// The colour themes. The colours themselves are in src/app/globals.css (Paper) and src/app/themes.css;
// the few repeated here only draw the little samples in the picker (a test keeps the two in step).
export const PALETTE_KEY = "noenotes-palette"; // per device; "noenotes-theme" is light or dark

interface Sample { page: string; sidebar: string; accent: string }
export interface Palette { id: string; name: string; darkName: string; light: Sample; dark: Sample }

export const PALETTES: Palette[] = [
  { id: "paper", name: "Paper", darkName: "Paper", light: { page: "#faf6ef", sidebar: "#f1ebe0", accent: "#2a6a65" }, dark: { page: "#1c1916", sidebar: "#24201c", accent: "#7cc0b7" } },
  { id: "sage", name: "Sage", darkName: "Evergreen", light: { page: "#fbfaf3", sidebar: "#e4e8dc", accent: "#3b6446" }, dark: { page: "#152019", sidebar: "#1e2c22", accent: "#a8c788" } },
  { id: "rose", name: "Rose", darkName: "Orchid", light: { page: "#fdf8f6", sidebar: "#f0e0e0", accent: "#84456a" }, dark: { page: "#1f171d", sidebar: "#2b2028", accent: "#dba3c6" } },
  { id: "harbour", name: "Harbour", darkName: "Midnight", light: { page: "#fbfcfd", sidebar: "#e2e8ee", accent: "#3a5d84" }, dark: { page: "#0f1626", sidebar: "#192338", accent: "#98b8e6" } },
  { id: "lavender", name: "Lavender", darkName: "Nocturne", light: { page: "#fdfcfe", sidebar: "#e8e4f1", accent: "#62508f" }, dark: { page: "#18181d", sidebar: "#242330", accent: "#b8a8e4" } },
  { id: "cafe", name: "Café", darkName: "Espresso", light: { page: "#fbf6ec", sidebar: "#eadcc7", accent: "#81491b" }, dark: { page: "#1e1611", sidebar: "#2c2119", accent: "#dfa86e" } },
  { id: "graphite", name: "Graphite", darkName: "Graphite", light: { page: "#fcfcfc", sidebar: "#e9e9e9", accent: "#454545" }, dark: { page: "#181818", sidebar: "#242424", accent: "#c6c6c6" } },
];

export const DEFAULT_PALETTE = "paper";

export const cleanPalette = (value: unknown): string =>
  PALETTES.some((p) => p.id === value) ? (value as string) : DEFAULT_PALETTE;

/** Run in <head> before the first paint, so a chosen theme never flashes in the old colours. */
export const paletteScript = `try{var p=localStorage.getItem('${PALETTE_KEY}');if(${JSON.stringify(PALETTES.map((p) => p.id))}.indexOf(p)>0)document.documentElement.setAttribute('data-palette',p)}catch(e){}`;

/** Makes the browser's bar (and the phone's status bar, where it follows) match the page. */
export function syncBrowserColour(): void {
  const colour = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
  if (colour) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", colour));
}

export function applyPalette(id: string): void {
  const root = document.documentElement;
  if (id === DEFAULT_PALETTE) root.removeAttribute("data-palette");
  else root.setAttribute("data-palette", id);
  syncBrowserColour();
}
