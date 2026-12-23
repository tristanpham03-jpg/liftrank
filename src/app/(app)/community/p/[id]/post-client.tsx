"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, ThumbsUp } from "lucide-react";
import { timeAgo } from "@/components/feed/feed";
import { VerifiedBadge } from "@/components/community/verified";
import { ReportButton } from "@/components/report-button";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FormMessage } from "@/components/ui/form";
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
  const label = parentId ? "Reply" : "Add a comment";
  return (
    <form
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
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id={id}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={COMMENT_MAX}
          rows={1}
          autoFocus={autoFocus}
          placeholder={parentId ? "Write a reply" : "Add a comment"}
          className="field-sizing-content max-h-48 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] border border-line bg-fg/[0.03] px-4 py-[9px] text-base leading-6 placeholder:text-fg-3"
        />
        <Button type="submit" className="rounded-full" disabled={pending || !body.trim()}>
          {parentId ? "Reply" : "Comment"}
        </Button>
      </div>
      {onDone ? (
        <button type="button" onClick={onDone} className="mt-1 min-h-9 px-1 text-sm font-medium text-fg-3 hover:text-fg-2">
          Cancel
        </button>
      ) : null}
      {error ? <div className="mt-2"><FormMessage>{error}</FormMessage></div> : null}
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
    return <p className="px-4 py-3 text-sm text-fg-3" data-testid="comment-placeholder">Deleted comment</p>;
  }
  const a = c.author;
  return (
    <div className={cn("px-4 pb-2 pt-3", isReply && "pl-[60px]")} data-testid="comment">
      <div className="flex items-start gap-2.5">
        {a ? <Avatar name={a.display_name || a.username} seed={a.id} path={a.avatar_path} size={isReply ? 26 : 34} /> : null}
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            {a ? (
              <Link href={`/community/u/${a.username}`} className="font-semibold hover:underline">
                {a.display_name || a.username}
              </Link>
            ) : null}
            {a ? (
              <span className="ml-1 inline-block align-[-2px]">
                <VerifiedBadge id={a.id} size={14} />
              </span>
            ) : null}
            <span className="ml-1.5 text-fg-3">{timeAgo(c.created_at)}</span>
            {c.helpful ? (
              <span className="ml-2 inline-flex items-center gap-1 align-[-1px] text-[13px] font-semibold text-accent">
                <ThumbsUp size={13} strokeWidth={2.4} aria-hidden /> <span>Helpful</span>
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-[1.45]">{c.body}</p>
          <div className="flex flex-wrap items-center gap-x-4 text-[13px] font-medium text-fg-3 [&>button]:min-h-9 [&>button]:text-[13px]">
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
    <section aria-label="Comments">
      <div className="px-4 py-3">
        {open ? <CommentForm postId={postId} parentId={null} /> : <p className="py-1 text-sm text-fg-3">Comments are turned off for this post.</p>}
      </div>
      {threads.length ? (
        <div className="pb-3">
          {threads.map((t) => (
            <div key={t.comment.id}>
              <CommentRow c={t.comment} postId={postId} postMine={postMine} canReply={open} />
              {t.replies.map((r) => (
                <CommentRow key={r.id} c={r} postId={postId} postMine={postMine} canReply={false} isReply />
              ))}
            </div>
          ))}
        </div>
      ) : open ? (
        <p className="px-4 pb-8 pt-4 text-center text-sm text-fg-3">No comments yet.</p>
      ) : null}
    </section>
  );
}
