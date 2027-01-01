import { request } from "node:https";
import type { Credentials, HttpRequestOptions } from "league-connect";

export function requestLcu(
  path: string,
  method: HttpRequestOptions["method"],
  credentials: Credentials,
  signal: AbortSignal,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: credentials.port,
        path,
        method,
        signal,
        auth: `riot:${credentials.password}`,
        headers: { Accept: "*/*", "Content-Type": "application/json" },
        // The client uses its own certificate on loopback; discovery can supply its CA.
        ...(credentials.certificate === undefined
          ? { rejectUnauthorized: false }
          : { ca: credentials.certificate }),
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;
        });
        response.on("error", reject);
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
