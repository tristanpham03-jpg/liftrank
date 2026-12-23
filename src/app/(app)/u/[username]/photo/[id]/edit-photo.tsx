"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe, Lock, Rss, Trash2, UsersRound } from "lucide-react";
import { deletePhotoAction, updatePhotoAction } from "@/app/(app)/photos/actions";
import { PhotoDetails, canSave, type Details } from "@/app/(app)/photos/photo-details";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FormMessage } from "@/components/ui/form";
import { photoAudienceLabel, poseLabel } from "@/lib/community/progress";

const ICON = { only: Lock, friends: UsersRound, followers: Rss, community: Globe };

/** Your own photo: who can see it, always in view; change any of it, or delete it. */
export function EditPhoto({ id, saved, back }: { id: string; saved: Omit<Details, "confirmBroad">; back: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Details | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dialog, ask] = useConfirm();
  const Icon = ICON[saved.audience ?? "only"];

  const save = () =>
    start(async () => {
      if (!editing) return;
      setError(null);
      const res = await updatePhotoAction(id, editing).catch(() => null);
      if (res?.ok) setEditing(null);
      else setError(res?.error ?? "That didn’t save. Check your connection and try again.");
    });

  async function remove() {
    const ok = await ask({
      title: "Delete this photo?",
      body: "It’s removed from SBLift for good. Copies someone already saved, like screenshots, can’t be removed.",
      confirm: "Delete photo",
      danger: true,
    });
    if (ok !== true) return;
    start(async () => {
      setError(null);
      const res = await deletePhotoAction(id).catch(() => null);
      if (res?.ok) router.replace(back);
      else setError(res?.error ?? "That didn’t delete. Check your connection and try again.");
    });
  }

  return (
    <div className="p-4">
      {dialog}
      {editing ? (
        <>
          <PhotoDetails value={editing} onChange={setEditing} saved={saved.audience} disabled={pending} />
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <Button variant="secondary" disabled={pending} onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button disabled={pending || !canSave(editing, saved.audience)} onClick={save}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-[15px]" data-testid="photo-audience">
              <Icon size={17} className="shrink-0 text-fg-2" aria-hidden />
              <span className="font-semibold">{photoAudienceLabel(saved.audience)}</span>
              <span className="text-fg-2">{poseLabel(saved.pose)}</span>
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Delete photo" disabled={pending} onClick={() => void remove()}>
                <Trash2 size={19} />
              </Button>
              <Button variant="secondary" disabled={pending} onClick={() => setEditing({ ...saved, confirmBroad: false })}>
                Change
              </Button>
            </div>
          </div>
        </>
      )}
      <div className="mt-3 empty:mt-0">
        <FormMessage>{error}</FormMessage>
      </div>
    </div>
  );
}
