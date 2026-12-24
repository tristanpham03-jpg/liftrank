/** Community. Shapes match the JSON returned by docs/community-v1/milestone1.sql and photos.sql. */

export type Audience = "community" | "followers" | "friends";
export type FeedbackCategory = "form_check" | "physique" | "question";
export type FeedKind = "following" | "community";
export type ReportCategory = "spam" | "harassment" | "inappropriate" | "other";

export type PersonRef = { id: string; username: string; display_name: string | null; avatar_path: string | null };

/** A photo on a post. `url`: its address in the app, which checks access on every request. */
export type PostPhoto = { path: string; width: number; height: number; url: string };
export type NewPhoto = { path: string; width: number; height: number };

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
  /** Comments the author marked helpful: the plates on the post's bar. */
  helpful_count: number;
  like_count: number;
  /** You like it. */
  liked: boolean;
  photos: PostPhoto[];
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
  photos: NewPhoto[];
};

export type Cursor = { at: string; id: string };
export type Page<T> = { items: T[]; next: Cursor | null };
