"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Glider } from "@/components/ui/motion";
import { SETTINGS_TABS, type SettingsTab } from "./tabs";

/**
 * Settings in four short tabs instead of one long page. Every tab stays mounted (hidden when not shown), so
 * changes in one tab are still there, and saved together, after visiting another. `?tab=` opens a tab directly.
 */
const Active = createContext<SettingsTab>("profile");

export function SettingsTabs({ initial, children }: { initial: SettingsTab; children: ReactNode }) {
  const [tab, setTab] = useState<SettingsTab>(initial);
  const pick = (t: SettingsTab) => {
    setTab(t);
    // Refresh and back keep the tab, without a navigation.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    window.history.replaceState(window.history.state, "", url);
  };
  return (
    <Active.Provider value={tab}>
      <div
        role="tablist"
        aria-label="Settings"
        className="glide sticky top-[calc(var(--safe-top)+8px)] z-20 mb-6 grid grid-cols-4 gap-1 rounded-[14px] border border-white/10 bg-menu p-1 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.35)]"
      >
        <Glider className="pearl rounded-[10px]" />
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`settings-tab-${t.key}`}
            aria-selected={tab === t.key}
            onClick={() => pick(t.key)}
            className={cn("h-10 rounded-[10px] text-sm font-semibold transition-colors", tab === t.key ? "text-accent-ink" : "text-fg-3 hover:text-fg-2")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {children}
    </Active.Provider>
  );
}

export const useSettingsTab = () => useContext(Active);

/** Content for one tab. Several panels may share a tab; they show in page order. */
export function TabPanel({ tab, children, className }: { tab: SettingsTab; children: ReactNode; className?: string }) {
  const active = useContext(Active);
  return (
    <div role="tabpanel" aria-labelledby={`settings-tab-${tab}`} hidden={active !== tab} className={className}>
      {children}
    </div>
  );
}
