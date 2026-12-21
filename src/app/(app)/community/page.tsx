import type { Metadata } from "next";
import Link from "next/link";
import { CommunityNav } from "@/components/community/community-nav";
import { FixturesBanner, PostCard } from "@/components/community/post-card";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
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
      <PageHeader title="Community" subtitle="Training talk, form checks and questions." />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <CommunityNav feed={feed} />
      {page.items.length === 0 ? (
        <EmptyState
          title={feed === "following" ? "Nothing from people you follow yet" : "No posts yet"}
          body={feed === "following" ? "Posts from people you follow and your friends show up here." : "Be the first to post."}
          action={
            <Button asChild size="sm">
              <Link href="/community/new">New post</Link>
            </Button>
          }
        />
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
