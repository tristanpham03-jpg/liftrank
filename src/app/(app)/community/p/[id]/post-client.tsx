"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CornerDownRight, ThumbsUp, Trash2 } from "lucide-react";
import { timeAgo } from "@/components/feed/feed";
import { ReportButton } from "@/components/report-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FormMessage, Label, Textarea } from "@/components/ui/form";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { COMMENT_MAX } from "@/lib/community/rules";
import type { Comment } from "@/lib/community/types";
import { addCommentAction, deleteCommentAction, deletePostAction, reportAction, setHelpfulAction } from "../../actions";

type Thread = { comment: Comment; replies: Comment[] };

export function DeletePostButton({ postId }: { postId: string }) {
  const [dialog, ask] = useConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {dialog}
      <button
        type="button"
        disabled={pending}
        className="inline-flex items-center gap-1.5 text-sm text-fg-3 hover:text-danger"
        onClick={async () => {
          const ok = await ask({
            title: "Delete this post?",
            body: "It and its comments are removed from SBLift. Copies someone already saved, like screenshots, can't be removed.",
            confirm: "Delete post",
            danger: true,
          });
          if (ok !== true) return;
          start(async () => {
            const r = await deletePostAction(postId);
            if (r && !r.ok) setError(r.error);
          });
        }}
      >
        <Trash2 size={14} aria-hidden />
        Delete post
      </button>
      {error ? <FormMessage>{error}</FormMessage> : null}
    </>
  );
}

function CommentForm({ postId, parentId, onDone, autoFocus }: { postId: string; parentId: string | null; onDone?: () => void; autoFocus?: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = `comment-${parentId ?? "top"}`;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addCommentAction(postId, body, parentId);
          if (!r.ok) return setError(r.error);
          setBody("");
          setError(null);
          onDone?.();
          router.refresh();
        });
      }}
    >
      <Label htmlFor={id} className={parentId ? "sr-only" : undefined}>
        {parentId ? "Reply" : "Add a comment"}
      </Label>
      <Textarea id={id} value={body} onChange={(e) => setBody(e.target.value)} maxLength={COMMENT_MAX} rows={parentId ? 2 : 3} autoFocus={autoFocus} />
      <FormMessage>{error}</FormMessage>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending || !body.trim()}>
          {parentId ? "Reply" : "Comment"}
        </Button>
        {onDone ? (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function CommentRow({ c, postId, postMine, canReply, isReply }: { c: Comment; postId: string; postMine: boolean; canReply: boolean; isReply?: boolean }) {
  const router = useRouter();
  const [replying, setReplying] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? null);
      else router.refresh();
    });

  if (c.deleted) {
    return <p className="py-2 text-sm italic text-fg-3" data-testid="comment-placeholder">Deleted comment</p>;
  }
  const a = c.author;
  return (
    <div className={cn("py-3", isReply && "pl-8")} data-testid="comment">
      <div className="flex items-start gap-2.5">
        {isReply ? <CornerDownRight size={14} className="mt-1 -ml-5 shrink-0 text-fg-3" aria-hidden /> : null}
        {a ? <Avatar name={a.display_name || a.username} seed={a.id} path={a.avatar_path} size={28} /> : null}
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            {a ? (
              <Link href={`/community/u/${a.username}`} className="font-semibold hover:underline">
                {a.display_name || a.username}
              </Link>
            ) : null}
            <span className="ml-1.5 text-fg-3">{timeAgo(c.created_at)}</span>
            {c.helpful ? (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">
                <ThumbsUp size={11} aria-hidden /> Helpful
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px]">{c.body}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-4 text-sm text-fg-3">
            {canReply && !isReply ? (
              <button type="button" className="hover:text-fg-2" onClick={() => setReplying((v) => !v)}>
                Reply
              </button>
            ) : null}
            {postMine && !c.mine ? (
              <button type="button" disabled={pending} className="hover:text-fg-2" onClick={() => act(() => setHelpfulAction(c.id, !c.helpful))}>
                {c.helpful ? "Unmark helpful" : "Mark helpful"}
              </button>
            ) : null}
            {c.mine ? (
              <button type="button" disabled={pending} className="hover:text-danger" onClick={() => act(() => deleteCommentAction(c.id))}>
                Delete
              </button>
            ) : (
              <ReportButton targetType="comment" targetId={c.id} what="comment" send={(cat, details) => reportAction("comment", c.id, cat, details)} />
            )}
          </div>
          <FormMessage>{error}</FormMessage>
          {replying ? (
            <div className="mt-2">
              <CommentForm postId={postId} parentId={c.id} onDone={() => setReplying(false)} autoFocus />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function Comments({ postId, postMine, open, threads }: { postId: string; postMine: boolean; open: boolean; threads: Thread[] }) {
  return (
    <section className="mt-8" aria-label="Comments">
      <SectionTitle>Comments</SectionTitle>
      {open ? (
        <div className="glass mb-4 rounded-[var(--radius-panel)] p-4">
          <CommentForm postId={postId} parentId={null} />
        </div>
      ) : (
        <p className="mb-4 px-1 text-sm text-fg-3">Comments are turned off for this post.</p>
      )}
      {threads.length === 0 ? (
        open ? <EmptyState title="No comments yet" /> : null
      ) : (
        <div className="glass divide-y divide-white/[0.06] rounded-[var(--radius-panel)] px-4">
          {threads.map((t) => (
            <div key={t.comment.id}>
              <CommentRow c={t.comment} postId={postId} postMine={postMine} canReply={open} />
              {t.replies.map((r) => (
                <CommentRow key={r.id} c={r} postId={postId} postMine={postMine} canReply={false} isReply />
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
