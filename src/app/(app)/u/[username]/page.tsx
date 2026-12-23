import type { Metadata } from "next";
import { BackButton } from "@/components/nav/back-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clapperboard, MapPin, Settings } from "lucide-react";
import { recordingsEnabled } from "@/lib/recordings/r2";
import { communityEnabled, newLook } from "@/lib/community/flag";
import { ShareButton } from "@/components/share-button";
import { ReportButton } from "@/components/report-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass";
import { requireProfile, rpc } from "@/lib/data";
import { SITE_URL } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { PublicProfile } from "@/lib/types";
import { CommunityProfile } from "./community-profile";
import { ProfileHead } from "./profile-head";
import { ProfileLifts } from "./profile-lifts";
import { ProfileActions } from "./profile-actions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${username}` };
}

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string; before?: string }>;
}) {
  const { username } = await params;
  const me = await requireProfile();
  const supabase = await createClient();
  const profile = await rpc<PublicProfile | null>(supabase, "get_profile", {
    p_username: decodeURIComponent(username),
  });
  if (!profile) notFound();
  if (communityEnabled()) return <CommunityProfile profile={profile} me={me} query={await searchParams} />;
  const isMe = profile.relationship === "self";
  const name = profile.display_name || profile.username;

  return (
    <>
      {isMe ? null : <BackButton fallback="/friends" />}
      {newLook() ? (
        <ProfileHead profile={profile} name={name} isMe={isMe} />
      ) : (
      <GlassCard glow as="div" className="mb-8 animate-rise">
        <div className="p-5">
          <header className="flex items-start gap-4">
            <Avatar
              name={name}
              seed={profile.id}
              path={profile.avatar_path}
              size={64}
              className="ring-1 ring-white/15"
            />
            <div className="min-w-0 flex-1 pt-0.5">
              <h1 className="truncate text-[26px] font-bold leading-tight tracking-[-0.025em]">
                {name}
              </h1>
              <p className="truncate text-fg-2">@{profile.username}</p>
              {profile.gym ? (
                <p className="mt-1 flex items-center gap-1 truncate text-sm text-fg-2">
                  <MapPin size={14} className="shrink-0 text-fg-3" aria-hidden />
                  <span className="truncate">
                    {profile.gym.name}, {profile.gym.city}
                  </span>
                </p>
              ) : null}
              {isMe ? (
                <Link
                  href="/friends"
                  className="tap mt-1 inline-block text-sm text-fg-3 hover:text-fg-2"
                >
                  {profile.friend_count}{" "}
                  {profile.friend_count === 1 ? "friend" : "friends"}
                </Link>
              ) : (
                <p className="mt-1 text-sm text-fg-3">
                  {profile.friend_count}{" "}
                  {profile.friend_count === 1 ? "friend" : "friends"}
                </p>
              )}
            </div>
            {isMe ? (
              <div className="-mr-2 -mt-1 flex">
                <ShareButton
                  url={`${SITE_URL}/u/${profile.username}`}
                  title={`${name} on SBLift`}
                  label="Share profile"
                  size="icon"
                  event="profile_shared"
                />
                {recordingsEnabled() ? (
                  <Button asChild variant="ghost" size="icon" aria-label="Video library">
                    <Link href="/recordings">
                      <Clapperboard size={20} />
                    </Link>
                  </Button>
                ) : null}
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  aria-label="Settings"
                >
                  <Link href="/settings">
                    <Settings size={20} />
                  </Link>
                </Button>
              </div>
            ) : null}
          </header>

          {profile.bio ? <p className="mt-4 text-fg-2">{profile.bio}</p> : null}

          {!isMe ? (
            <div className="mt-5">
              <ProfileActions
                userId={profile.id}
                username={profile.username}
                relationship={profile.relationship}
                friendshipId={profile.friendship_id}
              />
            </div>
          ) : null}
        </div>
      </GlassCard>
      )}

      <ProfileLifts profile={profile} me={me} />
      {!isMe ? (
        <div className="mt-8 px-1">
          <ReportButton targetType="profile" targetId={profile.id} what="profile" />
        </div>
      ) : null}
    </>
  );
}
