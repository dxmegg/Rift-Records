// oxlint-disable-next-line import/default -- electron-vite turns this import into a worker factory
import createCompressionWorker from "./live-compression-worker?nodeWorker";
import type { StoredLiveBody } from "../../shared/api";

export function encodeLiveRecording(data: StoredLiveBody, final: boolean): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const worker = createCompressionWorker({ workerData: { data, final } });
    worker.once("message", (payload: Uint8Array) => resolve(Buffer.from(payload)));
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("The live recording could not be compressed.")));
  });
}
