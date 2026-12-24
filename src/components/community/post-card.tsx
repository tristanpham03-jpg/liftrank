import Link from "next/link";
import { Globe, MessageCircle, Rss, UsersRound } from "lucide-react";
import { timeAgo } from "@/components/feed/feed";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { personHref } from "@/lib/community/flag";
import { audienceLabel, categoryLabel } from "@/lib/community/rules";
import type { Audience, Post } from "@/lib/community/types";
import { HelpfulCount } from "./helpful";
import { LikeButton } from "./like-button";
import { PostPhotos } from "./post-photos";
import { VerifiedBadge } from "./verified";

export function FixturesBanner() {
  return (
    <p role="note" data-testid="fixtures-banner" className="mb-4 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm text-warning">
      <strong className="font-semibold">Development fixtures.</strong> These people and posts are made up and live only in this
      server’s memory. Nothing you post here is saved.
    </p>
  );
}

/** A Community card. */
export function Sheet({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("glass overflow-hidden rounded-[var(--radius-panel)]", className)} {...props} />;
}

export const AUDIENCE_ICONS: Record<Audience, typeof Globe> = { community: Globe, followers: Rss, friends: UsersRound };

export function PostAuthor({ post }: { post: Post }) {
  const a = post.author;
  const Icon = AUDIENCE_ICONS[post.audience];
  return (
    <div className="flex items-center gap-3">
      <Link href={personHref(a.username)} className="relative z-10 shrink-0 rounded-full" aria-hidden tabIndex={-1}>
        <Avatar name={a.display_name || a.username} seed={a.id} path={a.avatar_path} size={40} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={personHref(a.username)} className="relative z-10 flex max-w-full items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{a.display_name || a.username}</span>
          <VerifiedBadge id={a.id} />
          {a.display_name && a.display_name !== a.username ? <span className="truncate text-sm text-fg-3">@{a.username}</span> : null}
        </Link>
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-tight text-fg-3">
          {timeAgo(post.created_at)}
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            <Icon size={12} aria-hidden />
            {audienceLabel(post.audience)}
          </span>
          {post.category ? (
            <>
              <span aria-hidden>·</span>
              <span className="font-semibold text-accent">{categoryLabel(post.category)}</span>
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}

/** A post in a feed or on a profile. Anywhere that isn't its own link opens the post. */
export function PostCard({ post }: { post: Post }) {
  const href = `/community/p/${post.id}`;
  return (
    <article className="relative pb-3 pt-4" data-testid="post-card">
      <div className="px-4">
        <PostAuthor post={post} />
        <Link href={href} className={cn("block after:absolute after:inset-0 after:content-['']", (post.body || post.removed) && "mt-2.5")} aria-label="Open post">
          {post.removed ? (
            <p className="text-fg-3">Removed by a moderator.</p>
          ) : post.body ? (
            <p className="line-clamp-6 whitespace-pre-wrap break-words text-base leading-[1.45]">{post.body}</p>
          ) : null}
        </Link>
      </div>
      <PostPhotos photos={post.photos} by={post.author.display_name || post.author.username} href={href} className="mt-3" />
      <div className="mt-3 flex min-h-6 items-center justify-between gap-3 px-4 text-fg-2">
        <span className="flex items-center gap-3">
          {post.removed ? null : <LikeButton postId={post.id} liked={post.liked} count={post.like_count} />}
          <span className="inline-flex items-center gap-1.5 text-sm font-medium tabular">
            <MessageCircle size={20} strokeWidth={1.8} aria-hidden />
            {post.comments_enabled ? post.comment_count : "Off"}
            <span className="sr-only">{post.comments_enabled ? (post.comment_count === 1 ? " comment" : " comments") : " comments off"}</span>
          </span>
        </span>
        <HelpfulCount count={post.helpful_count} />
      </div>
    </article>
  );
}

export function PostList({ posts }: { posts: Post[] }) {
  return (
    <div className="space-y-3">
      {posts.map((p) => (
        <Sheet key={p.id}>
          <PostCard post={p} />
        </Sheet>
      ))}
    </div>
  );
}

/** Nothing to show: said on the same card a post would sit on. */
export function EmptySheet({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <Sheet className="px-8 py-14 text-center">
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-[32ch] text-fg-2">{body}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </Sheet>
  );
}

/** Nested Community pages: Back, a centred title, and room for one action. */
export function PageBar({ title, back, action }: { title: string; back: React.ReactNode; action?: React.ReactNode }) {
  return (
    <header className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 pb-1">
      <div className="[&>a]:mb-0">{back}</div>
      <h1 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      <div className="flex justify-end">{action}</div>
    </header>
  );
}
