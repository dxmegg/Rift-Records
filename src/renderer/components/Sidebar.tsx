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
  "/tier-list/augments": "Most Picked Augments",
  "/tier-list/items": "Best Items",
  "/tier-list/runes": "Best Runes",
  "/misc": "Others’ picks",
  "/achievements": "Achievements",
  "/records": "Personal Best",
  "/challenges": "Challenges",
};

// Each tab appears in exactly one group. Home, Tools, Storage and Help are listed outside the groups.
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
    paths: ["/tier-list/champions", "/tier-list/augments", "/tier-list/items", "/tier-list/runes"],
  },
  {
    id: "leaderboards",
    railLabel: "Leaderboards",
    paths: ["/ranking", "/online-records"],
  },
  {
    id: "collectibles",
    railLabel: "Collection",
    paths: ["/achievements", "/records", "/challenges"],
  },
] as const;

// The pages reached through the Dev tab keep its top bar button lit
export const WIP_PATHS = ["/wip", "/debug"];

export const isPathActive = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`);
