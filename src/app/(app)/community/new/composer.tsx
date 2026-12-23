"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { AUDIENCE_ICONS, Sheet } from "@/components/community/post-card";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { preparePhoto, type PreparedPhoto } from "@/lib/community/photo";
import { AUDIENCES, CATEGORIES, PHOTOS_MAX, POST_MAX, defaultAudience, needsBroadConfirm } from "@/lib/community/rules";
import type { Audience, FeedbackCategory, NewPhoto } from "@/lib/community/types";
import { createClient } from "@/lib/supabase/client";
import { createPostAction } from "../actions";

/** `path`: set once uploaded, so publishing again after an error doesn't send the file twice. */
type Picked = PreparedPhoto & { key: string; preview: string; path?: string };

const chip = (on: boolean) =>
  cn("min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors", on ? "border-transparent pearl" : "border-line text-fg-2 hover:text-fg");

/**
 * Words, photos, or both; optional feedback focus; who sees it, said plainly.
 * `clientId`: made on the server once per composer, so a retried or double-tapped Publish makes one post.
 */
export function Composer({ clientId, userId, canAddPhotos = true }: { clientId: string; userId: string; canAddPhotos?: boolean }) {
  const [state, action, pending] = useActionState(createPostAction, null);
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  // Null until they choose: the default follows what the post is (words → Community, photos → Friends).
  const [chosen, setChosen] = useState<Audience | null>(null);
  const [confirmBroad, setConfirmBroad] = useState(false);
  const [comments, setComments] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const audience = chosen ?? defaultAudience(photos.length ? "media" : "text");
  const broad = needsBroadConfirm(category, audience);
  const option = AUDIENCES.find((a) => a.value === audience)!;
  const busy = pending || uploading;

  async function pick(files: File[]) {
    setError(null);
    const room = PHOTOS_MAX - photos.length;
    if (files.length > room) setError(`A post can have up to ${PHOTOS_MAX} photos.`);
    setPreparing(true);
    for (const file of files.slice(0, room)) {
      try {
        if (file.size > 40 * 1024 * 1024) throw new Error("too large");
        const p = await preparePhoto(file);
        const preview = URL.createObjectURL(p.blob);
        urls.current.push(preview);
        setPhotos((list) => [...list, { ...p, key: crypto.randomUUID(), preview }]);
      } catch {
        setError("Couldn’t use one of those photos. Try a JPEG or PNG.");
      }
    }
    setPreparing(false);
  }

  function remove(p: Picked) {
    setPhotos((list) => list.filter((x) => x.key !== p.key));
    if (p.path) void createClient().storage.from("post-photos").remove([p.path]);
  }

  async function publish() {
    setError(null);
    const ready: NewPhoto[] = [];
    if (photos.length) {
      setUploading(true);
      try {
        const bucket = createClient().storage.from("post-photos");
        const paths = await Promise.all(
          photos.map(async (p) => {
            if (p.path) return p.path;
            const path = `${userId}/${crypto.randomUUID()}.${p.ext}`;
            const { error: failed } = await bucket.upload(path, p.blob, { contentType: p.blob.type, upsert: false, cacheControl: "3600" });
            if (failed) throw new Error(failed.message);
            setPhotos((list) => list.map((x) => (x.key === p.key ? { ...x, path } : x)));
            return path;
          }),
        );
        photos.forEach((p, i) => ready.push({ path: paths[i], width: p.width, height: p.height }));
      } catch {
        setError("Your photos didn’t upload. Check your connection and publish again.");
        return;
      } finally {
        setUploading(false);
      }
    }
    const form = new FormData();
    form.set("clientId", clientId);
    form.set("body", body);
    form.set("category", category ?? "");
    form.set("audience", audience);
    form.set("photos", JSON.stringify(ready));
    if (comments) form.set("comments", "on");
    if (confirmBroad) form.set("confirmBroad", "on");
    startTransition(() => action(form));
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void publish();
      }}
    >
      <Sheet className="divide-y divide-line">
        <div className="pb-3 pt-4">
          <label htmlFor="post-body" className="sr-only">
            Post
          </label>
          <textarea
            id="post-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={POST_MAX}
            rows={4}
            placeholder="What are you working on?"
            className="block field-sizing-content min-h-24 w-full resize-none border-0 bg-transparent px-4 text-[18px] leading-[1.45] placeholder:text-fg-3 focus-visible:shadow-none!"
          />
          {photos.length ? (
            <ul className="mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" aria-label="Photos">
              {photos.map((p, i) => (
                <li key={p.key} className="relative shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.preview} alt={`Photo ${i + 1}`} className="h-44 w-auto max-w-[260px] rounded-[14px] object-cover" />
                  <button
                    type="button"
                    aria-label={`Remove photo ${i + 1}`}
                    disabled={busy}
                    onClick={() => remove(p)}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#000]/65 text-[#fff] after:absolute after:-inset-2 after:content-['']"
                  >
                    <X size={15} strokeWidth={2.4} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-2 flex min-h-11 items-center justify-between px-4">
            {canAddPhotos ? (
              <>
                <input
                  ref={input}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Photo files"
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = "";
                    if (files.length) void pick(files);
                  }}
                />
                <button
                  type="button"
                  disabled={busy || preparing || photos.length >= PHOTOS_MAX}
                  onClick={() => input.current?.click()}
                  className="-ml-1 inline-flex min-h-11 items-center gap-2 px-1 text-[15px] font-semibold text-accent disabled:text-fg-3"
                >
                  <ImagePlus size={21} strokeWidth={1.9} aria-hidden />
                  {preparing ? "Adding…" : photos.length ? `${photos.length} of ${PHOTOS_MAX} photos` : "Add photos"}
                </button>
              </>
            ) : (
              <span className="text-sm text-fg-3">Photos need the staging database.</span>
            )}
            {body.length > POST_MAX - 200 ? (
              <span className="text-xs text-fg-3 tabular">
                {body.length}/{POST_MAX}
              </span>
            ) : null}
          </div>
        </div>

        <fieldset className="py-4">
          <legend className="sr-only">Who can see this</legend>
          <p aria-hidden className="mb-2.5 px-4 text-[15px] font-semibold">
            Who can see this
          </p>
          <div className="mx-4 grid grid-cols-3 rounded-[13px] bg-fg/[0.06] p-[3px]" role="radiogroup" aria-label="Audience">
            {AUDIENCES.map((a) => {
              const Icon = AUDIENCE_ICONS[a.value];
              const on = audience === a.value;
              return (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setChosen(a.value);
                    setConfirmBroad(false);
                  }}
                  className={cn("flex min-h-10 items-center justify-center gap-1.5 rounded-[10px] text-sm font-semibold transition-colors", on ? "bg-elevated text-fg shadow-[0_1px_3px_rgba(15,20,30,0.14)]" : "text-fg-2")}
                >
                  <Icon size={15} strokeWidth={2} aria-hidden className="shrink-0 max-[374px]:hidden" />
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 px-4 text-sm text-fg-2" data-testid="audience-explain">
            {option.explain}
          </p>
          {broad ? (
            <label className="mx-4 mt-3 flex items-start gap-3 rounded-[13px] bg-warning/10 p-3.5 text-sm">
              <input type="checkbox" checked={confirmBroad} onChange={(e) => setConfirmBroad(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-accent" />
              <span>
                Share this physique post with <strong>{audience === "community" ? "everyone signed in to SBLift" : "your followers and friends"}</strong>, not
                just friends.{photos.length ? " Each person sees their own username across the photos, but people can still screenshot" : " People can screenshot"} anything they can see.
              </span>
            </label>
          ) : null}
        </fieldset>

        <fieldset className="py-4">
          <legend className="sr-only">Looking for feedback? (optional)</legend>
          <p aria-hidden className="mb-2.5 px-4 text-[15px] font-semibold">
            Looking for feedback? <span className="font-normal text-fg-3">Optional</span>
          </p>
          <div className="flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {CATEGORIES.map((c) => (
              <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => setCategory(category === c.value ? null : c.value)} className={chip(category === c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex min-h-[52px] items-center justify-between gap-3 px-4 text-[15px] font-semibold">
          Allow comments
          <input type="checkbox" role="switch" checked={comments} onChange={(e) => setComments(e.target.checked)} className="peer sr-only" />
          <span
            aria-hidden
            className="relative h-[30px] w-[50px] shrink-0 rounded-full bg-fg/20 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-[26px] after:w-[26px] after:rounded-full after:bg-[#fff] after:shadow-[0_1px_3px_rgba(0,0,0,0.25)] after:transition-transform after:content-[''] peer-checked:bg-accent-fill peer-checked:after:bg-accent-ink peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pearl"
          />
        </label>
      </Sheet>

      <div className="mt-4 space-y-3">
        <FormMessage>{error ?? state?.error}</FormMessage>
        <Button type="submit" block size="lg" disabled={busy || preparing || (!body.trim() && photos.length === 0) || (broad && !confirmBroad)}>
          {uploading ? "Uploading photos…" : pending ? "Publishing…" : `Publish to ${option.label}`}
        </Button>
      </div>
    </form>
  );
}
