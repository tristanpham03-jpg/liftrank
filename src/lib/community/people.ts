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

export type FollowList = "followers" | "following";
export const FOLLOW_PAGE = 50;

export const followersLabel = (n: number) => `${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n)} ${n === 1 ? "follower" : "followers"}`;
