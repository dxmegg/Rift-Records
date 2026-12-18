import { app } from "electron";

// Read when asked: the version is only known once the app is running
export const userAgent = (): string => `RiftRecords/${app.getVersion()}`;
