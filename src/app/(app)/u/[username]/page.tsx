import type { Metadata } from "next";
import { BackButton } from "@/components/nav/back-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Clapperboard, Crown, MapPin, Settings } from "lucide-react";
import { recordingsEnabled } from "@/lib/recordings/r2";
import { communityEnabled } from "@/lib/community/flag";
import { Feed } from "@/components/feed/feed";
import { ShareButton } from "@/components/share-button";
import { ReportButton } from "@/components/report-button";
import { ShareImageButton } from "@/components/share-image-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { requireProfile, rpc } from "@/lib/data";
import { SITE_URL } from "@/lib/env";
import { estimatedMax, formatEstimatedMax, formatLift } from "@/lib/scoring";
import { createClient } from "@/lib/supabase/server";
import type { FeedItem, HomeBoard, HomeData, PublicProfile } from "@/lib/types";
import { Trend } from "@/components/lifts/trend";
import { ProfileHead } from "./profile-head";
import { communitySource } from "@/lib/community/source";
import { ProfileActions } from "./profile-actions";
import { dayKey, formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { getTimeZone } from "@/lib/timezone";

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
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const me = await requireProfile();
  const unit = me.preferred_unit;
  const supabase = await createClient();
  const profile = await rpc<PublicProfile | null>(supabase, "get_profile", {
    p_username: decodeURIComponent(username),
  });
  if (!profile) notFound();
  const isMe = profile.relationship === "self";

  const [feed, home, follow] = await Promise.all([
    profile.can_see_details
      ? rpc<FeedItem[]>(supabase, "get_feed", {
          p_limit: 3,
          p_actor_id: profile.id,
        })
      : Promise.resolve([]),
    isMe ? rpc<HomeData>(supabase, "get_home") : Promise.resolve(null),
    // Community on: the header shows followers. Never worth failing the profile over.
    communityEnabled() && profile.relationship !== "blocked"
      ? communitySource().then((c) => c.followState(profile.username)).catch(() => null)
      : null,
  ]);

  const featured = new Set(profile.featured_exercise_ids);
  const prs = [...profile.prs].sort(
    (a, b) =>
      Number(featured.has(b.exercise_id)) - Number(featured.has(a.exercise_id)),
  );
  const highlights = home
    ? [...home.boards]
        .filter((b) => b.total >= 2)
        .sort((a, b) => a.rank - b.rank || b.total - a.total)
        .slice(0, 4)
    : [];
  const name = profile.display_name || profile.username;
  const [topRecord, ...otherRecords] = prs;
  // Your own records: the best place each one holds on a friends or group board (2+ people).
  const standing = new Map<string, HomeBoard>();
  for (const b of home?.boards ?? []) {
    if (b.total < 2) continue;
    const cur = standing.get(b.exercise_id);
    if (!cur || b.rank < cur.rank || (b.rank === cur.rank && b.total > cur.total)) standing.set(b.exercise_id, b);
  }
  const tz = await getTimeZone();
  // Community on, your own profile: how the top record got there (best estimate per day, the numbers its history page draws).
  let topTrend: number[] = [];
  if (communityEnabled() && isMe && topRecord) {
    const method = topRecord.ranking_method;
    const { data } = await supabase
      .from("lifts")
      .select("score, performed_at")
      .eq("user_id", me.id)
      .eq("exercise_id", topRecord.exercise_id)
      .eq("is_ranked", true)
      .is("invalidated_at", null)
      .not("score", "is", null)
      .order("performed_at", { ascending: false })
      .limit(200);
    const perDay = new Map<string, number>();
    for (const l of (data ?? []).reverse()) {
      const day = dayKey(l.performed_at as string, tz);
      perDay.set(day, Math.max(perDay.get(day) ?? 0, Number(l.score)));
    }
    topTrend = [...perDay.values()].map((v) => (method === "max_reps" ? v : (estimatedMax(v, method, unit) ?? 0)));
  }
  const prDate = (d: string) => formatDate(d, tz);
  // Your own records open that exercise's history (best set, trend, every set); others' open the lift.
  const recordHref = (r: { lift_id: string; exercise_slug: string }) =>
    isMe ? `/lifts/exercise/${r.exercise_slug}` : `/lifts/${r.lift_id}`;

  return (
    <>
      {isMe ? null : <BackButton fallback="/friends" />}
      {communityEnabled() ? (
        <ProfileHead profile={profile} name={name} isMe={isMe} followers={follow?.followers ?? null} />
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

      {profile.titles?.length ? (
        <section className="mb-8" aria-label="Titles">
          <SectionTitle>Titles</SectionTitle>
          <ul className="glass-flat rounded-[18px] divide-y divide-white/[0.06] overflow-hidden">
            {profile.titles.map((t) => (
              <li key={t.board_key} className="flex items-center gap-3 px-4 py-3">
                <Crown size={18} className="shrink-0 text-silver" aria-hidden />
                <Link
                  // A gym board always shows the viewer's own gym, so only link it from your own profile.
                  href={
                    t.kind === "group"
                      ? `/leaderboards?exercise=${t.exercise.slug}&scope=groups&group=${t.group?.id}`
                      : isMe
                        ? `/leaderboards?exercise=${t.exercise.slug}&scope=gym`
                        : `/u/${profile.username}`
                  }
                  className="min-w-0 flex-1"
                >
                  <span className="block truncate font-medium">
                    {t.exercise.name} {t.kind === "group" ? "champion" : "record"}
                  </span>
                  <span className="block truncate text-[13px] text-fg-3">
                    {t.kind === "group" ? t.group?.name : t.gym?.name} · since {prDate(t.since)}
                  </span>
                </Link>
                {t.lift ? <span className="num shrink-0 text-lg">{formatLift(t.lift, t.exercise.ranking_method, unit)}</span> : null}
                {isMe ? (
                  <ShareImageButton
                    src={`/cards/champion?board=${encodeURIComponent(t.board_key)}`}
                    fileName={`sblift-${t.exercise.slug}-champion.png`}
                    title={`${t.exercise.name} champion`}
                    event="champion_card_shared"
                    label={`Share ${t.exercise.name} title`}
                    variant="ghost"
                    iconOnly
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mb-8">
        <SectionTitle
          action={
            isMe && prs.length ? (
              <Link href="/lifts" className="tap text-sm text-fg-2 hover:text-fg">
                All lifts
              </Link>
            ) : undefined
          }
        >
          Records
        </SectionTitle>
        {!profile.can_see_details ? (
          <EmptyState
            title={`${name}'s records aren’t visible to you.`}
            body="They’ve limited who can see their profile."
          />
        ) : topRecord ? (
          <>
            {/* The best record, big; the rest as a case of tiles. Your own show where each one stands among friends. */}
            <GlassCard glow as="article" className="animate-rise">
              <Link href={recordHref(topRecord)} className="relative block overflow-hidden p-5">
                <RecordMark className="comm:hidden pointer-events-none absolute -right-3 -top-2 h-28 text-accent/[0.09]" />
                <div className="relative flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-fill px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-ink">
                    <Crown size={12} aria-hidden />
                    {featured.has(topRecord.exercise_id) ? "Featured" : "Top record"}
                  </span>
                  {topRecord.verification_status === "verified" ? <VerifiedPill /> : null}
                </div>
                <p className="relative mt-4 truncate text-[17px] font-semibold tracking-[-0.01em]">{topRecord.exercise_name}</p>
                <p className="num relative mt-1.5 text-[46px] leading-none">{formatLift(topRecord, topRecord.ranking_method, unit)}</p>
                <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-3">
                  <span>{prDate(topRecord.performed_at)}</span>
                  {formatEstimatedMax(topRecord.score, topRecord.ranking_method, unit) && topRecord.reps !== 1 ? (
                    <span>Est. 1RM {formatEstimatedMax(topRecord.score, topRecord.ranking_method, unit)}</span>
                  ) : null}
                  {standing.get(topRecord.exercise_id) ? <RankChip board={standing.get(topRecord.exercise_id)!} /> : null}
                </div>
                {topTrend.length >= 2 ? (
                  <div className="relative mt-4">
                    <Trend points={topTrend} />
                  </div>
                ) : null}
              </Link>
            </GlassCard>
            {otherRecords.length ? (
              <ul className="mt-2.5 grid grid-cols-2 gap-2.5" data-testid="record-tiles">
                {otherRecords.map((pr, i) => {
                  const e1rm = formatEstimatedMax(pr.score, pr.ranking_method, unit);
                  const board = standing.get(pr.exercise_id);
                  return (
                    <li key={pr.exercise_id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40 + 60}ms` }}>
                      <Link
                        href={recordHref(pr)}
                        className="glass-flat relative flex h-full min-h-[128px] flex-col overflow-hidden rounded-[18px] p-3.5 transition-colors hover:bg-white/[0.04]"
                      >
                        {/* A thin plate-colored edge: records read as a set, not a list. */}
                        <span aria-hidden className="absolute inset-x-3.5 top-0 h-[2px] rounded-b-full bg-accent/40 comm:hidden" />
                        <span className="flex items-start gap-1.5">
                          <span className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium leading-snug text-fg-2">{pr.exercise_name}</span>
                          {pr.verification_status === "verified" ? <BadgeCheck size={15} className="mt-0.5 shrink-0 text-silver" aria-label="Verified" /> : null}
                        </span>
                        <span className="num mt-auto pt-3 text-[24px] leading-none">{formatLift(pr, pr.ranking_method, unit)}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3">
                          {board ? <RankChip board={board} small /> : <span>{prDate(pr.performed_at)}</span>}
                          {!board && e1rm && pr.reps !== 1 ? <span>1RM {e1rm}</span> : null}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        ) : (
          <EmptyState
            title={
              isMe
                ? "Your first lift puts you on the board."
                : `${name} hasn’t shared any lifts yet.`
            }
            action={
              isMe ? (
                <Button asChild>
                  <Link href="/lift/new">Add a lift</Link>
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      {isMe && highlights.length ? (
        <section className="mb-8">
          <SectionTitle>Rankings</SectionTitle>
          <ul className="glass-flat rounded-[18px] divide-y divide-white/[0.06] overflow-hidden">
            {highlights.map((b) => (
              <li
                key={`${b.exercise_id}${b.group_id}`}
                className="flex items-center gap-4 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {b.exercise_name}
                  </span>
                  <span className="block truncate text-[13px] text-fg-3">
                    {b.kind === "friends" ? "Friends" : b.group_name}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span
                    className={
                      b.rank === 1
                        ? "num pearl-text block text-xl leading-none"
                        : "num block text-xl leading-none"
                    }
                  >
                    #{b.rank}
                  </span>
                  <span className="text-[11px] text-fg-3 tabular">
                    of {b.total}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {profile.achievements?.length ? (
        <section className="mb-8" aria-label="Achievements">
          <SectionTitle>Achievements</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {profile.achievements.map((a) => (
              <li
                key={a.id}
                title={a.description}
                className="glass-flat rounded-full px-3 py-1.5 text-sm font-medium text-fg"
              >
                {a.name}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {profile.can_see_details && feed.length ? (
        <section>
          <SectionTitle>Recent activity</SectionTitle>
          <Feed items={feed} unit={unit} meId={me.id} />
        </section>
      ) : null}
      {!isMe ? (
        <div className="mt-8 px-1">
          <ReportButton targetType="profile" targetId={profile.id} what="profile" />
        </div>
      ) : null}
    </>
  );
}

function VerifiedPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2 py-1 text-[11px] font-semibold text-fg-2">
      <BadgeCheck size={12} className="text-silver" aria-hidden />
      Verified
    </span>
  );
}

/** "#2 of 9 friends": where a record stands on its best board. */
function RankChip({ board, small = false }: { board: HomeBoard; small?: boolean }) {
  const where = board.kind === "group" ? (board.group_name ?? "group") : "friends";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-semibold",
        board.rank === 1 ? "bg-accent/15 text-accent" : "bg-white/[0.07] text-fg-2",
        small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-[12px]",
      )}
    >
      {board.rank === 1 ? <Crown size={small ? 11 : 12} aria-hidden /> : null}#{board.rank}
      <span className="max-w-[9rem] truncate font-medium opacity-80">
        of {board.total} {where}
      </span>
    </span>
  );
}

/** SBLift's three-bar mark, as a large watermark behind the top record. */
function RecordMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={className} fill="currentColor">
      <rect x="6" y="17" width="7" height="16" rx="2" />
      <rect x="16.5" y="5" width="7" height="28" rx="2" />
      <rect x="27" y="11" width="7" height="22" rx="2" />
    </svg>
  );
}
