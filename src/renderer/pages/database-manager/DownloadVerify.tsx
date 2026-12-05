import { Link } from "react-router-dom";
import type { DownloadVerify } from "../../../shared/data-download";
import { EmptyState } from "../../components/EmptyState";
import { Panel } from "../../components/Panel";

// The run's games checked again at its end, as the scanner counts gaps
export function VerifyPanel({ verify }: { verify: DownloadVerify }) {
  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-title font-bold text-lol-text-bright">Verify</h2>
        <span className="text-body text-lol-text">
          {verify.games} {verify.games === 1 ? "game" : "games"} checked again
        </span>
      </div>
      {verify.lines.length === 0 ? (
        <EmptyState text="No gaps left in these games." />
      ) : (
        <table className="w-full max-w-[640px] text-left text-body">
          <thead className="text-label uppercase tracking-wider text-lol-text">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Check</th>
              <th className="px-2 py-1.5 font-semibold">Before → after</th>
              <th className="px-2 py-1.5" />
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums text-lol-text-bright">
            {verify.lines.map((line) => (
              <tr key={line.id} className="border-t border-white/[0.05]">
                <td className="px-2 py-1">{line.label}</td>
                <td className="px-2 py-1">
                  {line.before === null ? (
                    `${line.after} of the new games`
                  ) : (
                    <>
                      {line.before} →{" "}
                      <span className={line.after > 0 ? "text-lol-loss-text" : "text-lol-win"}>
                        {line.after}
                      </span>
                    </>
                  )}
                </td>
                <td className="px-2 py-1">
                  {line.after > 0 && (
                    <Link
                      to={`/wip/database-manager/scanner?check=${encodeURIComponent(line.id)}`}
                      className="text-lol-crimson-bright hover:underline"
                    >
                      Open in Scanner
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-caption text-lol-text">
        Gaps as the scanner counts them, among the games the run listed or brought in. Games a
        source skipped stay in both numbers.
      </p>
    </Panel>
  );
}
