import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { DataDownloadState } from "../../shared/data-download";

type Summary = Pick<DataDownloadState, "progress" | "canContinue">;

export function HomeDownloadStatus() {
  const [summary, setSummary] = useState<Summary>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedUpdate = false;
    const update = ({ progress, canContinue }: Summary) => {
      setSummary({ progress, canContinue });
      setFailed(false);
    };
    const off = window.api.onDataDownloadUpdate((state) => {
      receivedUpdate = true;
      update(state);
    });
    window.api.getDataDownloadState().then(
      (state) => {
        if (active && !receivedUpdate) update(state);
      },
      () => {
        if (active && !receivedUpdate) setFailed(true);
      },
    );
    return () => {
      active = false;
      off();
    };
  }, []);

  const run = summary?.progress;
  const running = !run?.cancelled && (run?.phase === "preparing" || run?.phase === "downloading");
  const successful = run?.phase === "done" && !run.cancelled && run.failed === 0;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-lol-text">
      <p>
        <strong className="text-lol-text-bright">Manual download · </strong>
        {failed && "Status unavailable"}
        {!failed && !summary && "Loading status…"}
        {summary && !run && "No download recorded in this app session"}
        {running && (run.account ? `Running · ${run.account}` : "Preparing")}
        {successful &&
          (run.endedAt == null
            ? "Completed"
            : `Completed ${new Date(run.endedAt).toLocaleString()}`)}
        {run &&
          !running &&
          !successful &&
          (run.cancelled ? "Stopped" : run.phase === "error" ? "Failed" : "Completed with errors")}
      </p>
      <Link
        className="font-semibold text-lol-crimson-bright hover:text-lol-text-bright"
        to={running || summary?.canContinue || !run ? "/tools/downloader" : "/tools/jobs"}
      >
        {summary?.canContinue ? "Open downloader to resume" : "View download status"}
      </Link>
    </div>
  );
}
