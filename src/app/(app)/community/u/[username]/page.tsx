import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FixturesBanner, PostCard } from "@/components/community/post-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { decodeCursor, encodeCursor } from "@/lib/community/cursor";
import { communitySource } from "@/lib/community/source";
import { FollowButton } from "./follow-button";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  return { title: `@${(await params).username} · Posts` };
}

export default async function UserPostsPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const { username } = await params;
  if (!/^[a-z0-9_]{3,20}$/.test(username)) notFound();
  const source = await communitySource();
  const [person, page, follow] = await Promise.all([
    source.person(username),
    source.userPosts(username, decodeCursor((await searchParams).before)),
    source.followState(username),
  ]);
  if (!person || !page) notFound();
  const more = page.next ? `/community/u/${username}?before=${encodeCursor(page.next)}` : null;

  return (
    <>
      <PageHeader title="Posts" back="/community" />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <section className="glass mb-5 flex items-center gap-3 rounded-[var(--radius-panel)] p-4">
        <Avatar name={person.display_name || person.username} seed={person.id} path={person.avatar_path} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{person.display_name || person.username}</p>
          <p className="truncate text-sm text-fg-3">
            @{person.username}
            {follow?.followers != null ? ` · ${follow.followers} ${follow.followers === 1 ? "follower" : "followers"}` : ""}
            {follow?.friends ? " · Friend" : ""}
          </p>
          {source.kind === "database" ? (
            <Link href={`/u/${person.username}`} className="text-sm text-fg-2 hover:text-fg">
              Profile and lifts
            </Link>
          ) : null}
        </div>
        {follow && (follow.can_follow || follow.following) ? <FollowButton username={person.username} following={follow.following} /> : null}
      </section>

      {page.items.length === 0 ? (
        <EmptyState title="No posts you can see" body="Posts appear here when their audience includes you." />
      ) : (
        <div className="space-y-3">
          {page.items.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
          {more ? (
            <Button asChild variant="secondary" block>
              <Link href={more}>Older posts</Link>
            </Button>
          ) : null}
        </div>
      )}
    </>
  );
}
