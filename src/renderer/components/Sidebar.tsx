import type { SVGProps } from "react";
import {
  CoinsIcon,
  CrosshairIcon,
  FlameIcon,
  GlobeIcon,
  MedalIcon,
  ShieldIcon,
  SwordsIcon,
  SparklesIcon,
  TimerIcon,
  TrendingUpIcon,
  TrophyIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
  LayersIcon,
  ZapIcon,
} from "./icons";

export type NavIcon = (props: SVGProps<SVGSVGElement>) => React.JSX.Element;

export const NAV_ICONS: Record<string, NavIcon> = {
  "/test": ZapIcon,
  "/last-game": TimerIcon,
  "/profile": UserIcon,
  "/match-history": MedalIcon,
  "/champions": ShieldIcon,
  "/items": CoinsIcon,
  "/augments": SparklesIcon,
  "/runes": FlameIcon,
  "/masteries": SwordsIcon,
  "/friends": UsersIcon,
  "/trends": TrendingUpIcon,
  "/ladder": GlobeIcon,
  "/misc": LayersIcon,
  "/achievements": StarIcon,
  "/records": TrophyIcon,
  "/challenges": CrosshairIcon,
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
  "/ladder": "Ladder",
  "/misc": "Others’ picks",
  "/achievements": "Achievements",
  "/records": "Records",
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
    paths: ["/trends", "/misc", "/ladder"],
  },
  {
    id: "collectibles",
    railLabel: "Collect",
    paths: ["/achievements", "/records", "/challenges"],
  },
] as const;

export const LIVE_PATH = "/test";

// Pages that exist only in the dev build; Runes also has no meaning in Mayhem (see App.tsx)
export const DEV_ONLY_PATHS = ["/runes", "/challenges"];

// The pages reached through the Dev tab keep its top bar button lit
export const WIP_PATHS = ["/wip", "/debug", "/season-recap"];

export const isPathActive = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`);
