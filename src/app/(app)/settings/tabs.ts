/** The Settings tabs (shared by the server page and the client tab bar). */
export const SETTINGS_TABS = [
  { key: "profile", label: "Profile" },
  { key: "training", label: "Training" },
  { key: "app", label: "App" },
  { key: "account", label: "Account" },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]["key"];
export const isSettingsTab = (v: unknown): v is SettingsTab => SETTINGS_TABS.some((t) => t.key === v);

