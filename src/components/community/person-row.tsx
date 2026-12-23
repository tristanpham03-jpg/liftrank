"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { followAction } from "@/app/(app)/community/actions";
import { removeFollower } from "@/app/(app)/community/people/actions";
import { AddFriendButton } from "@/app/(app)/friends/friends-client";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { VerifiedBadge } from "./verified";
import { followersLabel, type NearPerson, type PersonCard } from "@/lib/community/people";

/**
 * People in a list, each with Follow (or Add friend, where the profile isn't public). Following someone keeps them
 * in the list until you leave the page, so a mistaken tap can be undone in place.
 */
export function PeopleList({ people, removable = false }: { people: (PersonCard | NearPerson)[]; removable?: boolean }) {
  // The list as it was when the page opened: a refresh after following would otherwise drop the row under your finger.
  const [shown] = useState(people);
  const [gone, setGone] = useState<string[]>([]);
  return (
    <ul className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[var(--radius-panel)]" data-testid="people">
      {shown
        .filter((p) => !gone.includes(p.id))
        .map((p) => (
          <PersonRow key={p.id} person={p} onRemoved={removable ? () => setGone((g) => [...g, p.id]) : undefined} />
        ))}
    </ul>
  );
}

function PersonRow({ person: p, onRemoved }: { person: PersonCard | NearPerson; onRemoved?: () => void }) {
  const name = p.display_name || p.username;
  const [dialog, ask] = useConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="px-4 py-3" data-testid="person">
      {dialog}
      <div className="flex items-center gap-3">
        <Link href={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={name} seed={p.id} path={p.avatar_path} size={46} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-semibold">{name}</span>
              <VerifiedBadge id={p.id} />
            </span>
            <span className="block truncate text-sm text-fg-2">
              @{p.username}
              {p.followers ? <span className="tabular"> · {followersLabel(p.followers)}</span> : null}
            </span>
            {"place" in p && p.match !== "gym" ? (
              <span className="block truncate text-sm text-fg-2">
                {p.place}
                {p.within ? `, within ${p.within} miles` : null}
              </span>
            ) : null}
            {p.bio ? <span className="block truncate text-sm text-fg-3">{p.bio}</span> : null}
          </span>
        </Link>
        {p.can_follow || p.following ? <FollowPill person={p} onError={setError} /> : p.relationship === "self" ? null : <AddFriendButton userId={p.id} initial={p.relationship} />}
      </div>
      {onRemoved ? (
        <button
          type="button"
          disabled={pending}
          className="ml-[58px] flex min-h-9 items-center text-sm text-fg-3 hover:text-fg-2"
          onClick={async () => {
            if (!(await ask({ title: `Remove @${p.username}?`, body: "They stop following you. They aren’t told, and can follow you again. To stop that, block them.", confirm: "Remove", danger: true }))) return;
            start(async () => {
              const r = await removeFollower(p.id);
              if (r.ok) onRemoved();
              else setError(r.error);
            });
          }}
        >
          Remove follower
        </button>
      ) : null}
      {error ? <p className="mt-1 text-right text-[13px] text-danger" role="alert">{error}</p> : null}
    </li>
  );
}

function FollowPill({ person, onError }: { person: PersonCard; onError: (e: string | null) => void }) {
  const [on, setOn] = useState(person.following);
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant={on ? "secondary" : "primary"}
      aria-label={on ? `Following @${person.username}` : `Follow @${person.username}`}
      aria-pressed={on}
      aria-busy={pending || undefined}
      className="min-w-[92px] shrink-0"
      onClick={() => {
        if (pending) return;
        const next = !on;
        onError(null);
        setOn(next);
        start(async () => {
          const r = await followAction(person.username, next);
          if (r.ok) return;
          setOn(!next);
          onError(r.error);
        });
      }}
    >
      {on ? "Following" : "Follow"}
    </Button>
  );
}
