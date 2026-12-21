import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FixturesBanner, PostAuthor, PostMeta } from "@/components/community/post-card";
import { ReportButton } from "@/components/report-button";
import { PageHeader } from "@/components/ui/misc";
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
      <PageHeader title="Post" back="/community" />
      {source.kind === "fixtures" ? <FixturesBanner /> : null}
      <article className="glass rounded-[var(--radius-panel)] p-4">
        <PostAuthor post={post} />
        {post.removed ? (
          <p className="mt-3 text-fg-3 italic">A moderator removed this post. Only you can see that it existed.</p>
        ) : (
          <p className="mt-3 whitespace-pre-wrap break-words text-[16px] leading-relaxed" data-testid="post-body">
            {post.body}
          </p>
        )}
        <div className="mt-4">
          <PostMeta post={post} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-3">
          {post.mine ? (
            <DeletePostButton postId={post.id} />
          ) : (
            <ReportButton targetType="post" targetId={post.id} what="post" send={reportAction.bind(null, "post", post.id)} />
          )}
        </div>
      </article>

      <Comments
        postId={post.id}
        postMine={post.mine}
        open={post.comments_enabled && !post.removed}
        threads={threadComments(post.comments)}
      />
    </>
  );
}
