"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage, Label, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { AUDIENCES, CATEGORIES, POST_MAX, defaultAudience, needsBroadConfirm } from "@/lib/community/rules";
import type { Audience, FeedbackCategory } from "@/lib/community/types";
import { createPostAction } from "../actions";

const chip = (on: boolean) =>
  cn("rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", on ? "border-transparent pearl" : "border-white/10 text-fg-2 hover:text-fg");

/** Text post: words, optional feedback focus, audience (shown plainly), publish. */
/** `clientId`: made on the server once per composer, so a retried or double-tapped Publish makes one post. */
export function Composer({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(createPostAction, null);
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [audience, setAudience] = useState<Audience>(defaultAudience("text"));
  const [confirmBroad, setConfirmBroad] = useState(false);
  const broad = needsBroadConfirm(category, audience);
  const explain = AUDIENCES.find((a) => a.value === audience)?.explain;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="category" value={category ?? ""} />
      <input type="hidden" name="audience" value={audience} />

      <div>
        <Label htmlFor="post-body">Post</Label>
        <Textarea
          id="post-body"
          name="body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={POST_MAX}
          rows={6}
          placeholder="What are you working on?"
          required
        />
        <p className="mt-1 text-right text-xs text-fg-3 tabular">
          {body.length}/{POST_MAX}
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Looking for feedback? (optional)</legend>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={chip(category === null)}>
            Just sharing
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => setCategory(c.value)} className={chip(category === c.value)}>
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Who can see this</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Audience">
          {AUDIENCES.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={audience === a.value}
              onClick={() => {
                setAudience(a.value);
                setConfirmBroad(false);
              }}
              className={chip(audience === a.value)}
            >
              {a.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-fg-2" data-testid="audience-explain">
          {explain}
        </p>
        {broad ? (
          <label className="mt-3 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 p-3 text-sm">
            <input type="checkbox" name="confirmBroad" checked={confirmBroad} onChange={(e) => setConfirmBroad(e.target.checked)} className="mt-0.5" />
            <span>
              Share this physique post with <strong>{audience === "community" ? "everyone signed in to SBLift" : "your followers and friends"}</strong>,
              not just friends. People can screenshot anything they can see.
            </span>
          </label>
        ) : null}
      </fieldset>

      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" name="comments" defaultChecked />
        Allow comments
      </label>

      <FormMessage>{state?.error}</FormMessage>
      <Button type="submit" block size="lg" disabled={pending || !body.trim() || (broad && !confirmBroad)}>
        {pending ? "Publishing…" : `Publish to ${AUDIENCES.find((a) => a.value === audience)?.label}`}
      </Button>
    </form>
  );
}
