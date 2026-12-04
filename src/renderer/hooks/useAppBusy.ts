import { useEffect, useState } from "react";
import { isActive } from "../../shared/jobs";

// Whether the app is working in the background: a job of the engine, or a backup, export, import
// or restore in the main process
export function useAppBusy(): boolean {
  const [mainBusy, setMainBusy] = useState(false);
  const [jobsBusy, setJobsBusy] = useState(false);

  useEffect(() => {
    const offBusy = window.api.onAppBusy(setMainBusy);
    const offJobs = window.api.onJobsUpdate((update) => setJobsBusy(update.jobs.some(isActive)));
    void window.api.isAppBusy().then(setMainBusy);
    void window.api.getJobsState().then((state) => setJobsBusy(state.jobs.some(isActive)));
    return () => {
      offBusy();
      offJobs();
    };
  }, []);

  return mainBusy || jobsBusy;
}
