import { Archivo, DM_Sans } from "next/font/google";

// The light look's typeface (lib/looks.ts). Preloaded: it is the default look.
export const dmSans = DM_Sans({ subsets: ["latin"], display: "swap", preload: true, variable: "--font-dm-sans" });

// The wide display face for the big words on Train and Progress (Community on). Not preloaded: other pages never fetch it.
export const archivo = Archivo({ subsets: ["latin"], display: "swap", preload: false, axes: ["wdth"], variable: "--font-archivo" });

export const lookFontVariables = `${dmSans.variable} ${archivo.variable}`;
