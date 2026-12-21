import type { Audience, Comment, FeedbackCategory } from "./types";

/**
 * Community rules in TypeScript. The database (public._can_view_post in docs/community-v1/milestone1.sql) is the
 * authority; this mirror drives the development fixtures and the composer, and its tests pin the same matrix
 * the SQL test checks, so the two can't drift silently.
 */

export const POST_MAX = 2000;
export const COMMENT_MAX = 1000;
export const PHOTOS_MAX = 4;

export type Relation = {
  isAuthor: boolean;
  signedIn: boolean;
  removed: boolean;
  blocked: boolean; // either direction
  friends: boolean;
  /** A follow row exists AND the author's profile is public right now (dormant follows don't count). */
  activeFollow: boolean;
};

export function canViewPost(audience: Audience, r: Relation): boolean {
  if (!r.signedIn) return false;
  if (r.isAuthor) return true;
  if (r.removed || r.blocked) return false;
  if (audience === "community") return true;
  if (audience === "followers") return r.activeFollow || r.friends;
  return r.friends;
}

/** Text posts default to Community; posts with photos default to Friends. */
export function defaultAudience(kind: "text" | "media"): Audience {
  return kind === "text" ? "community" : "friends";
}

/** A physique post shared beyond Friends needs an explicit confirmation. */
export function needsBroadConfirm(category: FeedbackCategory | null, audience: Audience): boolean {
  return category === "physique" && audience !== "friends";
}

export const AUDIENCES: { value: Audience; label: string; explain: string }[] = [
  { value: "community", label: "Community", explain: "Anyone signed in to SBLift." },
  {
    value: "followers",
    label: "Followers",
    explain: "Your friends, plus anyone who follows your public profile. Followers aren't approved: anyone can follow a public profile.",
  },
  { value: "friends", label: "Friends", explain: "Only friends you've accepted." },
];

export const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: "form_check", label: "Form check" },
  { value: "physique", label: "Physique" },
  { value: "question", label: "Question" },
];

export const audienceLabel = (a: Audience) => AUDIENCES.find((x) => x.value === a)?.label ?? a;
export const categoryLabel = (c: FeedbackCategory) => CATEGORIES.find((x) => x.value === c)?.label ?? c;

/** Same validation as create_post: returns the database's error code, or null. */
export function postError(body: string, category: FeedbackCategory | null, audience: Audience, confirmBroad: boolean, photos = 0): string | null {
  const text = body.trim();
  if (photos > PHOTOS_MAX) return "too_many_photos";
  if (!text && photos === 0) return "post_empty";
  if (text.length > POST_MAX) return "post_too_long";
  if (needsBroadConfirm(category, audience) && !confirmBroad) return "confirm_audience";
  return null;
}

export function commentError(body: string): string | null {
  const text = body.trim();
  if (!text) return "comment_empty";
  if (text.length > COMMENT_MAX) return "comment_too_long";
  return null;
}

/** Top-level comments with their replies. Placeholders show only while replies hang under them. */
export function threadComments(comments: Comment[]): { comment: Comment; replies: Comment[] }[] {
  const replies = new Map<string, Comment[]>();
  for (const c of comments) {
    if (c.parent_id) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
  }
  return comments
    .filter((c) => !c.parent_id)
    .map((c) => ({ comment: c, replies: replies.get(c.id) ?? [] }))
    .filter((t) => !t.comment.deleted || t.replies.length > 0);
}
