/** Community (Milestone 1: text posts). Shapes match the JSON returned by docs/community-v1/milestone1.sql. */

export type Audience = "community" | "followers" | "friends";
export type FeedbackCategory = "form_check" | "physique" | "question";
export type FeedKind = "following" | "community";
export type ReportCategory = "spam" | "harassment" | "inappropriate" | "other";

export type PersonRef = { id: string; username: string; display_name: string | null; avatar_path: string | null };

export type Post = {
  id: string;
  body: string | null;
  category: FeedbackCategory | null;
  audience: Audience;
  comments_enabled: boolean;
  created_at: string;
  removed: boolean;
  mine: boolean;
  author: PersonRef;
  comment_count: number;
};

export type Comment = {
  id: string;
  parent_id: string | null;
  body: string | null;
  deleted: boolean;
  helpful: boolean;
  created_at: string;
  mine: boolean;
  author: PersonRef | null;
};

export type PostDetail = Post & { comments: Comment[] };

export type FollowState = {
  following: boolean;
  follows_you: boolean;
  friends: boolean;
  can_follow: boolean;
  followers: number | null;
};

export type NewPost = {
  clientId: string;
  body: string;
  category: FeedbackCategory | null;
  audience: Audience;
  commentsEnabled: boolean;
  confirmBroad: boolean;
};

export type Cursor = { at: string; id: string };
export type Page<T> = { items: T[]; next: Cursor | null };
