import type { Metadata } from "next";
import Link from "next/link";
import { CommunityNav } from "@/components/community/community-nav";
import { CommunityWelcome } from "@/components/community/community-welcome";
import { EmptySheet, FixturesBanner, PostList } from "@/components/community/post-card";
import { Button } from "@/components/ui/button";
import { decodeCursor, encodeCursor } from "@/lib/community/cursor";
import { communitySource } from "@/lib/community/source";
import type { FeedKind } from "@/lib/community/types";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ feed?: string; before?: string }> }) {
  const sp = await searchParams;
  const feed: FeedKind = sp.feed === "following" ? "following" : "community";
  const source = await communitySource();
  const page = await source.feed(feed, decodeCursor(sp.before));
  const more = page.next ? `/community?${new URLSearchParams({ ...(feed === "following" ? { feed } : {}), before: encodeCursor(page.next) })}` : null;

  return (
    <>
      <CommunityWelcome />
      <CommunityNav feed={feed} />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      {page.items.length === 0 ? (
        <EmptySheet
          title={feed === "following" ? "Nothing from people you follow yet" : "No posts yet"}
          body={feed === "following" ? "Posts from people you follow and your friends show up here." : "Ask a question, share a session or get a form check."}
          action={
            <Button asChild>
              <Link href={feed === "following" ? "/community/people" : "/community/new"}>{feed === "following" ? "Find people" : "New post"}</Link>
            </Button>
          }
        />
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
