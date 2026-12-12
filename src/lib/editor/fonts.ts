/** The writing fonts on offer. To add one, load it in src/app/fonts.ts and list it here. */
export interface WritingFont {
  label: string;
  /** What is saved in the note. It points at the font variable set up in src/app/fonts.ts. */
  css: string;
  group: "Serif" | "Sans" | "Handwriting";
}

export const FONTS: WritingFont[] = [
  { label: "Literata", css: "var(--font-serif)", group: "Serif" },
  { label: "Lora", css: "var(--font-lora)", group: "Serif" },
  { label: "Merriweather", css: "var(--font-merriweather)", group: "Serif" },
  { label: "EB Garamond", css: "var(--font-garamond)", group: "Serif" },
  { label: "Playfair Display", css: "var(--font-playfair)", group: "Serif" },
  { label: "Tinos (Times New Roman style)", css: "var(--font-tinos)", group: "Serif" },
  { label: "Caladea (Cambria style)", css: "var(--font-caladea)", group: "Serif" },
  { label: "Source Serif 4", css: "var(--font-source-serif)", group: "Serif" },
  { label: "Crimson Pro", css: "var(--font-crimson)", group: "Serif" },
  { label: "Libre Baskerville", css: "var(--font-baskerville)", group: "Serif" },
  { label: "PT Serif", css: "var(--font-pt-serif)", group: "Serif" },
  { label: "Figtree", css: "var(--font-sans)", group: "Sans" },
  { label: "Inter", css: "var(--font-inter)", group: "Sans" },
  { label: "Nunito", css: "var(--font-nunito)", group: "Sans" },
  { label: "Arimo (Arial style)", css: "var(--font-arimo)", group: "Sans" },
  { label: "Open Sans", css: "var(--font-open-sans)", group: "Sans" },
  { label: "Source Sans 3", css: "var(--font-source-sans)", group: "Sans" },
  { label: "Lato", css: "var(--font-lato)", group: "Sans" },
  { label: "Work Sans", css: "var(--font-work-sans)", group: "Sans" },
  { label: "Caveat", css: "var(--font-caveat)", group: "Handwriting" },
  { label: "Dancing Script", css: "var(--font-dancing)", group: "Handwriting" },
];

export const FONT_GROUPS = ["Serif", "Sans", "Handwriting"] as const;
