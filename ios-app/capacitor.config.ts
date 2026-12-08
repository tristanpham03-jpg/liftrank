import type { CapacitorConfig } from "@capacitor/cli";

/**
 * SBLift for iPhone. A native shell that loads the production site ("remote mode"): every page, server action,
 * sign-in and security rule is the website's own, so the app and the site can't drift apart. The bundle holds
 * only this config and two local pages (index.html, offline.html): no keys or secrets.
 *
 * SBLIFT_URL overrides the site (e.g. a Vercel preview or a local server) for testing:
 *   SBLIFT_URL=http://192.168.1.20:3000 npx cap sync ios
 */
const SITE = process.env.SBLIFT_URL ?? "https://liftrank-roan.vercel.app";
// Capacitor matches allowNavigation against hostnames (no port).
const host = new URL(SITE).hostname;

const config: CapacitorConfig = {
  appId: "app.sblift.ios",
  appName: "SBLift",
  webDir: "www",
  // The app identifies itself so the site can add native touches (haptics); browsers are unaffected.
  appendUserAgent: "SBLiftApp/0.1",
  backgroundColor: "#E1E3E3",
  zoomEnabled: false,
  server: {
    url: `${SITE}/progress`, // Home
    // Only SBLift opens inside the app; every other site (technique videos, maps) opens in Safari.
    allowNavigation: [host],
    // Shown when the site can't load (offline, DNS, server down); it retries by itself.
    errorPath: "offline.html",
    cleartext: SITE.startsWith("http://"),
  },
  ios: {
    // The site already lays itself out with viewport-fit=cover and safe-area insets.
    contentInset: "never",
    backgroundColor: "#E1E3E3",
    allowsLinkPreview: false,
    preferredContentMode: "mobile",
    scrollEnabled: true,
    // Lets Safari's Web Inspector attach to debug builds only.
    webContentsDebuggingEnabled: process.env.NODE_ENV !== "production",
  },
  plugins: {
    SplashScreen: {
      // The native launch cover (SceneDelegate.swift) holds the launch screen until the first page loads.
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: "#E1E3E3",
      showSpinner: false,
    },
    StatusBar: {
      // Dark text over the light app, drawn over the web view (the site pads for the notch itself).
      style: "LIGHT",
      overlaysWebView: true,
      backgroundColor: "#00000000",
    },
  },
};

export default config;
