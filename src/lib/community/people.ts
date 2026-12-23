import type { PersonRef } from "./types";
import type { Relationship } from "@/lib/types";

/** One person in a list (docs/community-v1/people.sql, _person_card). Bio and followers: public profiles only. */
export type PersonCard = PersonRef & {
  bio: string | null;
  followers: number | null;
  following: boolean;
  can_follow: boolean;
  relationship: Relationship;
};

/** Someone in SBL near me (near_me.sql). `within`: miles, only for people outside this gym's city. */
export type NearPerson = PersonCard & { match: "gym" | "city" | "near"; within: 5 | 10 | 25 | null; place: string };

export type FollowList = "followers" | "following";
export const FOLLOW_PAGE = 50;

export const followersLabel = (n: number) => `${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n)} ${n === 1 ? "follower" : "followers"}`;
