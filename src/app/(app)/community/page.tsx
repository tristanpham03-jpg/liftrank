import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { CommunityNav } from "@/components/community/community-nav";
import { CommunityWelcome } from "@/components/community/community-welcome";
import { EmptyCommunity, FirstPostCard } from "@/components/community/first-post";
import { EmptySheet, FixturesBanner, PostList } from "@/components/community/post-card";
import { Button } from "@/components/ui/button";
import { decodeCursor, encodeCursor } from "@/lib/community/cursor";
import { FIRST_POST_COOKIE } from "@/lib/community/first-post";
import { communitySource, type CommunitySource } from "@/lib/community/source";
import type { FeedKind } from "@/lib/community/types";
import { getMyProfile } from "@/lib/data";

export const metadata: Metadata = { title: "Community" };

/** Someone who has never posted, on the top of the Community feed, who hasn't closed the card. Never breaks the feed. */
async function neverPosted(source: CommunitySource): Promise<boolean> {
  if ((await cookies()).has(FIRST_POST_COOKIE)) return false;
  try {
    const me = await getMyProfile();
    return Boolean(me?.username) && (await source.userPosts(me!.username!, null))?.items.length === 0;
  } catch {
    return false;
  }
}

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ feed?: string; before?: string }> }) {
  const sp = await searchParams;
  const feed: FeedKind = sp.feed === "following" ? "following" : "community";
  const source = await communitySource();
  const [page, first] = await Promise.all([source.feed(feed, decodeCursor(sp.before)), feed === "community" && !sp.before ? neverPosted(source) : false]);
  const more = page.next ? `/community?${new URLSearchParams({ ...(feed === "following" ? { feed } : {}), before: encodeCursor(page.next) })}` : null;

  return (
    <>
      <CommunityWelcome />
      <CommunityNav feed={feed} />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      {page.items.length === 0 ? (
        feed === "following" ? (
          <EmptySheet
            title="Nothing from people you follow yet"
            body="Posts from people you follow and your friends show up here."
            action={
              <Button asChild>
                <Link href="/community/people">Find people</Link>
              </Button>
            }
          />
        ) : sp.before ? (
          <EmptySheet
            title="No older posts"
            body="You’ve seen everything."
            action={
              <Button asChild>
                <Link href="/community">Back to the latest</Link>
              </Button>
            }
          />
        ) : (
          <EmptyCommunity />
        )
      ) : (
        <>
          {first ? <FirstPostCard /> : null}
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
