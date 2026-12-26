import type { ComponentType } from "react";
import {
  Award,
  Backpack,
  BadgeCheck,
  CalendarDays,
  Component,
  Crown,
  Flag,
  Handshake,
  Hexagon,
  History,
  Medal,
  Radio,
  Shuffle,
  Swords,
  Target,
} from "lucide-react";
import { TrendingUpIcon, TrophyIcon, UserIcon } from "./icons";

export type NavIcon = ComponentType<{ className?: string }>;

export const NAV_ICONS: Record<string, NavIcon> = {
  "/test": Radio,
  "/last-game": Flag,
  "/profile": UserIcon,
  "/match-history": History,
  "/champions": Swords,
  "/items": Backpack,
  "/augments": Hexagon,
  "/runes": Component,
  "/masteries": Award,
  "/friends": Handshake,
  "/trends": TrendingUpIcon,
  "/season-recap": CalendarDays,
  "/ranking": Crown,
  "/online-records": Medal,
  "/tier-list/champions": Swords,
  "/tier-list/augments": Hexagon,
  "/tier-list/items": Backpack,
  "/tier-list/runes": Component,
  "/misc": Shuffle,
  "/achievements": BadgeCheck,
  "/records": TrophyIcon,
  "/challenges": Target,
};

export const TABS: Record<string, string> = {
  "/test": "Live Game",
  "/last-game": "Last Game",
  "/profile": "Your profile",
  "/match-history": "Match History",
  "/champions": "Champions",
  "/items": "Items",
  "/augments": "Augments",
  "/runes": "Runes",
  "/masteries": "Masteries",
  "/friends": "Friends & Foes",
  "/trends": "Trends",
  "/season-recap": "Season Recap",
  "/ranking": "Ranking",
  "/online-records": "Records",
  "/tier-list/champions": "Best Champions",
  "/tier-list/augments": "Most Picked",
  "/tier-list/items": "Best Items",
  "/tier-list/runes": "Best Runes",
  "/misc": "Others’ picks",
  "/achievements": "Achievements",
  "/records": "Personal Best",
  "/challenges": "Challenges",
};

// Each tab appears in exactly one group. Home, Tools, Storage and Help sit on the rail itself.
export const NAV_GROUPS = [
  {
    id: "live",
    railLabel: "Live",
    paths: ["/test", "/last-game"],
  },
  {
    id: "account",
    railLabel: "Account",
    paths: [
      "/profile",
      "/match-history",
      "/champions",
      "/items",
      "/augments",
      "/runes",
      "/masteries",
      "/friends",
    ],
  },
  {
    id: "analytics",
    railLabel: "Analytics",
    paths: ["/trends", "/season-recap", "/misc"],
  },
  {
    id: "tierlist",
    railLabel: "Tier List",
    shortLabel: "Tiers",
    paths: ["/tier-list/champions", "/tier-list/augments", "/tier-list/items", "/tier-list/runes"],
  },
  {
    id: "leaderboards",
    railLabel: "Leaderboards",
    // The collapsed rail is too narrow for the full name
    shortLabel: "Boards",
    paths: ["/ranking", "/online-records"],
  },
  {
    id: "collectibles",
    railLabel: "Collection",
    paths: ["/achievements", "/records", "/challenges"],
  },
] as const;

export const LIVE_PATH = "/test";

// The pages reached through the Dev tab keep its top bar button lit
export const WIP_PATHS = ["/wip", "/debug"];

export const isPathActive = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`);
