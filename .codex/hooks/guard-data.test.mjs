import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const cases = [
  [2, { file_path: path.join(root, "data", "x.db") }],
  [0, { file_path: path.join(root, "data", "Baza Planów", "p.md") }],
  [0, { file_path: path.join(root, "src", "a.ts") }],
  [2, { command: "rm data/backups/a.db" }],
  [2, { command: "Remove-Item data\\backups\\a.db" }],
  [2, { command: "echo x > data/a.json" }],
  [0, { command: "ls data/ && cat data/x.json" }],
  [0, { command: 'mv "data/Baza Planów/a.md" data/archiwum/' }],
  [0, { command: 'cp data/woliber.gif "/c/Users/x/Easter eggi/woliber.gif"' }],
  [0, { command: 'Copy-Item data\\woliber.gif "C:\\Users\\x\\Easter eggi\\"' }],
  [2, { command: "cp /tmp/a.db data/matches.db" }],
  [2, { command: 'cp "/tmp/a b.db" "data/a.db"' }],
  [2, { command: "ls && cp x.txt data/y.txt" }],
  [2, { command: "mv data/woliber.gif /tmp/" }],
];
let bad = 0;
for (const [want, ti] of cases) {
  const r = spawnSync("node", [path.join(import.meta.dirname, "guard-data.mjs")], {
    input: JSON.stringify({ tool_input: ti }),
    encoding: "utf8",
  });
  if (r.status !== want) {
    bad++;
    console.log("FAIL", want, r.status, JSON.stringify(ti));
  }
}
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
