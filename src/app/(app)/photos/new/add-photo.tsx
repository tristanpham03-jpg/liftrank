"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { Sheet } from "@/components/community/post-card";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { preparePhoto, type PreparedPhoto } from "@/lib/community/photo";
import { PROGRESS_BUCKET, smallPath, type Pose } from "@/lib/community/progress";
import { todayLocal } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import { addPhotoAction } from "../actions";
import { PhotoDetails, canSave, type Details } from "../photo-details";

const SMALL_PX = 480;
/** `path`: set once uploaded, so saving again after an error doesn't send it twice. */
type Picked = PreparedPhoto & { small: PreparedPhoto; preview: string; path?: string };

export function AddPhoto({ userId, pose, done }: { userId: string; pose: Pose; done: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  const [photo, setPhoto] = useState<Picked | null>(null);
  // The date is filled in when a photo is chosen: "today" is this device's, not the server's.
  const [details, setDetails] = useState<Details>({ pose, takenOn: "", audience: null, confirmBroad: false });
  const [state, setState] = useState<"idle" | "preparing" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function pick(file: File) {
    setError(null);
    setState("preparing");
    try {
      if (file.size > 40 * 1024 * 1024) throw new Error("too large");
      const full = await preparePhoto(file);
      const small = await preparePhoto(full.blob, SMALL_PX);
      const preview = URL.createObjectURL(full.blob);
      urls.current.push(preview);
      if (photo?.path) void createClient().storage.from(PROGRESS_BUCKET).remove([photo.path, smallPath(photo.path)]);
      setPhoto({ ...full, small, preview });
      setDetails((d) => ({ ...d, takenOn: d.takenOn || todayLocal() }));
    } catch {
      setError("Couldn’t use that photo. Try a JPEG or PNG.");
    }
    setState("idle");
  }

  async function save() {
    if (!photo) return;
    setError(null);
    setState("saving");
    let path = photo.path;
    if (!path) {
      path = `${userId}/${crypto.randomUUID()}.${photo.ext}`;
      const bucket = createClient().storage.from(PROGRESS_BUCKET);
      const send = (to: string, p: PreparedPhoto) => bucket.upload(to, p.blob, { contentType: p.blob.type, upsert: false, cacheControl: "3600" });
      const sent = await Promise.all([send(path, photo), send(smallPath(path), photo.small)]).catch(() => null);
      if (!sent || sent.some((r) => r.error)) {
        setError("Your photo didn’t upload. Check your connection and save again.");
        return setState("idle");
      }
      setPhoto({ ...photo, path });
    }
    const res = await addPhotoAction({ path, width: photo.width, height: photo.height }, details).catch(() => null);
    if (!res?.ok) {
      setError(res?.error ?? "That didn’t save. Check your connection and save again.");
      return setState("idle");
    }
    router.replace(done);
  }

  const busy = state !== "idle";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void save();
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        tabIndex={-1}
        aria-label="Photo file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void pick(file);
        }}
      />
      {photo ? (
        <Sheet>
          <div className="relative bg-fg/[0.05]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.preview} alt="Your photo" className="mx-auto max-h-[46dvh] w-auto max-w-full object-contain" />
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="absolute bottom-3 right-3 min-h-11 rounded-full bg-[#000]/65 px-4 text-sm font-semibold text-[#fff]"
            >
              Change photo
            </button>
          </div>
          <div className="p-4">
            <PhotoDetails value={details} onChange={setDetails} disabled={busy} />
          </div>
        </Sheet>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="glass flex aspect-[4/5] max-h-[60dvh] w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-panel)] text-[17px] font-semibold"
        >
          <span className="pearl btn-raised flex h-16 w-16 items-center justify-center rounded-full">
            <Camera size={27} aria-hidden />
          </span>
          {state === "preparing" ? "Opening…" : "Choose a photo"}
        </button>
      )}
      <div className="mt-4 space-y-3">
        <FormMessage>{error}</FormMessage>
        {photo ? (
          <Button type="submit" block size="lg" disabled={busy || !canSave(details)}>
            {state === "saving" ? "Saving…" : state === "preparing" ? "Opening…" : "Save photo"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
