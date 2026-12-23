import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HelpfulCount } from "@/components/community/helpful";
import { LikeButton } from "@/components/community/like-button";
import { FixturesBanner, PageBar, PostAuthor, Sheet } from "@/components/community/post-card";
import { PostPhotos } from "@/components/community/post-photos";
import { BackButton } from "@/components/nav/back-button";
import { ReportButton } from "@/components/report-button";
import { communitySource } from "@/lib/community/source";
import { threadComments } from "@/lib/community/rules";
import { reportAction } from "../../actions";
import { Comments, DeletePostButton } from "./post-client";

export const metadata: Metadata = { title: "Post" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const source = await communitySource();
  const post = await source.post(id);
  if (!post) notFound();

  return (
    <>
      <PageBar title="Post" back={<BackButton fallback="/community" />} />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <Sheet className="divide-y divide-line">
        <article className="pb-3 pt-4">
          <div className="px-4">
            <PostAuthor post={post} />
            {post.removed ? (
              <p className="mt-3 text-fg-3">A moderator removed this post. Only you can see that it existed.</p>
            ) : post.body ? (
              <p className="mt-3 whitespace-pre-wrap break-words text-[17px] leading-[1.5]" data-testid="post-body">
                {post.body}
              </p>
            ) : null}
          </div>
          <PostPhotos photos={post.photos} by={post.author.display_name || post.author.username} className="mt-3" />
          <div className="mt-3 flex min-h-9 flex-wrap items-center justify-between gap-3 px-4">
            <span className="flex items-center gap-4">
              {post.removed ? null : <LikeButton postId={post.id} liked={post.liked} count={post.like_count} />}
              <HelpfulCount count={post.helpful_count} />
            </span>
            {post.mine ? (
              <DeletePostButton postId={post.id} />
            ) : (
              <ReportButton targetType="post" targetId={post.id} what="post" send={reportAction.bind(null, "post", post.id)} />
            )}
          </div>
        </article>
        <Comments postId={post.id} postMine={post.mine} open={post.comments_enabled && !post.removed} threads={threadComments(post.comments)} />
      </Sheet>
    </>
  );
}
