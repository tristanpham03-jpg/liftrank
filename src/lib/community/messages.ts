/** Messages between two people (docs/community-v1/messages.sql). */
export const MESSAGE_MAX = 2000;
export const MESSAGES_PAGE = 50;

export type ChatPerson = { id: string; username: string; display_name: string | null; avatar_path: string | null };
export type Chat = {
  id: string;
  last_at: string;
  /** pending: a request waiting. declined is only ever told to the person who declined. */
  status: "pending" | "accepted" | "declined";
  /** You wrote first. */
  mine: boolean;
  person: ChatPerson;
  last: { body: string | null; mine: boolean; created_at: string } | null;
  unread: number;
};
/** body null: unsent, or removed by a moderator. client_id only on your own. */
export type Message = { id: string; body: string | null; mine: boolean; created_at: string; client_id: string | null };
export type Thread = { chat: Chat | null; person: ChatPerson; friends: boolean; messages: Message[] };
export type Inbox = { chats: Chat[]; requests: Chat[] };

/**
 * The newest page replaces what it covers; anything older that was already loaded stays. Nothing newer than the page
 * survives, so an unsent or deleted message can't linger.
 */
export function mergeNewest(shown: Message[], newest: Message[]): Message[] {
  if (newest.length < MESSAGES_PAGE) return newest;
  const from = newest[0];
  const ids = new Set(newest.map((m) => m.id));
  return [...shown.filter((m) => !ids.has(m.id) && Date.parse(m.created_at) <= Date.parse(from.created_at)), ...newest];
}

export function mergeOlder(shown: Message[], older: Message[]): Message[] {
  const ids = new Set(shown.map((m) => m.id));
  return [...older.filter((m) => !ids.has(m.id)), ...shown];
}

const GAP_MS = 60 * 60 * 1000;
/** A time heading goes above the first message, and after an hour's quiet. */
export const startsNewStretch = (prev: string | undefined, at: string) => !prev || Date.parse(at) - Date.parse(prev) > GAP_MS;
