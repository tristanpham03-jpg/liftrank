/**
 * Appearance: a look (light or dark) and, for the light look, an accent colour. The light look is
 * built from the accent: buttons and bars use it, and the background, cards, lines and text are
 * muted tints of it, so each accent gives the whole app its own colour.
 *
 * Each person picks theirs in Settings → Appearance (saved on that device). The defaults below are
 * what everyone sees until they choose: change DEFAULT_LOOK / DEFAULT_ACCENT to change them.
 * Any page also takes ?look=light|dark and ?accent=<id> (also remembered on the device).
 */
export const LOOKS = {
  light: { label: "Light", note: "Soft background tinted with your colour." },
  dark: { label: "Dark", note: "The original dark glass look." },
} as const;
export type Look = keyof typeof LOOKS;

/** Accents, all dark enough for white button text (contrast at least 4.5:1). */
export const ACCENTS = {
  sage: { label: "Sage", hex: "#2F5D50" },
  forest: { label: "Forest", hex: "#2E6B3F" },
  ocean: { label: "Ocean", hex: "#1C6782" },
  navy: { label: "Navy", hex: "#23395B" },
  cobalt: { label: "Cobalt", hex: "#2448C8" },
  slate: { label: "Slate", hex: "#46546A" },
  violet: { label: "Violet", hex: "#5D4A8E" },
  plum: { label: "Plum", hex: "#6E3F7A" },
  rose: { label: "Rose", hex: "#A63D58" },
  coral: { label: "Coral", hex: "#B0413C" },
  terracotta: { label: "Terracotta", hex: "#B4512B" },
  espresso: { label: "Espresso", hex: "#5B4233" },
  graphite: { label: "Graphite", hex: "#2E3135" },
} as const;
export type Accent = keyof typeof ACCENTS;

export const DEFAULT_LOOK: Look = "light";
export const DEFAULT_ACCENT: Accent = "navy";

export const LOOK_KEY = "sblift-look";
export const ACCENT_KEY = "sblift-accent";

export const isLook = (v: unknown): v is Look => typeof v === "string" && Object.hasOwn(LOOKS, v);
export const isAccent = (v: unknown): v is Accent => typeof v === "string" && Object.hasOwn(ACCENTS, v);

export const DARK_BG = "#0F131D";

/**
 * Applies a look and accent to <html>: data-look, the light look's colour tokens (set inline, so they
 * win over globals.css), and the browser's theme colour. Returns the background colour. Self-contained
 * on purpose: it also runs as the pre-paint script below, before any module code.
 */
export function applyAppearance(look: string, accentHex: string): string {
  const root = document.documentElement;
  const names = ["bg", "surface", "elevated", "line", "fg", "fg-2", "fg-3", "sheet", "menu", "accent", "accent-ink", "pearl", "silver", "ice", "lavender", "peach", "pink", "white", "success", "warning", "danger", "on-success", "on-warning"];
  let bg = "#0F131D";
  if (look === "light") {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a: string, b: string, t: number) =>
      "#" + rgb(a).map((x, i) => Math.round(x * t + rgb(b)[i] * (1 - t)).toString(16).padStart(2, "0")).join("");
    const A = accentHex;
    bg = mix(A, "#F6F6F2", 0.1);
    const fg = mix(A, "#111311", 0.2);
    const tokens: Record<string, string> = {
      bg,
      surface: mix(A, "#FFFFFF", 0.035),
      elevated: "#FFFFFF",
      sheet: mix(A, "#FFFFFF", 0.03),
      menu: "#FFFFFF",
      line: mix(A, "#E2E2DC", 0.18),
      fg,
      "fg-2": mix(A, "#4D504C", 0.16),
      "fg-3": mix(A, "#6E716C", 0.14),
      accent: A,
      "accent-ink": "#FFFFFF",
      pearl: fg,
      silver: mix(A, "#4D504C", 0.16),
      ice: A,
      lavender: A,
      peach: mix(A, "#B4512B", 0.5),
      pink: mix(A, "#A63D58", 0.5),
      // Translucent white overlays in components become tinted ink overlays.
      white: fg,
      success: "#1D7A4B",
      warning: "#94570A",
      danger: "#BF2F3C",
      "on-success": "#FFFFFF",
      "on-warning": "#FFFFFF",
    };
    for (const n of names) root.style.setProperty(`--color-${n}`, tokens[n]);
    root.style.backgroundColor = bg;
    root.style.colorScheme = "light";
  } else {
    for (const n of names) root.style.removeProperty(`--color-${n}`);
    root.style.backgroundColor = bg;
    root.style.colorScheme = "dark";
  }
  root.setAttribute("data-look", look);
  // Community on (html[data-community]), phones: the page is the cards' colour (globals.css), so the browser bar is too.
  const sheet = root.hasAttribute("data-community") && matchMedia("(max-width: 767px)").matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sheet ? root.style.getPropertyValue("--color-surface") || "#1b2131" : bg);
  return bg;
}

/** Reads the saved (or ?look= / ?accent=) choice and applies it; runs inline in <head> before first paint. */
export const LOOK_SCRIPT = `(function(){try{var apply=${applyAppearance.toString()};var A=${JSON.stringify(Object.fromEntries(Object.entries(ACCENTS).map(([k, v]) => [k, v.hex])))};var q=new URLSearchParams(location.search);var l=q.get("look"),a=q.get("accent");if(l==="light"||l==="dark")localStorage.setItem(${JSON.stringify(LOOK_KEY)},l);if(a&&A[a])localStorage.setItem(${JSON.stringify(ACCENT_KEY)},a);l=localStorage.getItem(${JSON.stringify(LOOK_KEY)});a=localStorage.getItem(${JSON.stringify(ACCENT_KEY)});if(l!=="light"&&l!=="dark")l=${JSON.stringify(DEFAULT_LOOK)};if(!A[a])a=${JSON.stringify(DEFAULT_ACCENT)};document.documentElement.setAttribute("data-accent",a);apply(l,A[a])}catch(e){}})();`;
