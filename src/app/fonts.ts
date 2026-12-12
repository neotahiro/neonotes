import {
  Arimo, Caladea, Caveat, Crimson_Pro, Dancing_Script, EB_Garamond, Figtree, Inter, Lato, Libre_Baskerville, Literata, Lora, Merriweather, Nunito, Open_Sans, PT_Serif,
  Playfair_Display, Source_Sans_3, Source_Serif_4, Tinos, Work_Sans,
} from "next/font/google";

// Next.js needs every option written out in full here, so please don't share options between fonts.
// The interface and the default writing font load straight away.
const sans = Figtree({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const serif = Literata({ subsets: ["latin"], variable: "--font-serif", display: "swap" });

// The extra writing fonts download only when a note actually uses them (preload: false).
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap", style: ["normal", "italic"], preload: false });
const merriweather = Merriweather({ subsets: ["latin"], variable: "--font-merriweather", display: "swap", style: ["normal", "italic"], preload: false });
const garamond = EB_Garamond({ subsets: ["latin"], variable: "--font-garamond", display: "swap", style: ["normal", "italic"], preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair", display: "swap", style: ["normal", "italic"], preload: false });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap", preload: false });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap", preload: false });
const caveat = Caveat({ subsets: ["latin"], variable: "--font-caveat", display: "swap", preload: false });
const dancing = Dancing_Script({ subsets: ["latin"], variable: "--font-dancing", display: "swap", preload: false });

// More serif and sans writing fonts. Tinos, Arimo and Caladea have the same letter widths as Times New Roman, Arial and Cambria.
const tinos = Tinos({ subsets: ["latin"], variable: "--font-tinos", display: "swap", weight: ["400", "700"], style: ["normal", "italic"], preload: false });
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap", style: ["normal", "italic"], preload: false });
const crimson = Crimson_Pro({ subsets: ["latin"], variable: "--font-crimson", display: "swap", style: ["normal", "italic"], preload: false });
const baskerville = Libre_Baskerville({ subsets: ["latin"], variable: "--font-baskerville", display: "swap", weight: ["400", "700"], style: ["normal", "italic"], preload: false });
const ptSerif = PT_Serif({ subsets: ["latin"], variable: "--font-pt-serif", display: "swap", weight: ["400", "700"], style: ["normal", "italic"], preload: false });
const caladea = Caladea({ subsets: ["latin"], variable: "--font-caladea", display: "swap", weight: ["400", "700"], style: ["normal", "italic"], preload: false });
const arimo = Arimo({ subsets: ["latin"], variable: "--font-arimo", display: "swap", style: ["normal", "italic"], preload: false });
const openSans = Open_Sans({ subsets: ["latin"], variable: "--font-open-sans", display: "swap", style: ["normal", "italic"], preload: false });
const sourceSans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans", display: "swap", style: ["normal", "italic"], preload: false });
const lato = Lato({ subsets: ["latin"], variable: "--font-lato", display: "swap", weight: ["400", "700"], style: ["normal", "italic"], preload: false });
const workSans = Work_Sans({ subsets: ["latin"], variable: "--font-work-sans", display: "swap", style: ["normal", "italic"], preload: false });

export const fontClassNames = [
  sans, serif, lora, merriweather, garamond, playfair, inter, nunito, caveat, dancing,
  tinos, sourceSerif, crimson, baskerville, ptSerif, caladea, arimo, openSans, sourceSans, lato, workSans,
].map((f) => f.variable).join(" ");
