import { parentPort, workerData } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import type { StoredLiveBody } from "../../shared/api";

const { data, final } = workerData as { data: StoredLiveBody; final: boolean };
parentPort?.postMessage(gzipSync(JSON.stringify(data), { level: final ? 6 : 1 }));
