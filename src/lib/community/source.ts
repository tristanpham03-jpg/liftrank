import "server-only";
import { notFound } from "next/navigation";
import { getMyProfile, rpc } from "@/lib/data";
import { AppError, friendlyError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { communityEnabled, communityFixtures } from "./flag";
import { fixtureStore } from "./fixtures";
import type { Cursor, FeedKind, FollowState, NewPost, Page, PersonRef, Post, PostDetail, ReportCategory } from "./types";

/**
 * Where Community data comes from. "fixtures": development data in memory (flag.ts). "database": the
 * Milestone 1 functions (docs/community-v1/milestone1.sql), which exist only once that's applied — on staging.
 */
export interface CommunitySource {
  readonly kind: "fixtures" | "database";
  feed(kind: FeedKind, cursor: Cursor | null): Promise<Page<Post>>;
  person(username: string): Promise<PersonRef | null>;
  userPosts(username: string, cursor: Cursor | null): Promise<Page<Post> | null>;
  post(id: string): Promise<PostDetail | null>;
  createPost(input: NewPost): Promise<string>;
  deletePost(id: string): Promise<void>;
  addComment(postId: string, body: string, parentId: string | null): Promise<string>;
  deleteComment(id: string): Promise<void>;
  setHelpful(id: string, helpful: boolean): Promise<void>;
  setLike(postId: string, like: boolean): Promise<void>;
  followState(username: string): Promise<FollowState | null>;
  follow(username: string): Promise<void>;
  unfollow(username: string): Promise<void>;
  report(type: "post" | "comment", id: string, category: ReportCategory, details: string): Promise<void>;
}

const PAGE = 20;

/** Every Community page and action starts here: 404 unless the flag is on. */
export async function communitySource(): Promise<CommunitySource> {
  if (!communityEnabled()) notFound();
  const me = await getMyProfile();
  if (!me?.username) throw new AppError("not_authenticated", friendlyError({ message: "not_authenticated" }));
  const viewer: PersonRef = { id: me.id, username: me.username, display_name: me.display_name, avatar_path: me.avatar_path };
  return communityFixtures() ? fixtures(viewer) : database();
}

function fail(e: unknown): never {
  const code = e instanceof Error ? e.message : null;
  throw new AppError(code, friendlyError(e));
}

function fixtures(me: PersonRef): CommunitySource {
  const s = fixtureStore();
  const wrap = async <T>(fn: () => T): Promise<T> => {
    try {
      return fn();
    } catch (e) {
      fail(e);
    }
  };
  return {
    kind: "fixtures",
    feed: (kind, cursor) => wrap(() => s.feed(kind, cursor, me, PAGE)),
    person: (username) => wrap(() => s.profileRef(username, me)),
    userPosts: (username, cursor) => wrap(() => s.userPosts(username, cursor, me)),
    post: (id) => wrap(() => s.post(id, me)),
    createPost: (input) => wrap(() => s.createPost(input)),
    deletePost: (id) => wrap(() => s.deletePost(id)),
    addComment: (postId, body, parentId) => wrap(() => s.addComment(postId, body, parentId)),
    deleteComment: (id) => wrap(() => s.deleteComment(id)),
    setLike: (postId, like) => wrap(() => s.setLike(postId, like)),
    setHelpful: (id, helpful) => wrap(() => s.setHelpful(id, helpful)),
    followState: (username) => wrap(() => s.followState(username, me)),
    follow: (username) => wrap(() => s.follow(username)),
    unfollow: (username) => wrap(() => s.unfollow(username)),
    report: (type, id, category) => wrap(() => s.report(type, id, category)),
  };
}

export const PHOTO_BUCKET = "post-photos";

/** Each photo's address in the app (community/photo/[...path]/route.ts), which checks access every time. */
function withPhotos<T extends Post>(posts: T[]): T[] {
  return posts.map((p) => ({ ...p, photos: (p.photos ?? []).map((f) => ({ ...f, url: `/community/photo/${f.path}` })) }));
}

function toPage(items: Post[]): Page<Post> {
  const last = items.at(-1);
  return { items, next: items.length === PAGE && last ? { at: last.created_at, id: last.id } : null };
}

function database(): CommunitySource {
  const call = async <T>(fn: string, args?: Record<string, unknown>) => rpc<T>(await createClient(), fn, args);
  const userId = async (username: string) => {
    const p = await call<{ id: string } | null>("get_profile", { p_username: username }).catch(() => null);
    return p?.id ?? null;
  };
  return {
    kind: "database",
    feed: async (kind, cursor) =>
      toPage(withPhotos(await call<Post[]>(kind === "community" ? "community_feed" : "following_feed", {
        p_before_at: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: PAGE,
      }))),
    person: async (username) => {
      const p = await call<PersonRef | null>("get_profile", { p_username: username }).catch(() => null);
      return p ? { id: p.id, username: p.username, display_name: p.display_name, avatar_path: p.avatar_path ?? null } : null;
    },
    userPosts: async (username, cursor) => {
      const uid = await userId(username);
      if (!uid) return null;
      return toPage(withPhotos(await call<Post[]>("user_posts", { p_user: uid, p_before_at: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: PAGE })));
    },
    post: async (id) => {
      const p = await call<PostDetail | null>("get_post", { p_id: id });
      return p ? withPhotos([p])[0] : null;
    },
    createPost: (i) =>
      call<string>("create_post", {
        p_client_id: i.clientId, p_body: i.body, p_category: i.category, p_audience: i.audience,
        p_comments_enabled: i.commentsEnabled, p_confirm_broad: i.confirmBroad, p_photos: i.photos,
      }),
    deletePost: async (id) => {
      const supabase = await createClient();
      const { data } = await supabase.from("post_photos").select("path").eq("post_id", id);
      await call("delete_post", { p_id: id });
      // The post is gone either way; the daily job picks up any file this misses.
      const paths = (data ?? []).map((f) => f.path as string);
      if (paths.length) await supabase.storage.from(PHOTO_BUCKET).remove(paths);
    },
    addComment: (postId, body, parentId) => call<string>("add_comment", { p_post: postId, p_body: body, p_parent: parentId }),
    deleteComment: (id) => call("delete_comment", { p_id: id }),
    setLike: (postId, like) => call("set_post_like", { p_post: postId, p_like: like }),
    setHelpful: (id, helpful) => call("set_comment_helpful", { p_id: id, p_helpful: helpful }),
    followState: async (username) => {
      const uid = await userId(username);
      return uid ? call<FollowState | null>("follow_state", { p_user: uid }) : null;
    },
    follow: async (username) => {
      const uid = await userId(username);
      if (!uid) fail(new Error("not_found"));
      await call("follow_user", { p_user: uid });
    },
    unfollow: async (username) => {
      const uid = await userId(username);
      if (uid) await call("unfollow_user", { p_user: uid });
    },
    report: (type, id, category, details) =>
      call("submit_report", { p_target_type: type, p_target_id: id, p_category: category, p_details: details || null }),
  };
}
