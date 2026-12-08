import { Archivo, Barlow, Barlow_Condensed, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";

// Fonts for the alternative looks (lib/looks.ts). Not preloaded: a browser downloads a look's
// fonts only when that look is on, so the default look costs nothing extra. (next/font needs
// literal options in each call.)
export const plexSans = IBM_Plex_Sans({ subsets: ["latin"], display: "swap", preload: false, weight: ["400", "500", "600", "700"], variable: "--font-plex-sans" });
export const plexMono = IBM_Plex_Mono({ subsets: ["latin"], display: "swap", preload: false, weight: ["400", "500", "600"], variable: "--font-plex-mono" });
export const archivo = Archivo({ subsets: ["latin"], display: "swap", preload: false, variable: "--font-archivo" });
export const barlow = Barlow({ subsets: ["latin"], display: "swap", preload: false, weight: ["400", "500", "600", "700"], variable: "--font-barlow" });
export const barlowCondensed = Barlow_Condensed({ subsets: ["latin"], display: "swap", preload: false, weight: ["600", "700"], variable: "--font-barlow-condensed" });

export const lookFontVariables = [plexSans, plexMono, archivo, barlow, barlowCondensed].map((f) => f.variable).join(" ");
