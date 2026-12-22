import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import type { MatchListItem } from "../../shared/api";
import {
  readRating,
  rescoreBreakdown,
  type ScoreBreakdown,
  type ScoreComponentKey,
} from "../../shared/opScore";
import { ChampionCombobox } from "../components/ChampionCombobox";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";
import { ScopeChips } from "../components/StatHeader";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatDate, formatNumber } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import { scoreClass } from "../lib/quality";

const LABELS: Record<ScoreComponentKey, string> = {
  kda: "KDA",
  kp: "Kill participation",
  dmg: "Damage dealt",
  taken: "Damage taken",
  heal: "Healing and shields",
  gold: "Gold earned",
  cc: "Crowd control",
  cs: "CS per minute",
  vision: "Vision per minute",
  obj: "Objectives",
};

// What each part measures, in plain words
const EXPLAIN: Record<ScoreComponentKey, string> = {
  kda: "Takedowns you got for every time you died.",
  kp: "The share of your team's kills that had your hand in them.",
  dmg: "What you put into enemy champions, next to a typical teammate.",
  taken: "Hits you soaked up or blocked, next to a typical teammate.",
  heal: "Health and shields you gave teammates, next to a typical teammate.",
  gold: "The money you made, next to a typical teammate.",
  cc: "How long you locked enemies down each minute, judged by what is normal for your champion.",
  cs: "Your farming pace next to a typical teammate. Used on Summoner's Rift.",
  vision: "How fast your vision score grew next to a typical teammate. Used on Summoner's Rift.",
  obj: "Your work on objectives and epic monsters. Used on Summoner's Rift.",
};

// Which role you are judged as: the first row that fits the way you played
const PROFILES: Array<[string, string]> = [
  ["Tank", "You stood in front, but were not a main damage source"],
  ["Battlemage", "You stood in front and hit hard on a mage"],
  ["Bruiser", "You stood in front and hit hard on a melee champion"],
  ["Support", "You kept teammates alive much more than anyone else did"],
  ["Damage class", "You hit hard: judged as your champion's class, otherwise Fighter or Marksman"],
  ["Mixed", "None of these fit: a blend of your champion's two classes"],
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const one = (v: number) => Number(v.toFixed(1)).toString();

function valueText(key: ScoreComponentKey, value: number): string {
  if (key === "kp" || key === "obj") return pct(value);
  if (key === "kda") return one(value);
  if (key === "cc") return `${one(value)} s/min`;
  if (key === "cs" || key === "vision") return `${one(value)}/min`;
  return formatNumber(Math.round(value));
}

type Multikills = { double: number; triple: number; quadra: number; penta: number };

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] text-lol-text">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Fewer ${label}`}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="grid size-8 place-items-center rounded-full border border-lol-border bg-lol-card text-[16px] hover:border-lol-crimson/60"
        >
          −
        </button>
        <span className="w-6 text-center font-display text-[17px] font-bold tabular-nums text-lol-text-bright">
          {value}
        </span>
        <button
          type="button"
          aria-label={`More ${label}`}
          onClick={() => onChange(value + 1)}
          className="grid size-8 place-items-center rounded-full border border-lol-border bg-lol-card text-[16px] hover:border-lol-crimson/60"
        >
          +
        </button>
      </div>
    </div>
  );
}

function Simulator({ match, breakdown }: { match: MatchListItem; breakdown: ScoreBreakdown }) {
  const rows = useMemo(
    () => breakdown.components.filter((c) => c.weight >= 0.5).sort((a, b) => b.weight - a.weight),
    [breakdown],
  );
  const [values, setValues] = useState<Partial<Record<ScoreComponentKey, number>>>({});
  const [multikills, setMultikills] = useState<Multikills>({
    double: match.double_kills,
    triple: match.triple_kills,
    quadra: match.quadra_kills,
    penta: match.penta_kills,
  });
  const [lead, setLead] = useState<number | null>(null);

  const result = rescoreBreakdown(breakdown, {
    values,
    multikills,
    lead: lead ?? undefined,
  });
  const delta = result.score - breakdown.score;
  const bonuses = [
    { label: "Multikill", points: result.multikill },
    { label: "Damage lead", points: result.carry },
  ].filter((b) => b.points > 0);
  const reset = () => {
    setValues({});
    setLead(null);
    setMultikills({
      double: match.double_kills,
      triple: match.triple_kills,
      quadra: match.quadra_kills,
      penta: match.penta_kills,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <Panel>
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[22px] font-extrabold text-lol-text-bright">
              Try other numbers
            </h2>
            <p className="mt-1 text-[14px]">
              Move the sliders to see how the result reacts. Your history stays untouched.
            </p>
          </div>
          <FilterChip onClick={reset}>Restore the real numbers</FilterChip>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          {rows.map((c) => {
            const value = values[c.key] ?? c.value;
            const max = Math.max(c.reference * 1.25, c.value * 1.1, 0.1);
            return (
              <label key={c.key} className="flex flex-col gap-2">
                <span className="flex flex-col items-start gap-2">
                  <span className="text-[15px] text-lol-text-bright">{LABELS[c.key]}</span>
                  <span className="font-display text-[17px] font-extrabold tabular-nums text-lol-text-bright">
                    {valueText(c.key, value)}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={max}
                  step={max / 200}
                  value={value}
                  onChange={(e) => setValues((v) => ({ ...v, [c.key]: Number(e.target.value) }))}
                  className="h-2 w-full cursor-pointer accent-lol-crimson"
                />
              </label>
            );
          })}
        </div>

        <div className="mt-6 border-t border-lol-border/60 pt-5">
          <h3 className="mb-3 text-name font-semibold text-lol-text-bright">Bonuses</h3>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            <Stepper
              label="Double kills"
              value={multikills.double}
              onChange={(double) => setMultikills((m) => ({ ...m, double }))}
            />
            <Stepper
              label="Triple kills"
              value={multikills.triple}
              onChange={(triple) => setMultikills((m) => ({ ...m, triple }))}
            />
            <Stepper
              label="Quadra kills"
              value={multikills.quadra}
              onChange={(quadra) => setMultikills((m) => ({ ...m, quadra }))}
            />
            <Stepper
              label="Penta kills"
              value={multikills.penta}
              onChange={(penta) => setMultikills((m) => ({ ...m, penta }))}
            />
            <label className="flex min-w-[220px] flex-1 flex-col gap-2">
              <span className="flex flex-col items-start gap-2">
                <span className="text-[13px] text-lol-text">Damage lead over the runner-up</span>
                <span className="font-display text-[17px] font-extrabold tabular-nums text-lol-text-bright">
                  {(lead ?? breakdown.carry?.lead ?? 1).toFixed(2)}×
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={2}
                step={0.01}
                value={lead ?? breakdown.carry?.lead ?? 1}
                onChange={(e) => setLead(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-lol-crimson"
              />
            </label>
          </div>
          <p className="mt-3 text-[13px]">
            This extra needs you to be first in damage, at least 1.2× ahead of second place.
          </p>
        </div>
      </Panel>

      <Panel variant="featured" className="xl:sticky xl:top-0 xl:self-start">
        <p className="text-[13px] font-semibold uppercase tracking-widest text-lol-text">
          Your result
        </p>
        <div className="mt-1 flex items-end gap-4">
          <span
            className={`font-display text-[88px] font-extrabold leading-none tabular-nums ${scoreClass(result.score)}`}
          >
            {result.score}
          </span>
          <span className="pb-3 text-[15px] tabular-nums">
            was {breakdown.score}
            {delta !== 0 && (
              <b className={`ml-2 ${delta > 0 ? "text-lol-win" : "text-lol-loss-text"}`}>
                {delta > 0 ? "+" : "−"}
                {Math.abs(delta)}
              </b>
            )}
          </span>
        </div>

        <ul className="mt-5 flex flex-col gap-3 border-t border-lol-border/60 pt-5">
          {result.components
            .filter((c) => c.weight >= 0.5)
            .sort((a, b) => b.weight - a.weight)
            .map((c) => (
              <li key={c.key}>
                <div className="flex flex-col items-start gap-2 text-[14px]">
                  <span className="text-lol-text-bright">{LABELS[c.key]}</span>
                  <span className="font-mono tabular-nums">
                    <b className="text-[16px] text-lol-text-bright">{Math.round(c.points)}</b> /{" "}
                    {Math.round(c.weight)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-lol-win transition-[width] duration-300 ease-out"
                    style={{ width: `${Math.min(100, (c.points / c.weight) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          {bonuses.map((b) => (
            <li
              key={b.label}
              className="flex items-baseline justify-between rounded-tile border border-lol-gold/40 bg-lol-gold/10 px-3 py-2 text-[14px]"
            >
              <span className="font-semibold text-lol-gold-light">{b.label}</span>
              <b className="font-mono tabular-nums text-lol-gold-light">+{one(b.points)}</b>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13px]">
          The targets do not move while you experiment: they come from what your team really did.
          The total is a whole number from 10 to 100.
        </p>
      </Panel>
    </div>
  );
}

function Worth({ breakdown }: { breakdown: ScoreBreakdown }) {
  const rows = breakdown.components
    .filter((c) => c.weight >= 0.5)
    .sort((a, b) => b.weight - a.weight);
  return (
    <Panel>
      <h2 className="font-display text-[22px] font-extrabold text-lol-text-bright">
        Where the points come from
      </h2>
      <p className="mt-1 mb-5 text-stat-label">
        {breakdown.cls
          ? `In this game you were judged as ${breakdown.cls}: ${breakdown.styleLabel}.`
          : breakdown.styleLabel}{" "}
        Every category has its own ceiling. The nearer you get to its target, the more of it you
        collect.
      </p>
      <div className="grid grid-cols-1 divide-line md:grid-cols-2 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none xl:divide-x">
        {rows.map((c) => (
          <div key={c.key} className="flex min-w-0 flex-col px-4 py-2 first:pl-0">
            <div className="flex flex-col items-start gap-2">
              <span className="text-[15px] font-semibold text-lol-text-bright">
                {LABELS[c.key]}
              </span>
              <span className="font-display text-[40px] font-semibold tabular-nums text-lol-text-bright">
                {Math.round(c.weight)}
                <span className="ml-1 text-[12px] font-semibold text-lol-text">pts</span>
              </span>
            </div>
            <div className="my-2 h-1 rounded-full bg-white/10">
              <div className="h-full rounded-full bg-lavender" style={{ width: c.weight + "%" }} />
            </div>
            <p className="flex-1 text-[16px] leading-normal">{EXPLAIN[c.key]}</p>
            <p className="mt-2 text-[15px]">
              Maxed at <b className="text-lol-text-bright">{valueText(c.key, c.reference)}</b>
            </p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 border-t border-lol-border/60 pt-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-name font-semibold text-lol-text-bright">
            Extras and boundaries
          </h3>
          <ul className="flex flex-col gap-2 text-[16px]">
            <li>Your best multikill adds: double 1.75, triple 3.5, quadra 5.25, penta 7.</li>
            <li>
              Being far ahead in damage adds up to 7: it starts at 20% over second place and tops
              out at 70%.
            </li>
            <li>Victory and defeat are not counted, only your own play.</li>
            <li>Results run from 10 to 100 in whole points. Doing nothing leaves you at 10.</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-name font-semibold text-lol-text-bright">
            Which role you are judged as
          </h3>
          <table className="w-full text-left text-[16px]">
            <tbody>
              {PROFILES.map(([name, rule]) => (
                <tr key={name} className="border-b border-lol-border/40 last:border-0">
                  <th className="w-32 py-1.5 pr-3 font-semibold text-lol-text-bright">{name}</th>
                  <td className="py-1.5">{rule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

export default function ScoreSimulator() {
  const champData = useChampionData();
  const [account] = useActiveAccount();
  const queue = useScopedQueue(undefined);
  const [championFilter, setChampionFilter] = useState<number | null>(null);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const { data, loading, error } = useIpc(
    () =>
      window.api.getMatchHistory(5, 0, {
        account,
        queue,
        championId: championFilter ?? undefined,
        lean: true,
      }),
    [account, queue, championFilter],
  );

  const matches = data?.matches ?? [];
  const match = matches.find((m) => m.game_id === pickedId) ?? matches[0];
  const breakdown = match ? readRating(match.score_breakdown_json) : null;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <PageHeader
        chips={<ScopeChips label="Rift Records" />}
        plainSubtitle
        artKey="Viktor"
        title={
          <span className="block text-[0.69em] tracking-[-0.06em]">What makes your score</span>
        }
        subtitle={
          <span className="block max-w-3xl">
            Choose a recent match and play with its stats to learn what matters most. The result,
            from 10 to 100, rates your performance.
            <Link to="/tools" className="mt-2 block text-caption hover:text-lol-text-bright">
              ← Tools
            </Link>
          </span>
        }
      >
        <ChampionCombobox
          value={championFilter}
          onChange={(id) => {
            setChampionFilter(id);
            setPickedId(null);
          }}
          placeholder="Any champion"
          showControls
        />
        <div className="flex flex-wrap gap-2">
          {matches.map((m) => (
            <FilterChip
              key={`${m.game_id}:${m.puuid}`}
              active={m.game_id === match?.game_id}
              onClick={() => setPickedId(m.game_id)}
              className="h-10 px-3.5"
            >
              {getChampionName(champData, m.champion_id)} · {formatDate(m.game_creation)}
              {m.score != null && ` · ${Math.round(m.score)}`}
            </FilterChip>
          ))}
        </div>
      </PageHeader>

      {loading && !data && <EmptyState variant="roomy" text="Loading your games..." />}
      {!loading && error && !data && (
        <EmptyState variant="roomy" text="Your games could not be loaded." />
      )}
      {data && matches.length === 0 && (
        <EmptyState variant="roomy" text="No games match this champion yet." />
      )}
      {match && !breakdown && (
        <EmptyState
          variant="roomy"
          text="This game has no stored score breakdown. Pick another one."
        />
      )}
      {match && breakdown && (
        <>
          <Worth breakdown={breakdown} />
          <Simulator key={`${match.game_id}:${match.puuid}`} match={match} breakdown={breakdown} />
        </>
      )}
    </div>
  );
}
