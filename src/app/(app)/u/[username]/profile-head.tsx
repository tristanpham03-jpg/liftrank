import Link from "next/link";
import { Clapperboard, MapPin, Settings } from "lucide-react";
import { ShareButton } from "@/components/share-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { communityEnabled } from "@/lib/community/flag";
import { SITE_URL } from "@/lib/env";
import { recordingsEnabled } from "@/lib/recordings/r2";
import type { PublicProfile } from "@/lib/types";
import { ProfileActions } from "./profile-actions";

function Stat({ n, label, href }: { n: number; label: string; href?: string }) {
  const inner = (
    <>
      <span className="num block text-[19px] leading-none">{n}</span>
      <span className="mt-1.5 block text-[13px] text-fg-2">{label}</span>
    </>
  );
  return href ? (
    <Link href={href} className="block min-h-11 flex-1 text-center">
      {inner}
    </Link>
  ) : (
    <span className="block min-h-11 flex-1 text-center">{inner}</span>
  );
}

/** Community on: the profile's header, straight on the page. Picture and counts, who they are, then what you can do. */
export function ProfileHead({ profile, name, isMe, followers }: { profile: PublicProfile; name: string; isMe: boolean; followers: number | null }) {
  return (
    <header className="mb-7 pt-1">
      {isMe ? (
        <div className="-mr-2 mb-1 flex items-center justify-between">
          <p className="truncate text-[17px] font-semibold tracking-[-0.01em]">@{profile.username}</p>
          <div className="flex shrink-0">
            {recordingsEnabled() ? (
              <Button asChild variant="ghost" size="icon" aria-label="Video library">
                <Link href="/recordings">
                  <Clapperboard size={21} strokeWidth={1.8} />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" size="icon" aria-label="Settings">
              <Link href="/settings">
                <Settings size={21} strokeWidth={1.8} />
              </Link>
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-5">
        <Avatar name={name} seed={profile.id} path={profile.avatar_path} size={84} className="shadow-[0_0_0_4px_var(--ring),0_14px_22px_-8px_rgba(8,40,62,0.6)] [--ring:#2a3246] [[data-look=light]_&]:[--ring:#fff]" />
        <div className="flex min-w-0 flex-1">
          {profile.can_see_details ? <Stat n={profile.prs.length} label={profile.prs.length === 1 ? "Record" : "Records"} /> : null}
          {followers != null ? <Stat n={followers} label={followers === 1 ? "Follower" : "Followers"} /> : null}
          <Stat n={profile.friend_count} label={profile.friend_count === 1 ? "Friend" : "Friends"} href={isMe ? "/friends" : undefined} />
        </div>
      </div>
      <h1 className="mt-3.5 truncate text-[20px] font-bold leading-tight tracking-[-0.02em]">{name}</h1>
      {isMe ? null : <p className="truncate text-[15px] text-fg-2">@{profile.username}</p>}
      {profile.bio ? <p className="mt-1.5 text-[15px] leading-[1.45]">{profile.bio}</p> : null}
      {profile.gym ? (
        <p className="mt-1.5 flex items-center gap-1 text-sm text-fg-2">
          <MapPin size={14} className="shrink-0 text-fg-3" aria-hidden />
          <span className="truncate">
            {profile.gym.name}, {profile.gym.city}
          </span>
        </p>
      ) : null}
      <div className={isMe ? "mt-4 flex gap-2 [&>*]:flex-1 [&>button]:h-11 [&>button]:rounded-[var(--radius-control)] [&>button]:text-[15px]" : "mt-4 flex flex-wrap items-start gap-2"}>
        {isMe ? null : <ProfileActions userId={profile.id} username={profile.username} relationship={profile.relationship} friendshipId={profile.friendship_id} />}
        {profile.relationship === "blocked" || !communityEnabled() ? null : (
          <Button asChild variant="secondary">
            <Link href={`/community/u/${profile.username}`}>Posts</Link>
          </Button>
        )}
        {isMe ? (
            <ShareButton url={`${SITE_URL}/u/${profile.username}`} title={`${name} on SBLift`} label="Share profile" event="profile_shared" size="sm" variant="secondary" />
        ) : null}
      </div>
    </header>
  );
}
