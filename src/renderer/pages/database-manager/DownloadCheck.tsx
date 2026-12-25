import {
  MODE_LABELS,
  SOURCE_LABELS,
  type DownloadPlan,
  type PreflightCheck,
  type PreflightStatus,
  type StepPlan,
} from "../../../shared/data-download";
import type { SmartFillPlan } from "../../../shared/source-capabilities";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";
import { TransferProgress } from "../../components/TransferProgress";
import { formatDuration } from "../../components/settings/parts";
import { formatNumber } from "../../lib/format";

const STATUS: Record<PreflightStatus, { label: string; className: string }> = {
  ok: { label: "OK", className: "text-lol-win" },
  warn: { label: "Warning", className: "text-[var(--theme-yellow)]" },
  fail: { label: "Blocked", className: "text-lol-loss-text" },
};

export type CheckResult = {
  checks: PreflightCheck[] | null;
  // null: not asked (a start that the checks stopped)
  plan: StepPlan[] | SmartFillPlan | { error: string } | null;
  filtered: boolean;
};

// The checks before a start and what a run would work through; nothing is downloaded
export function DownloadCheck({
  result,
  loading,
  loadingText = null,
}: {
  result: CheckResult | null;
  loading: boolean;
  loadingText?: string | null;
}) {
  if (loading) return <TransferProgress label={loadingText ?? "Checking"} percent={null} />;
  if (!result) return null;
  const { checks, plan, filtered } = result;
  return (
    <Panel className="space-y-4">
      <h2 className="font-display text-title font-bold text-lol-text-bright">Check</h2>
      {checks && (
        <ul className="space-y-1.5 text-body">
          {checks.map((check) => (
            <li key={check.id} className="flex min-w-0 gap-3">
              <span className={`w-16 shrink-0 font-semibold ${STATUS[check.status].className}`}>
                {STATUS[check.status].label}
              </span>
              <span className="w-40 shrink-0 text-lol-text-bright">{check.label}</span>
              <span className="min-w-0 break-words text-lol-text">{check.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {plan && "error" in plan && (
        <EmptyState
          text={`Could not plan the download: ${plan.error}`}
          className="text-lol-loss-text"
        />
      )}
      {plan && "bySource" in plan && <SmartFillTable plan={plan} />}
      {plan &&
        Array.isArray(plan) &&
        (plan.length === 1 ? (
          <PlanTable plan={plan[0]} filtered={filtered} />
        ) : (
          <>
            {plan.map((step, index) => (
              <div key={index} className="space-y-2">
                <h3 className="text-body font-semibold text-lol-text-bright">
                  {index + 1}. {SOURCE_LABELS[step.step.source]} · {MODE_LABELS[step.step.mode]}
                </h3>
                <PlanTable plan={step} filtered={filtered} />
              </div>
            ))}
            <p className="text-caption text-lol-text">
              Each step counts what is missing now: games an earlier step fills are not asked for
              again, so later steps usually do fewer.
            </p>
          </>
        ))}
    </Panel>
  );
}

function PlanTable({ plan, filtered }: { plan: DownloadPlan; filtered: boolean }) {
  if (plan.total === 0) {
    return (
      <EmptyState
        text={filtered ? "0 games match the targets." : "Nothing to download for these accounts."}
      />
    );
  }
  return (
    <div className="space-y-2">
      <div className="max-h-[320px] overflow-auto">
        <table className="w-full min-w-[560px] text-left text-body">
          <thead className="sticky top-0 bg-lol-card text-label uppercase tracking-wider text-lol-text">
            <tr>
              {["Account", "Games to do", "Set aside", "Not on the source"].map((head) => (
                <th
                  key={head}
                  className={`px-2 py-1.5 font-semibold ${head === "Account" ? "" : "text-right"}`}
                >
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums text-lol-text-bright">
            {plan.accounts.map((account, index) => (
              <tr key={`${account.account}-${index}`} className="border-t border-white/[0.05]">
                <td className="max-w-[200px] px-2 py-1 font-sans" title={account.account}>
                  <span className="line-clamp-2 wrap-anywhere">{account.account}</span>
                </td>
                <td className="px-2 py-1 text-right">
                  {account.note && (
                    <span className="mr-2 font-sans text-lol-text">{account.note}</span>
                  )}
                  {account.games === null ? "?" : formatNumber(account.games)}
                </td>
                <td className="px-2 py-1 text-right">{formatNumber(account.setAside)}</td>
                <td className="px-2 py-1 text-right">{formatNumber(account.notOnSource)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-body text-lol-text-bright">
        {plan.total === null
          ? "The total is known once the source lists the games."
          : `${formatNumber(plan.total)} ${plan.total === 1 ? "game" : "games"} in all.`}
        {plan.riotMinutes !== null &&
          ` At the paced Riot limit about ${formatDuration(plan.riotMinutes * 60_000)}.`}
      </p>
      <p className="text-caption text-lol-text">
        Set aside: games a source already answered it does not have; gap fills leave them out. Not
        on the source: Mayhem games, which Match-V5 does not serve.
      </p>
    </div>
  );
}

function SmartFillTable({ plan }: { plan: SmartFillPlan }) {
  if (plan.total === 0) return <EmptyState text="Nothing to fill for these accounts." />;
  const rows = plan.bySource.filter((line) => line.games > 0 || line.fallback > 0);
  return (
    <div className="space-y-3">
      <table className="w-full max-w-[640px] text-left text-body">
        <thead className="text-label uppercase tracking-wider text-lol-text">
          <tr>
            <th className="px-2 py-1.5 font-semibold">Source</th>
            <th className="px-2 py-1.5 text-right font-semibold">Games</th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums text-lol-text-bright">
          {rows.map((line) => (
            <tr key={line.source} className="border-t border-white/[0.05]">
              <td className="px-2 py-1">{SOURCE_LABELS[line.source]}</td>
              <td className="px-2 py-1 text-right">
                {line.fallback > 0 && (
                  <span className="mr-2 font-sans text-lol-text">
                    fallback for {formatNumber(line.fallback)}{" "}
                    {line.fallback === 1 ? "game" : "games"}
                  </span>
                )}
                {formatNumber(line.games)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.unrecoverable.length > 0 && (
        <table className="w-full max-w-[640px] text-left text-body">
          <thead className="text-label uppercase tracking-wider text-lol-text">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Can&apos;t be recovered</th>
              <th className="px-2 py-1.5 text-right font-semibold">Games</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums text-lol-text-bright">
            {plan.unrecoverable.map((line) => (
              <tr key={line.reason} className="border-t border-white/[0.05]">
                <td className="px-2 py-1">{line.reason}</td>
                <td className="px-2 py-1 text-right">{formatNumber(line.games)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-body text-lol-text-bright">
        {formatNumber(plan.total)} {plan.total === 1 ? "game" : "games"} missing data in all.
      </p>
      <p className="text-caption text-lol-text">
        Each step asks only for what is still missing after the steps before it. Match-V5 steps in
        for games the service fails on, in modes it serves.
      </p>
    </div>
  );
}
