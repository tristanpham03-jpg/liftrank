"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { nativeShareFile } from "@/lib/native";

type Kind = "workouts" | "lifts";

/**
 * "Your data": downloads every saved workout set, or every leaderboard lift, as a CSV file.
 * In the iPhone app the web view can't download, so the file goes to the share sheet (Save to Files, Mail, AirDrop).
 */
export function ExportData() {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportCsv(kind: Kind) {
    setBusy(kind);
    setError(null);
    try {
      const res = await fetch(`/settings/export?kind=${kind}`, { cache: "no-store" });
      if (!res.ok) throw new Error(await res.text());
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `SBLift-${kind}.csv`;
      const file = new File([await res.blob()], name, { type: "text/csv" });
      const inApp = await nativeShareFile(file, name);
      if (inApp === "failed") throw new Error("share");
      if (inApp === null) {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch {
      setError("Couldn’t export your data. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="flush glass-flat space-y-3 rounded-[var(--radius-panel)] px-4 py-3.5" aria-labelledby="export-heading">
      <div>
        <h3 id="export-heading" className="font-semibold">
          Your data
        </h3>
        <p className="text-sm text-fg-2">A spreadsheet (CSV) of everything you’ve logged, to keep or open in another app.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="secondary" block onClick={() => exportCsv("workouts")} disabled={busy !== null} data-testid="export-workouts">
          <Download size={16} aria-hidden />
          {busy === "workouts" ? "Preparing…" : "Export workouts"}
        </Button>
        <Button variant="secondary" block onClick={() => exportCsv("lifts")} disabled={busy !== null} data-testid="export-lifts">
          <Download size={16} aria-hidden />
          {busy === "lifts" ? "Preparing…" : "Export leaderboard lifts"}
        </Button>
      </div>
      <FormMessage tone="error">{error}</FormMessage>
    </section>
  );
}
