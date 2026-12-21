import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { timeAgo } from "@/components/feed/feed";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/misc";
import { audienceLabel, categoryLabel } from "@/lib/community/rules";
import type { Post } from "@/lib/community/types";

export function FixturesBanner() {
  return (
    <p role="note" data-testid="fixtures-banner" className="mb-4 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm text-warning">
      <strong className="font-semibold">Development fixtures.</strong> These people and posts are made up and live only in this
      server’s memory. Nothing you post here is saved.
    </p>
  );
}

export function PostMeta({ post }: { post: Post }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge>{audienceLabel(post.audience)}</Badge>
      {post.category ? <Badge tone="accent">{categoryLabel(post.category)}</Badge> : null}
    </div>
  );
}

export function PostAuthor({ post }: { post: Post }) {
  const a = post.author;
  return (
    <div className="flex items-center gap-3">
      <Link href={`/community/u/${a.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={a.display_name || a.username} seed={a.id} path={a.avatar_path} size={36} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{a.display_name || a.username}</span>
          <span className="block truncate text-sm text-fg-3">
            @{a.username} · {timeAgo(post.created_at)}
          </span>
        </span>
      </Link>
    </div>
  );
}

/** A post in a feed or on a profile. The whole card opens the post. */
export function PostCard({ post }: { post: Post }) {
  return (
    <article className="glass relative rounded-[var(--radius-panel)] p-4" data-testid="post-card">
      <PostAuthor post={post} />
      <Link href={`/community/p/${post.id}`} className="mt-3 block after:absolute after:inset-0 after:content-['']" aria-label="Open post">
        {post.removed ? (
          <p className="text-fg-3 italic">Removed by a moderator.</p>
        ) : (
          <p className="whitespace-pre-wrap break-words line-clamp-6">{post.body}</p>
        )}
      </Link>
      <div className="mt-3 flex items-center justify-between gap-3">
        <PostMeta post={post} />
        <span className="inline-flex items-center gap-1 text-sm text-fg-3">
          <MessageCircle size={15} aria-hidden />
          {post.comments_enabled ? post.comment_count : "Off"}
          <span className="sr-only">{post.comments_enabled ? " comments" : " comments off"}</span>
        </span>
      </div>
    </article>
  );
}
