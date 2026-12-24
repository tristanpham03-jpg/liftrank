import Link from "next/link";
import { Camera, Clapperboard, Columns2, Lock, MapPin, MessageCircle, Settings } from "lucide-react";
import { FollowButton } from "@/app/(app)/community/u/[username]/follow-button";
import { FriendMenu } from "@/app/(app)/friends/friends-client";
import { EmptySheet, PostList, Sheet } from "@/components/community/post-card";
import { VerifiedBadge } from "@/components/community/verified";
import { BackButton } from "@/components/nav/back-button";
import { ReportButton } from "@/components/report-button";
import { ShareButton } from "@/components/share-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { decodeCursor, encodeCursor } from "@/lib/community/cursor";
import { PHOTO_COLUMNS, photoAudienceLabel, photoUrl, poseLabel, type ProgressPhoto } from "@/lib/community/progress";
import { communitySource } from "@/lib/community/source";
import { shortDay } from "@/lib/dates";
import { SITE_URL } from "@/lib/env";
import { recordingsEnabled } from "@/lib/recordings/r2";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile, PublicProfile } from "@/lib/types";
import { ProfileActions } from "./profile-actions";
import { Stat } from "./profile-head";
import { ProfileLifts } from "./profile-lifts";
import { VerifyButton } from "./verify-button";
import { ProfileTabs, type ProfileTab } from "./profile-tabs";

/** Community on: who they are, then Photos, Posts and Lifts. Everything here is only what the person looking may see. */
export async function CommunityProfile({ profile, me, query }: { profile: PublicProfile; me: MyProfile; query: { tab?: string; before?: string } }) {
  const isMe = profile.relationship === "self";
  const blocked = profile.relationship === "blocked";
  const name = profile.display_name || profile.username;
  const base = `/u/${profile.username}`;
  const supabase = await createClient();

  // Row-level security decides which photos and posts are in these. Followers: never worth failing the profile over.
  const [photoRows, postCount, follow] = blocked
    ? [[], null, null]
    : await Promise.all([
        supabase
          .from("progress_photos")
          .select(PHOTO_COLUMNS)
          .eq("user_id", profile.id)
          .order("taken_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(500)
          .then((r) => {
            if (r.error) console.error("[profile] photos", r.error.message);
            return (r.data ?? []) as ProgressPhoto[];
          }),
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("author_id", profile.id)
          .is("removed_at", null)
          .then((r) => r.count),
        communitySource()
          .then((c) => c.followState(profile.username))
          .catch(() => null),
      ]);

  const asked = (["photos", "posts", "lifts"] as const).find((t) => t === query.tab);
  const tab: ProfileTab = blocked ? "lifts" : (asked ?? (photoRows.length ? "photos" : "lifts"));
  const canFollow = Boolean(follow && (follow.can_follow || follow.following));

  return (
    <>
      <header className="pb-5 pt-1">
        {isMe ? (
          <div className="-mr-2 mb-1 flex items-center justify-between">
            <p className="truncate text-[17px] font-semibold tracking-[-0.01em]">@{profile.username}</p>
            <div className="flex shrink-0">
              {recordingsEnabled() ? (
                <Button asChild variant="ghost" size="icon" aria-label="Video library">
                  <Link href="/recordings">
                    <Clapperboard size={20} strokeWidth={1.8} />
                  </Link>
                </Button>
              ) : null}
              <ShareButton url={`${SITE_URL}${base}`} title={`${name} on SBLift`} label="Share profile" event="profile_shared" size="icon" />
              <Button asChild variant="ghost" size="icon" aria-label="Settings">
                <Link href="/settings">
                  <Settings size={20} strokeWidth={1.8} />
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="mb-1 grid min-h-11 grid-cols-[auto_1fr_auto] items-center gap-2 [&>a]:mb-0">
            <BackButton fallback="/community" />
            <p className="truncate text-center text-[17px] font-semibold tracking-[-0.01em]">@{profile.username}</p>
            <span className="flex w-[68px] justify-end">
              {blocked ? null : <FriendMenu userId={profile.id} username={profile.username} isFriend={profile.relationship === "friends"} />}
            </span>
          </div>
        )}
        <div className="flex items-center gap-4">
          <Avatar name={name} seed={profile.id} path={profile.avatar_path} size={84} className="shadow-[0_0_0_4px_var(--ring),0_14px_22px_-8px_rgba(8,40,62,0.6)] [--ring:#2a3246] [[data-look=light]_&]:[--ring:#fff]" />
          <div className="flex min-w-0 flex-1">
            {postCount != null ? <Stat n={postCount} label={postCount === 1 ? "Post" : "Posts"} href={`${base}?tab=posts`} /> : null}
            {follow?.followers != null ? <Stat n={follow.followers} label={follow.followers === 1 ? "Follower" : "Followers"} href={isMe ? "/community/followers" : undefined} /> : null}
            <Stat n={profile.friend_count} label={profile.friend_count === 1 ? "Friend" : "Friends"} href={isMe ? "/friends" : undefined} />
          </div>
        </div>
        <div className="mt-3.5 flex items-center gap-1.5">
          <h1 className="truncate text-[20px] font-bold leading-tight tracking-[-0.02em]">{name}</h1>
          <VerifiedBadge id={profile.id} size={18} />
        </div>
        {profile.bio ? <p className="mt-1 break-words text-[15px] leading-[1.45]">{profile.bio}</p> : null}
        {profile.gym ? (
          <p className="mt-1.5 flex items-center gap-1 text-sm text-fg-2">
            <MapPin size={14} className="shrink-0 text-fg-3" aria-hidden />
            <span className="truncate">
              {profile.gym.name}, {profile.gym.city}
            </span>
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-start gap-2.5">
          {isMe ? (
            <>
              <Button asChild className="flex-1">
                <Link href="/photos/new">
                  <Camera size={19} aria-hidden />
                  Add photo
                </Link>
              </Button>
              <Button asChild variant="secondary" className="flex-1">
                <Link href="/photos/compare">
                  <Columns2 size={18} aria-hidden />
                  Compare
                </Link>
              </Button>
            </>
          ) : (
            <>
              {canFollow ? (
                <div className="min-w-0 flex-1">
                  <FollowButton username={profile.username} following={follow!.following} />
                </div>
              ) : null}
              <ProfileActions menu={false} beside={canFollow} userId={profile.id} username={profile.username} relationship={profile.relationship} friendshipId={profile.friendship_id} />
              {blocked ? null : (
                <Button asChild variant="secondary" size={canFollow ? "icon" : "md"} aria-label={canFollow ? "Message" : undefined} className="shrink-0">
                  <Link href={`/community/messages/${profile.username}`}>
                    <MessageCircle size={19} aria-hidden />
                    {canFollow ? null : "Message"}
                  </Link>
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {blocked ? null : (
        <Sheet className={tab === "photos" ? undefined : "mb-5"}>
          <ProfileTabs base={base} current={tab} />
          {tab === "photos" ? photoRows.length ? <PhotoGrid photos={photoRows} base={base} mine={isMe} /> : <NoPhotos mine={isMe} /> : null}
        </Sheet>
      )}
      {tab === "posts" ? <Posts username={profile.username} before={query.before} base={base} mine={isMe} /> : null}
      {tab === "lifts" ? <ProfileLifts profile={profile} me={me} /> : null}
      {me.is_moderator && !blocked ? (
        <div className="mt-8 px-1">
          <VerifyButton userId={profile.id} username={profile.username} />
        </div>
      ) : null}
      {isMe ? null : (
        <div className="mt-8 px-1">
          <ReportButton targetType="profile" targetId={profile.id} what="profile" />
        </div>
      )}
    </>
  );
}

function PhotoGrid({ photos, base, mine }: { photos: ProgressPhoto[]; base: string; mine: boolean }) {
  return (
    <ul className="grid grid-cols-3 gap-[3px] pt-[3px]" data-testid="photo-grid">
      {photos.map((p) => (
        <li key={p.id}>
          <Link
            href={`${base}/photo/${p.id}`}
            aria-label={`${poseLabel(p.pose)}, ${shortDay(p.taken_on)}${mine ? `, ${photoAudienceLabel(p.audience)}` : ""}`}
            className="relative block aspect-[3/4] overflow-hidden bg-fg/[0.06]"
          >
            {/* Private and already small: the image optimizer must not fetch or cache these. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(p.path, true)} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#000]/65 to-transparent px-2.5 pb-1.5 pt-7 text-[12px] font-semibold text-[#fff]">{shortDay(p.taken_on)}</span>
            {mine && !p.audience ? (
              <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#000]/60 text-[#fff]">
                <Lock size={12} strokeWidth={2.4} aria-hidden />
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NoPhotos({ mine }: { mine: boolean }) {
  return (
    <div className="px-8 py-14 text-center">
      <p className="text-[17px] font-semibold">{mine ? "Add your first photo" : "No photos to show"}</p>
      {mine ? <p className="mx-auto mt-1 max-w-[32ch] text-fg-2">Only you can see a photo until you share it.</p> : null}
    </div>
  );
}

async function Posts({ username, before, base, mine }: { username: string; before?: string; base: string; mine: boolean }) {
  const page = await (await communitySource()).userPosts(username, decodeCursor(before));
  if (!page?.items.length && mine)
    return (
      <EmptySheet
        title="Share your first post"
        body="A question, a form check or how training is going."
        action={
          <Button asChild>
            <Link href="/community/new">New post</Link>
          </Button>
        }
      />
    );
  if (!page?.items.length) return <EmptySheet title="No posts you can see" body="Posts appear here when their audience includes you." />;
  return (
    <>
      <PostList posts={page.items} />
      {page.next ? (
        <Button asChild variant="secondary" block className="mt-4">
          <Link href={`${base}?tab=posts&before=${encodeCursor(page.next)}`}>Older posts</Link>
        </Button>
      ) : null}
    </>
  );
}
