// Diagnostic reports: what may leave the computer is cleaned here, so a check can pin it down.

export const REPORT_MAX_BYTES = 100 * 1024;
export const ERROR_REPORT_GAP_MS = 2 * 60 * 60 * 1000;

// Logs hold ids already redacted (log-format redact); this removes the Windows user name, any Name#TAG and game ids
export function sanitizeLog(text: string): string {
  return (
    text
      .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/"'\r\n]+/gi, "%USER%")
      // Folders outside Users can carry a name too; only a file name is kept
      .replace(
        /\b[A-Za-z]:[\\/]+(?:[^\\/"'\r\n:]+[\\/]+)*([^\\/"'\r\n:\s]+\.\w+)?[^\\/"'\r\n:\s]*/g,
        (_path, file?: string) => (file ? `%DIR%/${file}` : "%DIR%"),
      )
      // In brackets the whole name is known, spaces included
      .replace(/\([^()#\r\n]{3,16}#[\p{L}\p{N}]{3,5}\)/gu, "(<riot-id>)")
      .replace(/[^\s#"'<>[\]]{3,16}#[\p{L}\p{N}]{3,5}(?![\p{L}\p{N}_])/gu, "<riot-id>")
      .replace(/(?<![\d.])\d{8,11}(?!\d|\.\d)/g, "<game>")
  );
}

// Expected failures that say nothing about a fault: icon downloads and Node deprecation notes
export const isNoise = (message: string): boolean =>
  /\[dragon-assets\] (\d{3} after|failed after|retrying )|DeprecationWarning/.test(message);

// Drops whole entries: a line without a date belongs to the entry above it
export function dropNoise(text: string): string {
  let keep = true;
  return text
    .split("\n")
    .filter((line) => {
      if (/^\d{4}-\d\d-\d\d /.test(line)) keep = !isNoise(line);
      return keep;
    })
    .join("\n");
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
