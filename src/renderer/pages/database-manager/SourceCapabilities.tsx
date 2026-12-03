import { SOURCE_LABELS } from "../../../shared/data-download";
import {
  DATA_KIND_LABELS,
  SOURCE_CAPABILITIES,
  type DataKind,
  type SourceCapability,
} from "../../../shared/source-capabilities";
import { queueLabel } from "../../components/QueueSelect";
import { Panel } from "../../components/Panel";

const KINDS = Object.keys(DATA_KIND_LABELS) as DataKind[];

function queuesText(queues: SourceCapability["queues"]): string {
  return queues === "all" ? "All" : `All but ${queues.except.map(queueLabel).join(", ")}`;
}

// The downloader's sources side by side, from the one table the smart fill also follows
export function SourceCapabilities() {
  const rows = Object.values(SOURCE_CAPABILITIES);
  return (
    <Panel>
      <details>
        <summary className="cursor-pointer font-display text-[16px] font-bold text-lol-text-bright">
          What each source can do
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl w-full min-w-[760px] text-left text-[12.5px]">
            <thead>
              <tr>
                <th className="cursor-default">Source</th>
                {KINDS.map((kind) => (
                  <th key={kind} className="cursor-default whitespace-normal !text-center">
                    {DATA_KIND_LABELS[kind]}
                  </th>
                ))}
                <th className="cursor-default !text-left">Game modes</th>
                <th className="cursor-default !text-left">How far back</th>
                <th className="cursor-default !text-left">Limits</th>
                <th className="cursor-default whitespace-normal !text-left">Needs the client</th>
              </tr>
            </thead>
            <tbody className="text-lol-text-bright">
              {rows.map((row) => (
                <tr key={row.source}>
                  <td className="min-w-[130px] font-semibold">
                    {SOURCE_LABELS[row.source]}
                    {row.note && (
                      <div className="whitespace-normal text-[11px] font-normal text-lol-text">
                        {row.note}
                      </div>
                    )}
                  </td>
                  {KINDS.map((kind) => (
                    <td
                      key={kind}
                      className={`text-center ${row.gives.includes(kind) ? "text-lol-win" : "text-lol-text"}`}
                    >
                      {row.gives.includes(kind) ? "✓" : "—"}
                    </td>
                  ))}
                  <td className="min-w-[110px] whitespace-normal !text-left">
                    {queuesText(row.queues)}
                  </td>
                  <td className="min-w-[110px] whitespace-normal !text-left">{row.history}</td>
                  <td className="min-w-[130px] whitespace-normal !text-left text-lol-text">
                    {row.limits}
                  </td>
                  <td className="!text-left">{row.needsClient ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11.5px] text-lol-text">
          From the app&apos;s code and checks on live data. &quot;Not measured yet&quot; means
          nobody has checked how far back the source reaches.
        </p>
      </details>
    </Panel>
  );
}
