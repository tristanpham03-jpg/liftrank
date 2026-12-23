"use client";

import { Input, Label } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { todayLocal } from "@/lib/dates";
import { PHOTO_AUDIENCES, POSES, isBroad, type PhotoAudience, type Pose } from "@/lib/community/progress";

export type Details = { pose: Pose; takenOn: string; audience: PhotoAudience; confirmBroad: boolean };

/** One choice in a row of them. The dark look needs a lighter chip than bg-elevated to stand out. */
export const segment = (on: boolean) =>
  cn(
    "flex min-h-10 items-center justify-center rounded-[10px] text-sm font-semibold transition-colors",
    on ? "bg-fg/[0.2] text-fg shadow-[0_1px_3px_rgba(15,20,30,0.14)] [[data-look=light]_&]:bg-elevated" : "text-fg-2",
  );

/** Pose, date and who can see it: the same three choices when adding a photo and when changing one. `saved`: the audience it already has. */
export function PhotoDetails({ value, onChange, saved, disabled }: { value: Details; onChange: (d: Details) => void; saved?: PhotoAudience; disabled?: boolean }) {
  const option = PHOTO_AUDIENCES.find((a) => a.value === value.audience)!;
  return (
    <fieldset disabled={disabled} className="space-y-5">
      <div>
        <p id="pose-label" className="mb-2 text-[15px] font-semibold">
          Pose
        </p>
        <div className="grid grid-cols-3 rounded-[13px] bg-fg/[0.06] p-[3px]" role="radiogroup" aria-labelledby="pose-label">
          {POSES.map((p) => (
            <button key={p.value} type="button" role="radio" aria-checked={value.pose === p.value} onClick={() => onChange({ ...value, pose: p.value })} className={segment(value.pose === p.value)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <Label htmlFor="taken-on" className="mb-2 text-[15px] font-semibold text-fg">
          Date taken
        </Label>
        <Input
          id="taken-on"
          type="date"
          required
          min="1950-01-01"
          max={todayLocal()}
          value={value.takenOn}
          onChange={(e) => onChange({ ...value, takenOn: e.target.value })}
          className="min-w-0 appearance-none text-left"
        />
      </div>
      <div>
        <p id="who-label" className="mb-2 text-[15px] font-semibold">
          Who can see it
        </p>
        <div className="grid grid-cols-2 rounded-[13px] bg-fg/[0.06] p-[3px]" role="radiogroup" aria-labelledby="who-label">
          {PHOTO_AUDIENCES.map((a) => (
            <button
              key={a.label}
              type="button"
              role="radio"
              aria-checked={value.audience === a.value}
              onClick={() => onChange({ ...value, audience: a.value, confirmBroad: false })}
              className={segment(value.audience === a.value)}
            >
              {a.label}
            </button>
          ))}
        </div>
        <p className="mt-2.5 text-sm text-fg-2" data-testid="audience-explain">
          {option.explain}
        </p>
        {needsYes(value.audience, saved) ? (
          <label className="mt-3 flex items-start gap-3 rounded-[13px] bg-warning/10 p-3.5 text-sm">
            <input type="checkbox" checked={value.confirmBroad} onChange={(e) => onChange({ ...value, confirmBroad: e.target.checked })} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-accent" />
            <span>
              Share this photo with <strong>{value.audience === "community" ? "everyone signed in to SBLift" : "your followers and friends"}</strong>, not just friends. Each person sees their own
              username across it, but people can still screenshot anything they can see.
            </span>
          </label>
        ) : null}
      </div>
    </fieldset>
  );
}

const needsYes = (a: PhotoAudience, saved?: PhotoAudience) => isBroad(a) && a !== saved;
export const canSave = (d: Details, saved?: PhotoAudience) => Boolean(d.takenOn) && (!needsYes(d.audience, saved) || d.confirmBroad);
