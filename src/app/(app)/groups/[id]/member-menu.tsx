"use client";

import { menuContent, menuDanger, menuItem, menuSeparator } from "@/components/ui/menu-styles";
import { DropdownMenu } from "radix-ui";
import { MoreHorizontal } from "lucide-react";
import { useState, useTransition } from "react";
import { removeMember, setMemberRole } from "@/app/(app)/social-actions";
import { useConfirm } from "@/components/ui/confirm";
import type { GroupRole } from "@/lib/types";

export function MemberMenu({
  groupId,
  userId,
  username,
  theirRole,
  myRole,
}: {
  groupId: string;
  userId: string;
  username: string;
  theirRole: GroupRole;
  myRole: GroupRole;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [dialog, ask] = useConfirm();
  const canRemove = theirRole !== "owner" && (myRole === "owner" || theirRole === "member");
  const isOwner = myRole === "owner";
  if (!canRemove && !isOwner) return null;

  async function act(fn: () => Promise<{ ok: boolean; error?: string }>, confirm?: { title: string; body: string; confirm: string; danger?: boolean }) {
    if (confirm && !(await ask(confirm))) return;
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
    });
  }


  return (
    <>
      {dialog}
      {error ? <span className="sr-only" role="alert">{error}</span> : null}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          disabled={pending}
          className="h-11 w-11 inline-flex items-center justify-center rounded-full text-fg-3 hover:text-fg hover:bg-white/[0.07]"
          aria-label={`Manage @${username}`}
        >
          <MoreHorizontal size={18} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
            {isOwner && theirRole === "member" ? (
              <DropdownMenu.Item className={menuItem} onSelect={() => void act(() => setMemberRole(groupId, userId, "admin"))}>
                Make admin
              </DropdownMenu.Item>
            ) : null}
            {isOwner && theirRole === "admin" ? (
              <DropdownMenu.Item className={menuItem} onSelect={() => void act(() => setMemberRole(groupId, userId, "member"))}>
                Remove admin role
              </DropdownMenu.Item>
            ) : null}
            {isOwner ? (
              <DropdownMenu.Item
                className={menuItem}
                onSelect={() =>
                  void act(() => setMemberRole(groupId, userId, "owner"), { title: `Make @${username} the owner?`, body: "You’ll become an admin.", confirm: "Transfer ownership" })
                }
              >
                Transfer ownership
              </DropdownMenu.Item>
            ) : null}
            {canRemove ? (
              <>
              {isOwner ? <DropdownMenu.Separator className={menuSeparator} /> : null}
              <DropdownMenu.Item
                className={menuDanger}
                onSelect={() => void act(() => removeMember(groupId, userId), { title: `Remove @${username}?`, body: "They’ll be removed from this group.", confirm: "Remove from group", danger: true })}
              >
                Remove from group
              </DropdownMenu.Item>
              </>
            ) : null}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </>
  );
}
