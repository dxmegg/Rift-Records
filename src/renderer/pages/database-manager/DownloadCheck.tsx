import {
  MODE_LABELS,
  SOURCE_LABELS,
  type DownloadPlan,
  type PreflightCheck,
  type PreflightStatus,
  type StepPlan,
} from "../../../shared/data-download";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";
import { TransferProgress } from "../../components/TransferProgress";
import { formatDuration } from "../../components/settings/parts";

const STATUS: Record<PreflightStatus, { label: string; className: string }> = {
  ok: { label: "OK", className: "text-lol-win" },
  warn: { label: "Warning", className: "text-[var(--theme-yellow)]" },
  fail: { label: "Blocked", className: "text-lol-loss" },
};

export type CheckResult = {
  checks: PreflightCheck[] | null;
  // null: not asked (a start that the checks stopped)
  plan: StepPlan[] | { error: string } | null;
  filtered: boolean;
};

// The checks before a start and what a run would work through; nothing is downloaded
export function DownloadCheck({
  result,
  loading,
}: {
  result: CheckResult | null;
  loading: boolean;
}) {
  if (loading) return <TransferProgress label="Checking" percent={null} />;
  if (!result) return null;
  const { checks, plan, filtered } = result;
  return (
    <Panel className="space-y-4">
      <h2 className="font-display text-[16px] font-bold text-lol-text-bright">Check</h2>
      {checks && (
        <ul className="space-y-1.5 text-[12.5px]">
          {checks.map((check) => (
            <li key={check.id} className="flex min-w-0 gap-3">
              <span className={`w-16 shrink-0 font-semibold ${STATUS[check.status].className}`}>
                {STATUS[check.status].label}
              </span>
              <span className="w-40 shrink-0 text-lol-text-bright">{check.label}</span>
              <span className="min-w-0 truncate text-lol-text" title={check.detail}>
                {check.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
      {plan && "error" in plan && (
        <EmptyState text={`Could not plan the download: ${plan.error}`} />
      )}
      {plan &&
        !("error" in plan) &&
        (plan.length === 1 ? (
          <PlanTable plan={plan[0]} filtered={filtered} />
        ) : (
          <>
            {plan.map((step, index) => (
              <div key={index} className="space-y-2">
                <h3 className="text-[13px] font-semibold text-lol-text-bright">
                  {index + 1}. {SOURCE_LABELS[step.step.source]} · {MODE_LABELS[step.step.mode]}
                </h3>
                <PlanTable plan={step} filtered={filtered} />
              </div>
            ))}
            <p className="text-[11.5px] text-lol-text">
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
        <table className="w-full min-w-[560px] text-left text-[12.5px]">
          <thead className="sticky top-0 bg-lol-card text-[11px] uppercase tracking-wider text-lol-text">
            <tr>
              {["Account", "Games to do", "Set aside", "Not on the source"].map((head) => (
                <th key={head} className="px-2 py-1.5 font-semibold">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums text-lol-text-bright">
            {plan.accounts.map((account, index) => (
              <tr key={`${account.account}-${index}`} className="border-t border-white/[0.05]">
                <td className="max-w-[200px] truncate px-2 py-1" title={account.account}>
                  {account.account}
                </td>
                <td className="px-2 py-1">
                  {account.games ?? "?"}
                  {account.note && (
                    <span className="ml-2 text-lol-text" title={account.note}>
                      {account.note}
                    </span>
                  )}
                </td>
                <td className="px-2 py-1">{account.setAside}</td>
                <td className="px-2 py-1">{account.notOnSource}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12.5px] text-lol-text-bright">
        {plan.total === null
          ? "The total is known once the source lists the games."
          : `${plan.total} ${plan.total === 1 ? "game" : "games"} in all.`}
        {plan.riotMinutes !== null &&
          ` At the paced Riot limit about ${formatDuration(plan.riotMinutes * 60_000)}.`}
      </p>
      <p className="text-[11.5px] text-lol-text">
        Set aside: games a source already answered it does not have; gap fills leave them out. Not
        on the source: Mayhem games, which Match-V5 does not serve.
      </p>
    </div>
  );
}
