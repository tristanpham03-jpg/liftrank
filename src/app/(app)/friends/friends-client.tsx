"use client";

import { menuContent, menuDanger, menuItem } from "@/components/ui/menu-styles";
import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { DropdownMenu } from "radix-ui";
import { Check, MoreHorizontal, Search } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm";
import {
  blockUser, cancelFriendRequest, removeFriend, respondFriendRequest, searchUsers, sendFriendRequest, unblockUser,
} from "@/app/(app)/social-actions";
import { VerifiedBadge } from "@/components/community/verified";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Relationship, UserSearchResult } from "@/lib/types";

export function FriendSearch() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    const t = setTimeout(async () => {
      setSearching(true);
      setResults(await searchUsers(query));
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div>
      <div className="relative">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Search people by username"
          className="w-full h-12 rounded-[var(--radius-control)] bg-white/[0.06] border border-white/10 pl-10 pr-3 text-base outline-none focus:border-white/40"
        />
      </div>
      {q.trim().length >= 2 ? (
        <ul className="mt-2 glass rounded-[var(--radius-panel)] divide-y divide-white/[0.06] overflow-hidden" aria-live="polite">
          {results.length === 0 ? (
            <li className="px-4 py-4 text-fg-2">{searching ? "Searching…" : `No one found for “${q.trim()}”.`}</li>
          ) : (
            results.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-4 py-3">
                <Link href={`/u/${u.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={u.display_name || u.username} seed={u.id} path={u.avatar_path} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{u.display_name || u.username}</span>
                      <VerifiedBadge id={u.id} />
                    </span>
                    <span className="block text-sm text-fg-3 truncate">@{u.username}</span>
                  </span>
                </Link>
                <AddFriendButton userId={u.id} initial={u.relationship} />
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

export function AddFriendButton({ userId, initial }: { userId: string; initial: Relationship }) {
  const [rel, setRel] = useState(initial);
  const [shown, show] = useOptimistic(rel);
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // aria-busy until the server has the request (the label shows straight away).
  if (shown === "friends") return <Settled label="Friends" busy={shown !== rel} />;
  if (shown === "outgoing") return <Settled label="Requested" busy={shown !== rel} />;
  if (shown === "self" || shown === "blocked") return null;
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        size="sm"
        variant={shown === "incoming" ? "primary" : "secondary"}
        onClick={() =>
          start(async () => {
            setError(null);
            show(shown === "incoming" ? "friends" : "outgoing");
            const res = await sendFriendRequest(userId);
            if (res.ok) setRel(res.data === "friends" ? "friends" : "outgoing");
            else setError(res.error);
          })
        }
      >
        {shown === "incoming" ? "Accept" : "Add friend"}
      </Button>
      {error ? <span className="mt-1 text-[12px] text-danger" role="alert">{error}</span> : null}
    </span>
  );
}

/** What a request turned into, shown the moment you tap (the list catches up a beat later). */
function Settled({ label, done = true, busy = false }: { label: string; done?: boolean; busy?: boolean }) {
  return (
    <span className="inline-flex h-9 animate-rise items-center gap-1.5 text-sm text-fg-2" role="status" aria-busy={busy || undefined}>
      {done ? <Check size={15} className="text-success" aria-hidden /> : null}
      {label}
    </span>
  );
}

export function FriendRowActions({
  kind,
  friendshipId,
  userId,
  username,
}: {
  kind: "incoming" | "outgoing" | "friend";
  friendshipId: string;
  userId: string;
  username: string;
}) {
  const [outcome, setOutcome] = useOptimistic<string | null>(null);
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (label: string, fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      setOutcome(label);
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong. Try again.");
    });

  if (outcome) return <Settled label={outcome} done={outcome === "Friends"} />;
  const err = error ? <span className="basis-full text-right text-[12px] text-danger" role="alert">{error}</span> : null;
  if (kind === "incoming") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={() => go("Friends", () => respondFriendRequest(friendshipId, true))}>
          Accept
        </Button>
        <Button size="sm" variant="ghost" onClick={() => go("Declined", () => respondFriendRequest(friendshipId, false))}>
          Decline
        </Button>
        {err}
      </div>
    );
  }
  if (kind === "outgoing") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => go("Canceled", () => cancelFriendRequest(friendshipId))}>
          Cancel
        </Button>
        {err}
      </div>
    );
  }
  return <FriendMenu userId={userId} username={username} isFriend />;
}

export function UnblockButton({ userId }: { userId: string }) {
  const [done, setDone] = useOptimistic(false);
  const [, start] = useTransition();
  if (done) return <Settled label="Unblocked" />;
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() =>
        start(async () => {
          setDone(true);
          await unblockUser(userId);
        })
      }
    >
      Unblock
    </Button>
  );
}

/** Remove friend and Block, tucked into a three-dot menu. */
export function FriendMenu({ userId, username, isFriend }: { userId: string; username: string; isFriend: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dialog, ask] = useConfirm();
  const go = async (fn: () => Promise<{ ok: boolean; error?: string }>, confirm: { title: string; body: string; confirm: string }) => {
    if (!(await ask({ ...confirm, danger: true }))) return;
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
    });
  };
  return (
    <>
      {dialog}
      {error ? <span className="sr-only" role="alert">{error}</span> : null}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          disabled={pending}
          className="h-11 w-11 inline-flex shrink-0 items-center justify-center rounded-full text-fg-2 hover:text-fg hover:bg-white/[0.07]"
          aria-label={`More options for @${username}`}
        >
          <MoreHorizontal size={19} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
            {isFriend ? (
              <DropdownMenu.Item className={menuItem} onSelect={() => void go(() => removeFriend(userId), { title: `Remove @${username}?`, body: "You can send a friend request again later.", confirm: "Remove friend" })}>
                Remove friend
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item
              className={menuDanger}
              onSelect={() => void go(() => blockUser(userId), { title: `Block @${username}?`, body: "You won’t see each other’s lifts, profiles or activity. You can unblock them from Friends.", confirm: "Block" })}
            >
              Block
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
