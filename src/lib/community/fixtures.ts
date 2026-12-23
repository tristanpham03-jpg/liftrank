/**
 * DEVELOPMENT FIXTURES — made-up people, posts and comments for building the Community screens before the staging
 * database exists. Held in this server process's memory only: nothing is written anywhere, everything resets
 * when the dev server restarts, and every screen says so. Used only when COMMUNITY_FIXTURES=1 (see flag.ts).
 *
 * The signed-in user plays "you". Relationships are fixed so every access rule shows up somewhere:
 *   fixture_maya  public profile, you follow her (not friends)
 *   fixture_jon   your friend
 *   fixture_lee   public profile, no connection
 *   fixture_rio   you follow him, but his profile is friends-only → the follow is DORMANT
 *   fixture_kai   blocked → never visible
 */
import { canViewPost, commentError, postError } from "./rules";
import type { Comment, Cursor, FeedKind, FollowState, NewPost, Page, PersonRef, Post, PostDetail, ReportCategory } from "./types";

export const FIXTURE_ME = "00000000-0000-4000-8000-00000000f000";

type Person = PersonRef & { profile: "public" | "friends" | "private" };
type StoredPost = Omit<Post, "mine" | "author" | "comment_count" | "helpful_count" | "like_count" | "liked"> & { author_id: string; client_id: string };
type StoredComment = Omit<Comment, "mine" | "author"> & { post_id: string; author_id: string | null };

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const ago = (minutes: number, now: number) => new Date(now - minutes * 60_000).toISOString();

export class FixtureCommunity {
  people = new Map<string, Person>();
  posts: StoredPost[] = [];
  comments: StoredComment[] = [];
  follows = new Set<string>(); // "follower>followee"
  likes = new Set<string>(); // "person>post"
  friends = new Set<string>(); // sorted "a|b"
  blocks = new Set<string>(); // sorted "a|b"
  reports: { reporter: string; type: "post" | "comment"; id: string; category: ReportCategory }[] = [];

  constructor(now = Date.now()) {
    const add = (n: number, username: string, display: string, profile: Person["profile"]) => {
      this.people.set(id(n), { id: id(n), username, display_name: display, avatar_path: null, profile });
      return id(n);
    };
    const maya = add(0xf001, "fixture_maya", "Maya (fixture)", "public");
    const jon = add(0xf002, "fixture_jon", "Jon (fixture)", "public");
    const lee = add(0xf003, "fixture_lee", "Lee (fixture)", "public");
    const rio = add(0xf004, "fixture_rio", "Rio (fixture)", "friends");
    const kai = add(0xf005, "fixture_kai", "Kai (fixture)", "public");
    this.follows.add(`${FIXTURE_ME}>${maya}`);
    this.follows.add(`${FIXTURE_ME}>${rio}`);
    this.friends.add(pair(FIXTURE_ME, jon));
    this.blocks.add(pair(FIXTURE_ME, kai));

    const post = (n: number, author: string, minutes: number, body: string, audience: Post["audience"], category: Post["category"] = null, comments = true, photos: Post["photos"] = []) => {
      this.posts.push({
        id: id(n), author_id: author, client_id: id(n), body, category, audience, comments_enabled: comments,
        created_at: ago(minutes, now), removed: false, photos,
      });
      return id(n);
    };
    const comment = (n: number, postId: string, author: string, minutes: number, body: string, parent: string | null = null, helpful = false) => {
      this.comments.push({ id: id(n), post_id: postId, author_id: author, parent_id: parent, body, deleted: false, helpful, created_at: ago(minutes, now) });
      return id(n);
    };

    const p1 = post(0xa001, maya, 25, "Top set of RDLs felt fast today, but my lower back took over on the last two reps. Is that a hinge problem or just fatigue? Video's coming once photos and video are in.", "community", "form_check");
    post(0xa002, maya, 180, "Followers-only: trying a 4-day upper/lower this block. Will report back in six weeks.", "followers");
    const p3 = post(0xa003, jon, 60, "Should I deload after a missed rep at RPE 9, or just repeat the week?", "friends", "question");
    post(0xa004, lee, 300, "Hit a 20 lb PR on incline today. Small plates add up.", "community");
    post(0xa005, lee, 400, "Followers-only from Lee — you don't follow Lee, so you shouldn't see this.", "followers");
    post(0xa006, rio, 90, "Rio's followers-only post — your follow is dormant because Rio's profile isn't public.", "followers");
    post(0xa007, kai, 30, "Blocked person's post — must never appear.", "community");

    this.likes.add(`${lee}>${p1}`).add(`${kai}>${p1}`);

    const c1 = comment(0xc001, p1, lee, 20, "Sounds like your hips are shooting up first. Try a slower first inch off the floor.");
    comment(0xc002, p1, maya, 15, "Thanks, I'll film the next session from the side.", c1);
    comment(0xc003, p1, kai, 10, "Blocked person's comment — must never appear.");
    comment(0xc004, p3, FIXTURE_ME, 40, "Repeat the week; one miss at RPE 9 isn't a trend.", null, true);
  }

  private relation(viewer: string, p: StoredPost) {
    const author = this.people.get(p.author_id);
    return {
      isAuthor: p.author_id === viewer,
      signedIn: true,
      removed: p.removed,
      blocked: this.blocks.has(pair(viewer, p.author_id)),
      friends: this.friends.has(pair(viewer, p.author_id)),
      activeFollow: this.follows.has(`${viewer}>${p.author_id}`) && author?.profile === "public",
    };
  }

  private visible(viewer: string, p: StoredPost) {
    return canViewPost(p.audience, this.relation(viewer, p));
  }

  private person(uid: string | null, me: PersonRef): PersonRef | null {
    if (!uid) return null;
    if (uid === FIXTURE_ME) return me;
    const p = this.people.get(uid);
    return p ? { id: p.id, username: p.username, display_name: p.display_name, avatar_path: p.avatar_path } : null;
  }

  private shownComments(viewer: string, postId: string) {
    return this.comments.filter((c) => c.post_id === postId && (!c.author_id || !this.blocks.has(pair(viewer, c.author_id))));
  }

  private toPost(p: StoredPost, me: PersonRef): Post {
    return {
      id: p.id, body: p.body, category: p.category, audience: p.audience, comments_enabled: p.comments_enabled,
      created_at: p.created_at, removed: p.removed, mine: p.author_id === FIXTURE_ME,
      author: this.person(p.author_id, me)!,
      comment_count: this.shownComments(FIXTURE_ME, p.id).filter((c) => !c.deleted).length,
      helpful_count: this.shownComments(FIXTURE_ME, p.id).filter((c) => !c.deleted && c.helpful).length,
      like_count: [...this.likes].filter((l) => l.endsWith(`>${p.id}`) && !this.blocks.has(pair(FIXTURE_ME, l.split(">")[0]))).length,
      liked: this.likes.has(`${FIXTURE_ME}>${p.id}`),
      photos: p.photos,
    };
  }

  private page(list: StoredPost[], cursor: Cursor | null, me: PersonRef, limit = 20): Page<Post> {
    const sorted = [...list].sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
    const after = cursor ? sorted.filter((p) => p.created_at < cursor.at || (p.created_at === cursor.at && p.id < cursor.id)) : sorted;
    const items = after.slice(0, limit);
    const last = items.at(-1);
    return { items: items.map((p) => this.toPost(p, me)), next: after.length > limit && last ? { at: last.created_at, id: last.id } : null };
  }

  feed(kind: FeedKind, cursor: Cursor | null, me: PersonRef, limit = 20): Page<Post> {
    const v = FIXTURE_ME;
    const list = this.posts.filter((p) => {
      if (!this.visible(v, p)) return false;
      if (kind === "community") return p.audience === "community" && !p.removed;
      const r = this.relation(v, p);
      return r.isAuthor || r.activeFollow || r.friends;
    });
    return this.page(list, cursor, me, limit);
  }

  userPosts(username: string, cursor: Cursor | null, me: PersonRef): Page<Post> | null {
    const uid = username === me.username ? FIXTURE_ME : [...this.people.values()].find((p) => p.username === username)?.id;
    if (!uid || this.blocks.has(pair(FIXTURE_ME, uid))) return null;
    return this.page(this.posts.filter((p) => p.author_id === uid && this.visible(FIXTURE_ME, p)), cursor, me);
  }

  profileRef(username: string, me: PersonRef): PersonRef | null {
    if (username === me.username) return me;
    const p = [...this.people.values()].find((x) => x.username === username);
    return p && !this.blocks.has(pair(FIXTURE_ME, p.id)) ? this.person(p.id, me) : null;
  }

  post(postId: string, me: PersonRef): PostDetail | null {
    const p = this.posts.find((x) => x.id === postId);
    if (!p || !this.visible(FIXTURE_ME, p)) return null;
    const shown = this.shownComments(FIXTURE_ME, p.id)
      .filter((c) => !c.deleted || this.comments.some((r) => r.parent_id === c.id))
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    return {
      ...this.toPost(p, me),
      comments: shown.map((c) => ({
        id: c.id, parent_id: c.parent_id, body: c.body, deleted: c.deleted, helpful: c.helpful, created_at: c.created_at,
        mine: c.author_id === FIXTURE_ME && !c.deleted, author: c.deleted ? null : this.person(c.author_id, me),
      })),
    };
  }

  createPost(input: NewPost): string {
    const existing = this.posts.find((p) => p.author_id === FIXTURE_ME && p.client_id === input.clientId);
    if (existing) return existing.id;
    const err = postError(input.body, input.category, input.audience, input.confirmBroad, input.photos.length);
    if (err) throw new Error(err);
    const pid = crypto.randomUUID();
    this.posts.push({
      id: pid, author_id: FIXTURE_ME, client_id: input.clientId, body: input.body.trim(), category: input.category,
      audience: input.audience, comments_enabled: input.commentsEnabled, created_at: new Date().toISOString(), removed: false, photos: [],
    });
    return pid;
  }

  deletePost(postId: string) {
    const i = this.posts.findIndex((p) => p.id === postId && p.author_id === FIXTURE_ME);
    if (i < 0) throw new Error("not_found");
    this.posts.splice(i, 1);
    this.comments = this.comments.filter((c) => c.post_id !== postId);
  }

  addComment(postId: string, body: string, parentId: string | null): string {
    const err = commentError(body);
    if (err) throw new Error(err);
    const p = this.posts.find((x) => x.id === postId);
    if (!p || p.removed || !this.visible(FIXTURE_ME, p)) throw new Error("not_found");
    if (!p.comments_enabled) throw new Error("comments_off");
    if (parentId) {
      const parent = this.comments.find((c) => c.id === parentId && c.post_id === postId);
      if (!parent || parent.parent_id || parent.deleted || (parent.author_id && this.blocks.has(pair(FIXTURE_ME, parent.author_id)))) {
        throw new Error("not_found");
      }
    }
    const cid = crypto.randomUUID();
    this.comments.push({ id: cid, post_id: postId, author_id: FIXTURE_ME, parent_id: parentId, body: body.trim(), deleted: false, helpful: false, created_at: new Date().toISOString() });
    return cid;
  }

  deleteComment(commentId: string) {
    const c = this.comments.find((x) => x.id === commentId && x.author_id === FIXTURE_ME && !x.deleted);
    if (!c) throw new Error("not_found");
    if (this.comments.some((r) => r.parent_id === c.id)) Object.assign(c, { body: null, deleted: true, helpful: false, author_id: null });
    else this.comments = this.comments.filter((x) => x.id !== commentId);
  }

  setHelpful(commentId: string, helpful: boolean) {
    const c = this.comments.find((x) => x.id === commentId && !x.deleted);
    const p = c && this.posts.find((x) => x.id === c.post_id);
    if (!c || !p || p.author_id !== FIXTURE_ME || p.removed) throw new Error("not_found");
    c.helpful = helpful;
  }

  setLike(postId: string, like: boolean) {
    const p = this.posts.find((x) => x.id === postId);
    if (!like) return void this.likes.delete(`${FIXTURE_ME}>${postId}`);
    if (!p || p.removed || !this.visible(FIXTURE_ME, p)) throw new Error("not_found");
    this.likes.add(`${FIXTURE_ME}>${postId}`);
  }

  followState(username: string, me: PersonRef): FollowState | null {
    if (username === me.username) {
      return { following: false, follows_you: false, friends: false, can_follow: false, followers: 0 };
    }
    const p = [...this.people.values()].find((x) => x.username === username);
    if (!p || this.blocks.has(pair(FIXTURE_ME, p.id))) return null;
    return {
      following: this.follows.has(`${FIXTURE_ME}>${p.id}`),
      follows_you: false,
      friends: this.friends.has(pair(FIXTURE_ME, p.id)),
      can_follow: p.profile === "public",
      followers: p.profile === "public" ? [...this.follows].filter((f) => f.endsWith(`>${p.id}`)).length : null,
    };
  }

  follow(username: string) {
    const p = [...this.people.values()].find((x) => x.username === username);
    if (!p || p.profile !== "public" || this.blocks.has(pair(FIXTURE_ME, p.id))) throw new Error("not_found");
    this.follows.add(`${FIXTURE_ME}>${p.id}`);
  }

  unfollow(username: string) {
    const p = [...this.people.values()].find((x) => x.username === username);
    if (p) this.follows.delete(`${FIXTURE_ME}>${p.id}`);
  }

  report(type: "post" | "comment", targetId: string, category: ReportCategory) {
    const ok = type === "post"
      ? this.posts.some((p) => p.id === targetId && p.author_id !== FIXTURE_ME && !p.removed && this.visible(FIXTURE_ME, p))
      : this.comments.some((c) => {
          const p = this.posts.find((x) => x.id === c.post_id);
          return c.id === targetId && !c.deleted && c.author_id && c.author_id !== FIXTURE_ME && !this.blocks.has(pair(FIXTURE_ME, c.author_id)) && p && this.visible(FIXTURE_ME, p);
        });
    if (!ok) throw new Error("not_found");
    if (this.reports.some((r) => r.reporter === FIXTURE_ME && r.type === type && r.id === targetId)) throw new Error("already_reported");
    this.reports.push({ reporter: FIXTURE_ME, type, id: targetId, category });
  }
}

function pair(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const g = globalThis as unknown as { __sbliftCommunityFixtures?: FixtureCommunity };
/** One in-memory store per server process (survives dev hot reloads). */
export function fixtureStore(): FixtureCommunity {
  return (g.__sbliftCommunityFixtures ??= new FixtureCommunity());
}
