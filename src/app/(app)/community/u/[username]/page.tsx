import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmptySheet, FixturesBanner, PageBar, PostList } from "@/components/community/post-card";
import { BackButton } from "@/components/nav/back-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
  const { before } = await searchParams;
  // Posts live on the profile now; this page is kept for old links and the development fixtures.
  if (source.kind === "database") redirect(`/u/${username}?tab=posts${before ? `&before=${encodeURIComponent(before)}` : ""}`);
  const [person, page, follow] = await Promise.all([
    source.person(username),
    source.userPosts(username, decodeCursor(before)),
    source.followState(username),
  ]);
  if (!person || !page) notFound();
  const more = page.next ? `/community/u/${username}?before=${encodeCursor(page.next)}` : null;

  const name = person.display_name || person.username;
  const canFollow = follow && (follow.can_follow || follow.following);

  return (
    <>
      <PageBar title={`@${person.username}`} back={<BackButton fallback="/community" />} />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <section className="pb-5 pt-2">
        <div className="flex items-center gap-4">
          <Avatar name={name} seed={person.id} path={person.avatar_path} size={76} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[22px] font-bold tracking-[-0.02em]">{name}</h2>
            <p className="mt-0.5 text-[15px] text-fg-2">
              {follow?.followers != null ? (
                <>
                  <span className="font-semibold text-fg tabular">{follow.followers}</span> {follow.followers === 1 ? "follower" : "followers"}
                </>
              ) : null}
              {follow?.friends ? `${follow.followers != null ? " · " : ""}Friend` : ""}
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2 [&>*]:flex-1">
          {canFollow ? <FollowButton username={person.username} following={follow.following} /> : null}
        </div>
      </section>

      {page.items.length === 0 ? (
        <EmptySheet title="No posts you can see" body="Posts appear here when their audience includes you." />
      ) : (
        <>
          <PostList posts={page.items} />
          {more ? (
            <Button asChild variant="secondary" block className="mt-4">
              <Link href={more}>Older posts</Link>
            </Button>
          ) : null}
        </>
      )}
    </>
  );
}
