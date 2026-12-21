/**
 * Appearance: SBLift has one colour, an icy blue. Each person picks light or dark in Settings → Appearance
 * (saved on that device); DEFAULT_LOOK is what everyone sees until they choose. Any page also takes
 * ?look=light|dark, remembered the same way.
 *
 * Icy blue is too pale to read as text or a thin line on white, so it comes as two tokens:
 *   accent-fill  the icy blue itself: buttons, selected chips, badges. Always with accent-ink (dark) on top.
 *   accent       text, icons, chart lines, bars: a deep version in the light look, the icy blue in the dark one.
 * The dark look's values are the defaults in globals.css.
 */
export const LOOKS = {
  light: { label: "Light", note: "Icy blue on white." },
  dark: { label: "Dark", note: "Icy blue on midnight." },
} as const;
export type Look = keyof typeof LOOKS;

export const DEFAULT_LOOK: Look = "light";
export const LOOK_KEY = "sblift-look";

export const isLook = (v: unknown): v is Look => typeof v === "string" && Object.hasOwn(LOOKS, v);

export const DARK_BG = "#0F131D";

/**
 * Applies a look to <html>: data-look, the light look's colour tokens (set inline, so they win over
 * globals.css), and the browser's theme colour. Returns the background colour. Self-contained on purpose:
 * it also runs as the pre-paint script below, before any module code, so it can't use anything outside itself.
 */
export function applyAppearance(look: string): string {
  const root = document.documentElement;
  const light: Record<string, string> = {
    bg: "#E8F1F6",
    surface: "#F8FBFD",
    elevated: "#FFFFFF",
    sheet: "#F8FBFD",
    menu: "#FFFFFF",
    line: "#CDDCE6",
    fg: "#0F2331",
    "fg-2": "#435766",
    "fg-3": "#5A6D7B",
    accent: "#17648C",
    "accent-fill": "#9BD8F9",
    "accent-ink": "#0B2638",
    pearl: "#0F2331",
    silver: "#435766",
    // Translucent white overlays in components become blue-tinted ones.
    white: "#134B6B",
    success: "#1D7A4B",
    warning: "#8A5009",
    danger: "#B92A38",
    "on-success": "#FFFFFF",
    "on-warning": "#FFFFFF",
  };
  const isLight = look === "light";
  const bg = isLight ? light.bg : "#0F131D";
  for (const n of Object.keys(light)) {
    if (isLight) root.style.setProperty(`--color-${n}`, light[n]);
    else root.style.removeProperty(`--color-${n}`);
  }
  root.style.backgroundColor = bg;
  root.style.colorScheme = isLight ? "light" : "dark";
  root.setAttribute("data-look", look);
  // Community on (html[data-community]), phones: the page is the cards' colour (globals.css), so the browser bar is too.
  const sheet = root.hasAttribute("data-community") && matchMedia("(max-width: 767px)").matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sheet ? root.style.getPropertyValue("--color-surface") || "#1b2131" : bg);
  return bg;
}

/** Reads the saved (or ?look=) choice and applies it; runs inline in <head> before first paint. */
export const LOOK_SCRIPT = `(function(){try{var apply=${applyAppearance.toString()};var l=new URLSearchParams(location.search).get("look");if(l==="light"||l==="dark")localStorage.setItem(${JSON.stringify(LOOK_KEY)},l);l=localStorage.getItem(${JSON.stringify(LOOK_KEY)});if(l!=="light"&&l!=="dark")l=${JSON.stringify(DEFAULT_LOOK)};apply(l)}catch(e){}})();`;
