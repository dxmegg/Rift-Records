// Diagnostic reports: what may leave the computer is cleaned here, so a check can pin it down.

export const REPORT_MAX_BYTES = 100 * 1024;
export const ERROR_REPORT_GAP_MS = 2 * 60 * 60 * 1000;

// Logs hold ids already redacted (log-format redact); this removes the Windows user name and any Name#TAG
export function sanitizeLog(text: string): string {
  return text
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/"'\r\n]+/gi, "%USER%")
    .replace(/[^\s#"'<>[\]]{3,16}#[A-Za-z0-9]{3,5}\b/g, "<riot-id>");
}

// Keeps the newest lines that fit, whole
export function tailLines(text: string, maxBytes: number): string {
  const lines = text.split("\n");
  const kept: string[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    size += Buffer.byteLength(lines[i]) + 1;
    if (size > maxBytes) break;
    kept.unshift(lines[i]);
  }
  return kept.join("\n");
}

// A report after an error goes out at most once in the gap
export const errorReportDue = (lastSentAt: number, now: number): boolean =>
  now - lastSentAt >= ERROR_REPORT_GAP_MS;
