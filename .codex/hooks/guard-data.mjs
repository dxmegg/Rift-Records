// PreToolUse guard: Claude may read data/, but not write, move or delete there
// (except plans in "Baza Planów" and "archiwum"). Copying out of data/ is a read.
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const dataDir = path.join(root, "data");
const allowed = ["Baza Planów", "archiwum"].map((d) => path.join(dataDir, d) + path.sep);

const input = JSON.parse(
  await new Promise((r) => {
    let s = "";
    process.stdin.on("data", (c) => (s += c)).on("end", () => r(s || "{}"));
  }),
);
const ti = input.tool_input ?? {};

const block = (what) => {
  console.error(
    `Blocked: ${what} touches data/ (protected; read-only except Baza Planów and archiwum).`,
  );
  process.exit(2);
};

const protectedRef = /(^|[\s"'=:\\/])data[\\/](?!Baza Plan|archiwum)/i;
const copyVerb = /(^|\s)(cp|copy|Copy-Item)\s/i;
const writeVerb =
  /(\brm\b|\brmdir\b|\bdel\b|\bmv\b|\bmove\b|Remove-Item|Move-Item|Set-Content|Add-Content|Out-File|New-Item|Rename-Item|\btee\b|\btruncate\b|sed\s+-i|git\s+(clean|checkout|restore|reset)|>\s*\S*data[\\/])/i;

const filePath = ti.file_path ?? ti.notebook_path;
if (filePath) {
  const p = path.resolve(root, filePath);
  const inData = p === dataDir || p.startsWith(dataDir + path.sep);
  if (inData && !allowed.some((a) => (p + path.sep).startsWith(a))) block(p);
} else if (typeof ti.command === "string") {
  for (const seg of ti.command.split(/&&|\|\||;|\||\n/)) {
    if (!protectedRef.test(seg)) continue;
    if (copyVerb.test(seg) && !writeVerb.test(seg)) {
      // copy only writes to its last argument (the destination)
      const last =
        seg
          .trim()
          .split(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/)
          .pop() ?? "";
      if (protectedRef.test(" " + last)) block("copy into");
    } else if (writeVerb.test(seg) || copyVerb.test(seg)) block("command");
  }
}
