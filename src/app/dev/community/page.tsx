import Link from "next/link";
import { notFound } from "next/navigation";
import { Composer } from "@/app/(app)/community/new/composer";
import { Comments } from "@/app/(app)/community/p/[id]/post-client";
import { EmptyCommunity, FirstPostCard } from "@/components/community/first-post";
import { CommunityNav } from "@/components/community/community-nav";
import { FixturesBanner, PostAuthor, PostList, Sheet } from "@/components/community/post-card";
import { FIXTURE_ME, FixtureCommunity } from "@/lib/community/fixtures";
import { threadComments } from "@/lib/community/rules";

export const dynamic = "force-dynamic";

const VIEWS = ["community", "following", "post", "compose", "first", "empty"] as const;
type View = (typeof VIEWS)[number];

/**
 * Dev-only: the Community screens with development fixtures and no sign-in (`/dev/community?view=post`).
 * Read-only: buttons that save need the signed-in app (/community with COMMUNITY_ENABLED=1 COMMUNITY_FIXTURES=1).
 * Not available in production builds unless LR_DEV_ROUTES=1 (local test runs only).
 */
export default async function DevCommunityPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.LR_DEV_ROUTES !== "1") notFound();
  const v = (await searchParams).view;
  const view: View = VIEWS.includes(v as View) ? (v as View) : "community";
  const store = new FixtureCommunity();
  const me = { id: FIXTURE_ME, username: "you", display_name: "You (fixture)", avatar_path: null };
  const post = store.post("00000000-0000-4000-8000-00000000a001", me)!;

  return (
    <div className="mx-auto w-full max-w-[600px] px-4 py-6">
      <nav className="mb-4 flex flex-wrap gap-3 text-sm text-fg-3">
        {VIEWS.map((x) => (
          <Link key={x} href={`/dev/community?view=${x}`} className={x === view ? "text-fg underline" : "hover:text-fg-2"}>
            {x}
          </Link>
        ))}
      </nav>
      <FixturesBanner />
      {view === "community" || view === "following" ? (
        <>
          <CommunityNav feed={view} />
          <PostList posts={store.feed(view, null, me, 20).items} />
        </>
      ) : view === "first" ? (
        <>
          <CommunityNav feed="community" />
          <FirstPostCard />
          <PostList posts={store.feed("community", null, me, 20).items} />
        </>
      ) : view === "empty" ? (
        <>
          <CommunityNav feed="community" />
          <EmptyCommunity />
        </>
      ) : view === "post" ? (
        <>
          <Sheet className="divide-y divide-line">
            <article className="p-4">
              <PostAuthor post={post} />
              <p className="mt-3 whitespace-pre-wrap break-words text-[17px] leading-[1.5]">{post.body}</p>
            </article>
            <Comments postId={post.id} postMine={false} open threads={threadComments(post.comments)} />
          </Sheet>
        </>
      ) : (
        <Composer clientId="00000000-0000-4000-8000-0000000d0001" userId={FIXTURE_ME} canAddPhotos={false} />
      )}
    </div>
  );
}
