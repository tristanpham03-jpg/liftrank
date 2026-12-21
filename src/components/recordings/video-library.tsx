"use client";

import { Dialog } from "radix-ui";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, Download, Play, Trash2, Video, X } from "lucide-react";
import { deleteRecordings, getPlaybackUrl, getSaveUrls, listLibrary } from "@/app/(app)/recordings/actions";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { MORPH, morph, morphBack, SwapIcon } from "@/components/ui/motion";
import { formatBytes, formatDuration } from "@/lib/recordings/limits";
import { BROWSER_SAVE_MAX, groupLibrary, LIBRARY_BATCH, type LibraryPage, type LibraryRecording, type LibrarySession, type SaveItem } from "@/lib/recordings/library";
import { downloadAll, fetchForShare, saveInApp, saveMode, shareFiles } from "@/lib/recordings/save";
import { cn } from "@/lib/cn";
import { setLabel } from "./add-recording";
import { useUploads } from "./upload-manager";

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Every recording, grouped by the workout it came from. Tap one to watch it; Select picks several
 * (or a whole workout) to delete or save to the camera roll. Nothing downloads until you play or save.
 */
export function VideoLibrary({ initial }: { initial: LibraryPage }) {
  const { subscribe, emit } = useUploads();
  const [items, setItems] = useState(initial.items);
  const [sessions, setSessions] = useState(() => new Map(initial.sessions.map((s) => [s.id, s])));
  const [more, setMore] = useState(initial.more);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [watching, setWatching] = useState<LibraryRecording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState<{ total: number; done: number; files?: File[] } | null>(null);
  const [dialog, ask] = useConfirm();

  // Deleted elsewhere (Settings, an exercise page): leave the library too.
  useEffect(() => subscribe((e) => (e.type === "removed" ? setItems((all) => all.filter((r) => r.id !== e.id)) : undefined)), [subscribe]);

  const groups = useMemo(() => groupLibrary(items, sessions, timeZone()), [items, sessions]);
  const chosen = items.filter((r) => selected.has(r.id));
  const ready = chosen.filter((r) => r.status === "ready");

  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
    setShare(null);
  };

  const loadMore = () =>
    startLoading(async () => {
      const last = items[items.length - 1];
      const res = await listLibrary({ before: last?.created_at });
      if (!res.ok) return setError(res.error);
      setItems((all) => [...all, ...res.data.items.filter((r) => !all.some((x) => x.id === r.id))]);
      setSessions((m) => new Map([...m, ...res.data.sessions.map((s) => [s.id, s] as [string, LibrarySession])]));
      setMore(res.data.more);
    });

  const remove = async (ids: string[]) => {
    if (!ids.length) return;
    const list = items.filter((r) => ids.includes(r.id));
    const bytes = list.reduce((n, r) => n + Number(r.bytes ?? 0), 0);
    const one = list.length === 1;
    if (
      !(await ask({
        title: one ? "Delete this video?" : `Delete ${list.length} videos?`,
        body: `${one ? "It's" : "They're"} deleted for good${bytes ? `, freeing ${formatBytes(bytes)}` : ""}. Your sets and history stay as they are.`,
        confirm: one ? "Delete video" : `Delete ${list.length} videos`,
        danger: true,
      }))
    )
      return;
    // Gone from the screen at once (they come back if the server says no).
    setError(null);
    setNotice(null);
    setItems((all) => all.filter((r) => !ids.includes(r.id)));
    setWatching((w) => (w && ids.includes(w.id) ? null : w));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
    const gone: string[] = [];
    let failure: string | null = null;
    for (let i = 0; i < ids.length; i += LIBRARY_BATCH) {
      const res = await deleteRecordings(ids.slice(i, i + LIBRARY_BATCH));
      if (!res.ok) {
        failure = res.error;
        break;
      }
      gone.push(...res.data.deleted);
    }
    for (const id of gone) emit({ type: "removed", id });
    const kept = list.filter((r) => !gone.includes(r.id));
    if (kept.length) {
      setItems((all) => [...all, ...kept.filter((r) => !all.some((x) => x.id === r.id))].sort((x, y) => y.created_at.localeCompare(x.created_at)));
      setError(failure ?? `${kept.length} couldn't be deleted. Try again.`);
    } else setNotice(gone.length === 1 ? "Video deleted." : `${gone.length} videos deleted.`);
  };

  const save = async (ids: string[]) => {
    setError(null);
    setNotice(null);
    const mode = saveMode();
    const max = mode === "app" ? LIBRARY_BATCH : BROWSER_SAVE_MAX;
    if (ids.length > max) return setError(`Save up to ${max} at a time${mode === "app" ? "" : " from the browser"}.`);
    setBusy(true);
    const res = await getSaveUrls(ids);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    const links: SaveItem[] = res.data;
    if (mode === "app") {
      const out = await saveInApp(links);
      setBusy(false);
      if (out.ok) return setNotice(out.saved === 1 ? "Saved to Photos." : `${out.saved} videos saved to Photos.`);
      return setError(
        out.reason === "outdated"
          ? "Update the SBLift app to save videos to Photos."
          : out.reason === "denied"
            ? "SBLift can't add to Photos. Allow it in Settings → SBLift → Photos."
            : "Couldn't save to Photos. Try again.",
      );
    }
    if (mode === "download") {
      await downloadAll(links);
      setBusy(false);
      return setNotice(links.length === 1 ? "Downloading 1 video." : `Downloading ${links.length} videos.`);
    }
    // Phone browser: fetch first, then a fresh tap opens the share sheet ("Save N Videos").
    setShare({ total: links.length, done: 0 });
    try {
      const files = await fetchForShare(links, (done) => setShare((s) => (s ? { ...s, done } : s)));
      setShare({ total: links.length, done: links.length, files });
    } catch {
      setShare(null);
      setError("Couldn't get the videos. Check your connection and try again.");
    }
    setBusy(false);
  };

  const openShare = async () => {
    if (!share?.files) return;
    const out = await shareFiles(share.files);
    if (out === "failed") setError("This browser can't save videos. Try a computer, or the SBLift app.");
    setShare(null);
    if (out === "shared") setNotice("Done.");
  };

  if (!items.length && !more) {
    return (
      <div className="glass-flat rounded-[18px] px-5 py-8 text-center" data-testid="library-empty">
        <Video size={22} className="mx-auto text-fg-3" aria-hidden />
        <p className="mt-3 font-medium">No videos yet</p>
        <p className="mt-1 text-sm text-fg-3">Film a set during a workout, or add one from an exercise&apos;s history. Videos are private to you.</p>
      </div>
    );
  }

  return (
    <>
      {dialog}
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-fg-3" aria-live="polite">
          {selecting ? (selected.size ? `${selected.size} selected` : "Tap videos to select them") : `${items.length}${more ? "+" : ""} video${items.length === 1 ? "" : "s"}, private to you`}
        </p>
        <Button variant={selecting ? "secondary" : "ghost"} size="sm" onClick={() => (selecting ? stopSelecting() : setSelecting(true))} data-testid="library-select">
          {selecting ? "Done" : "Select"}
        </Button>
      </div>

      <div className="flex flex-col gap-7">
        {groups.map((g) => {
          const ids = g.items.map((r) => r.id);
          const all = ids.every((id) => selected.has(id));
          return (
            <section key={g.key} id={g.session ? `session-${g.session.id}` : undefined} aria-label={`${g.title}, ${g.date}`} data-testid="library-group" className="scroll-mt-20">
              <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                <div className="min-w-0">
                  <h2 className="truncate text-[17px] font-semibold">{g.title}</h2>
                  <p className="text-[13px] text-fg-3" suppressHydrationWarning>
                    {g.date} · {g.items.length} video{g.items.length === 1 ? "" : "s"}
                    {g.session?.status === "active" ? " · in progress" : ""}
                  </p>
                </div>
                {selecting ? (
                  <button type="button" onClick={() => toggle(ids, !all)} className="tap shrink-0 text-sm text-fg-2 hover:text-fg">
                    {all ? "Deselect" : "Select all"}
                  </button>
                ) : null}
              </div>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {g.items.map((r) => (
                  <Tile
                    key={r.id}
                    r={r}
                    selecting={selecting}
                    selected={selected.has(r.id)}
                    onPress={(el) => (selecting ? toggle([r.id], !selected.has(r.id)) : r.status === "ready" ? morph(el, () => setWatching(r)) : void remove([r.id]))}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {more ? (
        <Button variant="ghost" size="sm" className="mt-4" disabled={loading} onClick={loadMore}>
          {loading ? "Loading…" : "Show more"}
        </Button>
      ) : null}
      {!selecting && !share && error ? <p className="mt-3 text-sm text-danger" role="alert">{error}</p> : null}
      {!selecting && !share && notice ? <Confirmed key={notice} text={notice} className="mt-3" /> : null}

      {selecting || share ? (
        <>
          <div className="h-28" aria-hidden />
          <div className="bottom-action fixed inset-x-0 bottom-[calc(var(--nav-height)+12px+var(--safe-bottom))] z-30 flex justify-center px-4 md:bottom-6">
            <div className="glass w-full max-w-[520px] rounded-[20px] p-2.5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.7)]" data-testid="library-actions">
              {error ? <p className="px-2 pb-2 text-[13px] text-danger" role="alert">{error}</p> : notice ? <Confirmed key={notice} text={notice} className="mx-auto mb-2" /> : null}
              {share ? (
                share.files ? (
                  <Button block onClick={() => void openShare()} data-testid="library-share">
                    <Download size={16} aria-hidden />
                    Save {share.total} video{share.total === 1 ? "" : "s"}
                  </Button>
                ) : (
                  <div className="px-2 py-2.5 text-sm text-fg-2" role="status">
                    Getting videos ready… {share.done} of {share.total}
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                      <div className="h-full rounded-full bg-white/60 transition-[width]" style={{ width: `${(share.done / share.total) * 100}%` }} />
                    </div>
                  </div>
                )
              ) : (
                <div className="flex gap-2">
                  <Button variant="secondary" block disabled={busy || !ready.length} onClick={() => void save(ready.map((r) => r.id))} data-testid="library-save">
                    <Download size={16} aria-hidden />
                    Save{ready.length ? ` ${ready.length}` : ""}
                  </Button>
                  <Button variant="danger" block disabled={busy || !chosen.length} onClick={() => void remove(chosen.map((r) => r.id))} data-testid="library-delete">
                    <Trash2 size={16} aria-hidden />
                    Delete{chosen.length ? ` ${chosen.length}` : ""}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}

      {watching ? (
        <Player
          r={watching}
          onClose={() => morphBack(document.querySelector<HTMLElement>(`[data-rec="${watching.id}"]`), () => setWatching(null))}
          onDelete={() => void remove([watching.id])}
          onSave={() => {
            setWatching(null);
            void save([watching.id]);
          }}
        />
      ) : null}
    </>
  );
}

/** A finished save or delete: a check that pulses once. */
function Confirmed({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn("pulse-ok flex w-fit items-center gap-2 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-[13px] font-medium", className)} role="status">
      <Check size={14} className="text-success" aria-hidden />
      {text}
    </p>
  );
}

function Tile({ r, selecting, selected, onPress }: { r: LibraryRecording; selecting: boolean; selected: boolean; onPress: (el: HTMLElement) => void }) {
  const name = r.title ?? r.exercise?.name ?? "Recording";
  const detail = r.status !== "ready" ? "Upload interrupted" : r.set ? setLabel(r.set, false) : r.title && r.exercise ? r.exercise.name : r.draft_ref ? "Current workout" : null;
  return (
    <li>
      <button
        type="button"
        onClick={(e) => onPress(e.currentTarget)}
        data-rec={r.id}
        aria-pressed={selecting ? selected : undefined}
        aria-label={selecting ? `${name}${detail ? `, ${detail}` : ""}` : r.status === "ready" ? `Play ${name}` : `Remove interrupted upload of ${name}`}
        data-testid="library-item"
        className={cn(
          "tap glass-flat relative flex min-h-[118px] w-full flex-col justify-between gap-3 overflow-hidden rounded-[16px] p-3 text-left transition-[box-shadow,transform] duration-150",
          selected && "shadow-[inset_0_0_0_2px_var(--color-accent)]",
          selecting && !selected && "opacity-90",
        )}
      >
        <div className="flex items-start justify-between">
          {/* Play becomes a check when you select it: same place, blurring from one to the other. */}
          <span
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-200",
              selecting && selected ? "bg-accent-fill text-accent-ink" : selecting ? "bg-white/[0.08] text-fg-3 ring-1 ring-inset ring-white/25" : "bg-white/[0.08] text-fg-2",
              r.status !== "ready" && !selecting && "text-warning",
            )}
          >
            <SwapIcon
              on={selecting}
              off={r.status === "ready" ? <Play size={15} className="translate-x-px" /> : <Video size={15} />}
              onIcon={<Check size={15} strokeWidth={3} className={cn("transition-opacity", !selected && "opacity-0")} />}
            />
          </span>
          {r.duration_s && r.status === "ready" ? (
            <span className="num rounded-full bg-black/30 px-2 py-0.5 text-[12px] text-fg-2">{formatDuration(Number(r.duration_s))}</span>
          ) : null}
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 text-[15px] font-medium leading-snug">{name}</p>
          {detail ? <p className={cn("mt-0.5 truncate text-[12px]", r.status !== "ready" ? "text-warning" : "text-fg-3")}>{detail}</p> : null}
        </div>
      </button>
    </li>
  );
}

function Player({ r, onClose, onDelete, onSave }: { r: LibraryRecording; onClose: () => void; onDelete: () => void; onSave: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void getPlaybackUrl(r.id).then((res) => live && (res.ok ? setUrl(res.data.url) : setError(res.error)));
    return () => {
      live = false;
    };
  }, [r.id]);
  const name = r.title ?? r.exercise?.name ?? "Recording";
  return (
    <Dialog.Root open onOpenChange={(o) => (o ? null : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/80 backdrop-blur-[2px]" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[22px] border border-white/10 bg-sheet/95 p-4 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-2xl outline-none"
          aria-describedby={undefined}
          data-testid="library-player"
          style={{ viewTransitionName: MORPH }}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[17px] font-semibold">{name}</Dialog.Title>
              <p className="text-[13px] text-fg-3">{[r.set ? setLabel(r.set) : null, r.title && r.exercise ? r.exercise.name : null].filter(Boolean).join(" · ")}</p>
            </div>
            <Dialog.Close className="tap -mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-3 hover:bg-white/[0.07] hover:text-fg" aria-label="Close">
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>
          <div className="flex min-h-[200px] flex-1 items-center justify-center overflow-hidden rounded-[14px] bg-black">
            {url ? (
              <video key={url} src={url} controls playsInline autoPlay preload="metadata" className="max-h-[65dvh] w-full" onError={() => setFailed(true)} />
            ) : error ? null : (
              <span className="text-sm text-fg-3">Loading…</span>
            )}
          </div>
          {error || failed ? (
            <p className="mt-2 text-sm text-danger" role="alert">
              {error ?? "This video can't play in this browser. MP4 (H.264) plays everywhere; HEVC needs Safari or a recent iPhone."}
            </p>
          ) : null}
          {r.note ? <p className="mt-3 whitespace-pre-wrap text-[14px] text-fg-2">{r.note}</p> : null}
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" block onClick={onSave}>
              <Download size={16} aria-hidden />
              Save
            </Button>
            <Button variant="danger" block onClick={onDelete}>
              <Trash2 size={16} aria-hidden />
              Delete
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
