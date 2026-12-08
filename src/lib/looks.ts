/**
 * Alternative looks for the whole app, as CSS token overrides (globals.css,
 * `html[data-look=…]`). Nothing in the components changes per look.
 *
 * To make a look everyone's default once it's approved, change DEFAULT_LOOK.
 * Until then, a look can be tried on one device from Settings → Look, or by
 * opening any page with ?look=ink (or logbook, athletic, glass); the choice is
 * remembered on that device.
 */
export const LOOKS = {
  glass: { label: "Glass", note: "The current look: dark, translucent cards, soft ambient light." },
  ink: { label: "Flat ink", note: "Dark and flat: solid surfaces, hairlines, IBM Plex type, one blue accent." },
  logbook: { label: "Logbook", note: "Light paper and ink, like a training log. Archivo type, cobalt accent." },
  athletic: { label: "Athletic", note: "Graphite with one orange accent and condensed uppercase headings." },
} as const;

export type Look = keyof typeof LOOKS;

export const DEFAULT_LOOK: Look = "glass";

export const LOOK_KEY = "sblift-look";

export const isLook = (v: unknown): v is Look => typeof v === "string" && Object.hasOwn(LOOKS, v);

/** Status-bar / browser chrome color for each look. */
export const LOOK_BG: Record<Look, string> = { glass: "#0F131D", ink: "#0C0E12", logbook: "#F3F1EC", athletic: "#141517" };

/**
 * Runs before first paint (inline in <head>): applies ?look= or the saved look, so a page never
 * flashes the default look first.
 */
export const LOOK_SCRIPT = `(function(){try{var K=${JSON.stringify(LOOK_KEY)},L=${JSON.stringify(Object.keys(LOOKS))},D=${JSON.stringify(DEFAULT_LOOK)};var q=new URLSearchParams(location.search).get("look");if(q&&L.indexOf(q)>=0){localStorage.setItem(K,q)}var v=localStorage.getItem(K);if(L.indexOf(v)<0)v=D;document.documentElement.setAttribute("data-look",v);var B=${JSON.stringify(LOOK_BG)};var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",B[v])}catch(e){}})();`;
