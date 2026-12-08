import type { ScoreBreakdown, ScoreInput } from "./opScore";
import type { MatchTag, RatingMode } from "./rift-rating";

export const ratingTagConfig = {
  split: {
    csPerMinute: 7,
    maxKp: 0.55,
    towerDamage: 4000,
    minSharedDamage: 2500,
    unknownRoleDamage: 8000,
    towerShare: 0.3,
    minTowerReports: 4,
  },
  roam: { beforeMs: 840_000, low: 2, high: 4, swiftplayHigh: 5 },
  gold: {
    firstMinute: 10,
    swiftplayLateMinute: 15,
    riftLateMinute: 25,
    swingPercent: 8,
    swingGold: 2000,
    earlyLeadPercent: 3,
  },
  wellFed: { share: 0.25, aramShare: 0.275, runnerUpRatio: 1.1 },
  carry: { score: 80, gap: 10 },
  discipline: { minutes: 15, deathsPerMinute: 0.15, deadShare: 0.12, kp: 0.5 },
  teamDiff: { score: 75, top: 2, medianGap: 12 },
  roleDiff: { score: 70, gap: 15 },
  epic: { kills: 3, share: 2 / 3 },
  tank: {
    top: 2,
    takenRatio: 1.25,
    tiers: [
      { id: "painless", deathsPerMinute: 0.15, deadShare: 0.12 },
      { id: "heavy-duty", deathsPerMinute: 0.25, deadShare: 0.2 },
    ],
    mayhemTiers: [
      { id: "painless", deathsPerMinute: 0.3, deadShare: 0.2 },
      { id: "heavy-duty", deathsPerMinute: 0.35, deadShare: 0.25 },
    ],
    targetDummy: { id: "target-dummy", deathsPerMinute: 0.4, deadShare: 0.3 },
  },
  glass: { top: 2, damageRatio: 1.4, aramDamageRatio: 1.65, maxMitigationShare: 0.35 },
} as const;

const catalog = {
  "second-jungler": {
    label: "Second Jungler",
    category: "macro",
    priority: 94,
    description: "At least four takedowns outside the assigned lane before 14:00.",
  },
  roamer: {
    label: "Roamer",
    category: "macro",
    priority: 90,
    description: "Two or three takedowns outside the assigned lane before 14:00.",
  },
  splitpusher: {
    label: "Splitpusher",
    category: "macro",
    priority: 80,
    description: "High farm and tower damage with lower kill participation.",
  },
  "lane-owner": {
    label: "Lane Owner",
    category: "flow",
    priority: 70,
    description: "Held a gold lead over the lane opponent at both early checkpoints.",
  },
  "well-fed": {
    label: "Well Fed",
    category: "flow",
    priority: 55,
    description: "Earned at least a quarter of the team's gold and led the next teammate by 10%.",
  },
  carry: {
    label: "Carry",
    category: "combat",
    priority: 98,
    description: "Led the winning team by at least 10 rating points before the victory bonus.",
  },
  ggez: {
    label: "ggez",
    category: "flow",
    priority: 97,
    description: "Won after a sustained team gold deficit.",
  },
  "chill-we-scale": {
    label: "Chill, we scale",
    category: "flow",
    priority: 76,
    description: "Built a sustained late gold lead and won after a close early game.",
  },
  thrown: {
    label: "Thrown",
    category: "flow",
    priority: 95,
    description: "Lost after holding a sustained team gold lead.",
  },
  discipline: {
    label: "Discipline",
    category: "flow",
    priority: 60,
    description: "Stayed alive and contributed to at least half the team's kills.",
  },
  "team-diff": {
    label: "Team diff",
    category: "flow",
    priority: 87,
    description: "Placed near the top of the lobby in a loss with a large team rating gap.",
  },
  "role-diff": {
    label: "Role diff",
    category: "flow",
    priority: 84,
    description: "Outscored the opposing player in the same role by at least 15 points.",
  },
  mine: {
    label: "Mine",
    category: "objective",
    priority: 100,
    description: "Stole a recorded epic objective.",
  },
  "dragon-slayer": {
    label: "Dragon Slayer",
    category: "objective",
    priority: 92,
    description:
      "Took part in at least three dragon, Baron or Herald kills and two thirds of those secured in the match.",
  },
  painless: {
    label: "Painless",
    category: "tank",
    priority: 88,
    description: "Absorbed heavy pressure while rarely dying.",
  },
  "heavy-duty": {
    label: "Heavy Duty",
    category: "tank",
    priority: 73,
    description: "Absorbed heavy pressure and stayed alive for most of the game.",
  },
  "target-dummy": {
    label: "Target Dummy",
    category: "tank",
    priority: 58,
    description:
      "Took some of the highest damage in the lobby and met the frontline survival threshold.",
  },
  "glass-cannon": {
    label: "Glass Cannon",
    category: "combat",
    priority: 82,
    description: "Dealt exceptional champion damage with a low share of incoming damage mitigated.",
  },
} satisfies Record<string, Omit<MatchTag, "id">>;

export interface RiftGoldFrame {
  timestampMs: number;
  blueGold: number;
  redGold: number;
}

export function riftGoldTrends(frames: RiftGoldFrame[], mode: "rift" | "swiftplay") {
  const limits = ratingTagConfig.gold;
  const lateMinute = mode === "swiftplay" ? limits.swiftplayLateMinute : limits.riftLateMinute;
  const byMinute = new Map<number, RiftGoldFrame>();
  for (const frame of frames) {
    const minute = Math.round(frame.timestampMs / 60_000);
    const offset = Math.abs(frame.timestampMs - minute * 60_000);
    if (minute < limits.firstMinute || offset > 20_000 || frame.blueGold <= 0 || frame.redGold <= 0)
      continue;
    const prior = byMinute.get(minute);
    if (!prior || offset < Math.abs(prior.timestampMs - minute * 60_000))
      byMinute.set(minute, frame);
  }
  const streak = (fromMinute: number, qualifies: (frame: RiftGoldFrame) => boolean) =>
    [...byMinute].some(([minute, frame]) => {
      const next = byMinute.get(minute + 1);
      return minute >= fromMinute && next != null && qualifies(frame) && qualifies(next);
    });
  const forSide = (side: number) => {
    const gap = (f: RiftGoldFrame) => side * (f.blueGold - f.redGold);
    const percent = (f: RiftGoldFrame) => (200 * gap(f)) / (f.blueGold + f.redGold);
    const early = byMinute.get(limits.firstMinute);
    return {
      behind: streak(
        limits.firstMinute,
        (f) => gap(f) <= -limits.swingGold && percent(f) <= -limits.swingPercent,
      ),
      ahead: streak(
        limits.firstMinute,
        (f) => gap(f) >= limits.swingGold && percent(f) >= limits.swingPercent,
      ),
      scaling:
        early != null &&
        percent(early) <= limits.earlyLeadPercent &&
        streak(lateMinute, (f) => percent(f) >= limits.swingPercent),
    };
  };
  return new Map([
    [100, forSide(1)],
    [200, forSide(-1)],
  ]);
}

export interface RiftTagEvidence {
  roams: number;
  gold?: { behind: boolean; ahead: boolean; scaling: boolean };
  epics: number;
  epicTotal: number;
}

const positions = new Set(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]);
const measured = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value) && value > 0;
const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function matchesSplitTag(p: ScoreInput, kp: number | null, allies: ScoreInput[], minutes: number) {
  const limits = ratingTagConfig.split;
  const role = p.teamPosition ?? "";
  const damage = p.damageDealtToTurrets;
  if (
    role === "UTILITY" ||
    role === "JUNGLE" ||
    !measured(damage) ||
    p.cs == null ||
    p.cs / minutes < limits.csPerMinute ||
    kp == null ||
    kp >= limits.maxKp
  )
    return false;

  if (positions.has(role) && damage >= limits.towerDamage) return true;
  if (damage < (positions.has(role) ? limits.minSharedDamage : limits.unknownRoleDamage))
    return false;
  // Historical rows can store unavailable turret damage as zero.
  const reports = allies.map((a) => a.damageDealtToTurrets).filter(measured);
  return (
    reports.length >= limits.minTowerReports &&
    damage >= limits.towerShare * reports.reduce((sum, n) => sum + n, 0)
  );
}

export function applyMatchTags(
  players: ScoreInput[],
  breakdowns: Map<number, ScoreBreakdown>,
  mode: RatingMode | "arena",
  neutralScores?: ReadonlyMap<number, number>,
) {
  const { roam, wellFed, carry, discipline, teamDiff, roleDiff, epic, tank, glass } =
    ratingTagConfig;
  const rift = mode === "rift" || mode === "swiftplay";
  const arena = mode === "arena";
  const aram = mode === "aram";
  const swiftplay = mode === "swiftplay";
  const goldShare = aram ? wellFed.aramShare : wellFed.share;
  const damageRatio = aram ? glass.aramDamageRatio : glass.damageRatio;
  const secondJungler = swiftplay ? roam.swiftplayHigh : roam.high;
  const tankTiers = [...(mode === "mayhem" ? tank.mayhemTiers : tank.tiers), tank.targetDummy];
  const taken = players.map((p) => p.totalDamageTaken).filter(measured);
  const damage = players.map((p) => p.totalDamageDealtToChampions).filter(measured);
  const takenMedian = taken.length > players.length / 2 ? median(taken) : null;
  const damageMedian = damage.length > players.length / 2 ? median(damage) : null;

  for (const p of players) {
    const b = breakdowns.get(p.participantId);
    if (!b || b.flags.afk || !measured(p.gameDuration)) continue;
    const tags: MatchTag[] = [];
    const add = (id: keyof typeof catalog, description = catalog[id].description) =>
      tags.push({ id, ...catalog[id], description });
    const minutes = p.gameDuration / 60;
    const ratesKnown =
      p.secondsDead != null &&
      Number.isFinite(p.secondsDead) &&
      p.secondsDead >= 0 &&
      p.secondsDead <= p.gameDuration &&
      p.deaths >= 0;
    const deadShare = ratesKnown && p.secondsDead != null ? p.secondsDead / p.gameDuration : null;
    const deathRate = p.deaths / minutes;
    const allies = players.filter((a) =>
      arena ? a.subteamId === p.subteamId : a.teamId === p.teamId,
    );
    const kills = allies.reduce((sum, a) => sum + a.kills, 0);
    const kp = kills > 0 ? (p.kills + p.assists) / kills : null;

    // Participants share the match duration, so ordering by damage also orders damage per minute.
    const tier =
      takenMedian != null &&
      p.totalDamageTaken >= takenMedian * tank.takenRatio &&
      taken.filter((n) => n > p.totalDamageTaken).length < tank.top &&
      deadShare != null
        ? tankTiers.find((t) => deathRate <= t.deathsPerMinute && deadShare <= t.deadShare)
        : undefined;
    if (tier) add(tier.id);
    // shortcut: the database stores unreported mitigation as zero, accept zero when provenance is available.
    if (
      !tier &&
      damageMedian != null &&
      p.totalDamageDealtToChampions >= damageMedian * damageRatio &&
      damage.filter((n) => n > p.totalDamageDealtToChampions).length < glass.top &&
      measured(p.totalDamageTaken) &&
      measured(p.damageSelfMitigated) &&
      p.damageSelfMitigated <=
        glass.maxMitigationShare * (p.damageSelfMitigated + p.totalDamageTaken)
    )
      add("glass-cannon");

    if (
      minutes >= discipline.minutes &&
      deathRate <= discipline.deathsPerMinute &&
      deadShare != null &&
      deadShare <= discipline.deadShare &&
      kp != null &&
      kp >= discipline.kp
    )
      add("discipline");

    if (!arena) {
      const teammates = allies.filter((a) => a.participantId !== p.participantId);
      const enemies = players.filter((a) => a.teamId !== p.teamId);
      if (
        allies.every((a) => measured(a.goldEarned)) &&
        p.goldEarned >= goldShare * allies.reduce((sum, a) => sum + a.goldEarned, 0) &&
        p.goldEarned >= wellFed.runnerUpRatio * Math.max(...teammates.map((a) => a.goldEarned))
      )
        add(
          "well-fed",
          aram
            ? "Earned at least 27.5% of the team's gold and led the next teammate by 10%."
            : undefined,
        );

      const score = neutralScores?.get(p.participantId);
      if (score != null && neutralScores) {
        const peers = teammates.map((a) => neutralScores.get(a.participantId));
        const opponents = enemies.map((a) => neutralScores.get(a.participantId));
        if (peers.every((n) => n != null) && opponents.every((n) => n != null)) {
          if (p.win && score >= carry.score && score - Math.max(...peers) >= carry.gap)
            add("carry");
          if (
            !p.win &&
            score >= teamDiff.score &&
            [...peers, ...opponents].filter((n) => n > score).length < teamDiff.top &&
            median(opponents) - median(peers) >= teamDiff.medianGap
          )
            add("team-diff");
        }
        if (
          rift &&
          p.teamPosition &&
          positions.has(p.teamPosition) &&
          score >= roleDiff.score &&
          teammates.every((a) => a.teamPosition !== p.teamPosition)
        ) {
          const counterparts = enemies.filter((a) => a.teamPosition === p.teamPosition);
          const opponent =
            counterparts.length === 1
              ? neutralScores.get(counterparts[0].participantId)
              : undefined;
          if (opponent != null && score - opponent >= roleDiff.gap) add("role-diff");
        }
      }
    }

    if (rift) {
      if (p.tempo?.laneLead) add("lane-owner");
      if (matchesSplitTag(p, kp, allies, minutes)) add("splitpusher");
      const evidence = p.tagEvidence;
      if (evidence) {
        if (evidence.roams >= secondJungler)
          add(
            "second-jungler",
            swiftplay
              ? "At least five takedowns outside the assigned lane before 14:00."
              : undefined,
          );
        else if (evidence.roams >= roam.low)
          add(
            "roamer",
            swiftplay ? "Two to four takedowns outside the assigned lane before 14:00." : undefined,
          );
        if (p.win && evidence.gold?.behind) add("ggez");
        else if (!p.win && evidence.gold?.ahead) add("thrown");
        else if (p.win && evidence.gold?.scaling) add("chill-we-scale");
        if (evidence.epics >= epic.kills && evidence.epics >= evidence.epicTotal * epic.share)
          add("dragon-slayer");
      }
      if ((p.objectivesStolen ?? 0) > 0) add("mine");
    }
    b.tags = tags.sort((a, other) => other.priority - a.priority);
  }
}
