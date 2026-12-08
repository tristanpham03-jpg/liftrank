import { DM_Sans } from "next/font/google";

// The light look's typeface (lib/looks.ts). Preloaded: it is the default look.
export const dmSans = DM_Sans({ subsets: ["latin"], display: "swap", preload: true, variable: "--font-dm-sans" });

export const lookFontVariables = dmSans.variable;
