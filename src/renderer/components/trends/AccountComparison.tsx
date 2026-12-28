import type { AccountListItem, TrendsRange } from "../../../shared/api";
import { shortRegion } from "../../../shared/regions";
import { isStoredPatch } from "../../../shared/version";
import { useActiveMode } from "../../hooks/useActiveMode";
import { useScopedIpc } from "../../hooks/useIpc";
import { useViewState } from "../../hooks/useViewState";
import { formatNumber, formatPatch } from "../../lib/format";
import { useScopedQueue } from "../../lib/historyScope";
import { ChampionCombobox } from "../ChampionCombobox";
import { FilterSelect } from "../MatchFilters";
import QueueSelect, { scopeLabel } from "../QueueSelect";
import { Button } from "../ui/button";
import { ComparisonStats, ComparisonWinRateChange } from "./ComparisonStats";
import { TrendsState } from "./shared";

const nameOf = (account: AccountListItem) =>
  [account.gameName, account.tagLine].filter(Boolean).join("#") || "Unknown account";

export function AccountComparison({ range }: { range: TrendsRange }) {
  const [pickedA, setA] = useViewState<string | undefined>("trends.accountA", undefined);
  const [pickedB, setB] = useViewState<string | undefined>("trends.accountB", undefined);
  const [queueChoice, setQueue] = useViewState<number | undefined>(
    "trends.accountQueue",
    undefined,
  );
  const [championId, setChampion] = useViewState<number | undefined>(
    "trends.accountChampion",
    undefined,
  );
  const [patchChoice, setPatch] = useViewState<string | undefined>(
    "trends.accountPatch",
    undefined,
  );
  const patch = isStoredPatch(patchChoice) ? patchChoice : undefined;
  const queue = useScopedQueue(queueChoice);
  const [mode] = useActiveMode();
  const roster = useScopedIpc(() => window.api.listAccountsWithData(), []);
  const [rosterConfirmed, setRosterConfirmed] = useState(false);
  useEffect(() => {
    if (!roster.isFetching) setRosterConfirmed(true);
  }, [roster.isFetching]);
  const accounts = rosterConfirmed && !roster.error ? (roster.data ?? []) : [];
  const a = accounts.find((account) => account.puuid === pickedA);
  const b = accounts.find((account) => account.puuid === pickedB);
  const ready = a && b && a.puuid !== b.puuid;
  const patches = useScopedIpc(() => window.api.getPatchComparisonPatches("all", queue), [queue]);
  const patchValues = patches.data ?? [];
  const patchOptions = (
    patch && !patchValues.includes(patch) ? [patch, ...patchValues] : patchValues
  ).map((value) => ({ value, label: `Patch ${formatPatch(value)}` }));
  const comparison = useScopedIpc(
    () =>
      ready
        ? window.api.getAccountComparison({
            accounts: [a.puuid, b.puuid],
            queue,
            championId,
            range,
            patch,
          })
        : Promise.resolve(null),
    [a?.puuid, b?.puuid, queue, championId, range, patch],
    !!ready,
  );
  const result = comparison.data;
  const choices = accounts.map((account) => ({
    value: account.puuid,
    label: account.platform
      ? `${nameOf(account)} · ${shortRegion(account.platform)}`
      : nameOf(account),
  }));
  const unavailable = !roster.loading && ((pickedA && !a) || (pickedB && !b));

  if (roster.error) {
    return (
      <TrendsState
        text="Could not load saved accounts."
        error={roster.error}
        onRetry={roster.refetch}
      />
    );
  }
  if (!rosterConfirmed) return <TrendsState text="Loading saved accounts…" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-panel bg-lol-card p-3">
        {(
          [
            ["A", a, b, setA],
            ["B", b, a, setB],
          ] as const
        ).map(([side, selected, other, setAccount]) => (
          <div
            className="grid min-w-0 gap-1"
            key={side}
            role="group"
            aria-label={`Account ${side}`}
          >
            <span className="text-caption text-lol-text">Account {side}</span>
            <FilterSelect
              title={`Account ${side}`}
              placeholder={`Choose account ${side}`}
              className="max-w-full"
              value={selected?.puuid}
              options={choices.filter(
                ({ value }) => value !== other?.puuid || value === selected?.puuid,
              )}
              onChange={setAccount}
            />
          </div>
        ))}
        <div className="grid gap-1">
          <span className="text-caption text-lol-text">Champion</span>
          <ChampionCombobox
            value={championId ?? null}
            onChange={(value) => setChampion(value ?? undefined)}
            placeholder="All champions"
            showControls
          />
        </div>
        <div className="grid gap-1" role="group" aria-label="Shared patch">
          <span className="text-caption text-lol-text">Patch</span>
          <FilterSelect
            title="Shared patch"
            placeholder="All patches"
            value={patch}
            options={patchOptions}
            onChange={setPatch}
          />
        </div>
        {mode === "all" ? (
          <QueueSelect value={queueChoice} onChange={setQueue} showSelected />
        ) : (
          <span className="self-center text-body text-lol-text">
            {queue == null ? "All queues" : scopeLabel(queue)}
          </span>
        )}
      </div>
      {patches.error && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => void patches.refetch()}
        >
          Retry loading patches
        </Button>
      )}
      {unavailable && (
        <p role="status" className="text-body text-lol-text">
          A saved selection is unavailable. Choose a replacement account.
        </p>
      )}
      {!ready ? (
        <TrendsState
          text={
            accounts.length < 2
              ? "Two visible accounts with saved games are needed."
              : "Choose two different accounts to compare."
          }
        />
      ) : comparison.error ? (
        <TrendsState
          text="Could not compare accounts."
          error={comparison.error}
          onRetry={comparison.refetch}
        />
      ) : result ? (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <p className="text-body text-lol-text">
              Shared games{" "}
              <strong className="tabular-nums text-lol-text-bright">
                {formatNumber(result.sharedGames)}
              </strong>
            </p>
            <ComparisonWinRateChange rows={result.rows} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {([a, b] as const).map((account, i) => (
              <ComparisonStats
                key={account.puuid}
                title={`Account ${i === 0 ? "A" : "B"} · ${nameOf(account)}`}
                row={result.rows[i]}
                note={account.platform ? shortRegion(account.platform) : undefined}
                empty="No games match these filters on this account."
              />
            ))}
          </div>
        </>
      ) : (
        <TrendsState text="Comparing accounts…" />
      )}
    </div>
  );
}
import { useEffect, useState } from "react";
