import { ChevronDown } from "lucide-react";
import { PANEL_HEADING } from "../components/live/shared";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";

const SECTIONS: { title: string; items: [question: string, answer: string][] }[] = [
  {
    title: "Rift Rating",
    items: [
      [
        "What is Rift Rating?",
        "A score from 10 to 100 for how you played one match. It grades your own game: winning or losing adds nothing.",
      ],
      [
        "What goes into it?",
        "KDA, kill participation, damage dealt, damage taken and mitigated, healing and shielding, crowd control and gold. Summoner's Rift adds objectives, vision and CS. The weights depend on how you played (tank, support, damage and so on), and multikills or a clear damage lead add a bonus.",
      ],
      [
        "Where do I see why I got a score?",
        "Hover a score to see each part and your place in the lobby, or click it to open the breakdown.",
      ],
      [
        "What are MVP and ACE?",
        "MVP is the best player of the winning team, ACE the best of the losing team.",
      ],
      [
        "Why does a match have no score?",
        "Remakes, custom games and lobbies without a single kill are not scored.",
      ],
      [
        "A score looks wrong or is missing",
        "Open Tools → Repair Center and run Recalculate scores.",
      ],
    ],
  },
  {
    title: "Tools",
    items: [
      [
        "What is in Tools?",
        "The list on the left of every Tools page. Get data: Data Downloader, Static data, Accounts. Fix: Database Scanner, Repair Center, Game Inspector. Keep safe: Backups, Maintenance. Advanced: Table Browser, Jobs & Logs. Score: Score simulator. Overview shows what the database holds and the state of each tool.",
      ],
      [
        "Games are missing from my history",
        "Open Tools → Data Downloader and press Check and plan to see what a source lists that is not stored yet.",
      ],
      [
        "Can I leave a page while something is running?",
        "Yes. Downloads, scans and repairs carry on, and the top bar shows their progress on every page. Click it to go back to the tool. The bell keeps a note of how each one ended.",
      ],
    ],
  },
  {
    title: "Tier List",
    items: [
      [
        "Whose games does the Tier List count?",
        "Every player in your saved games, searched players included. Each mode is ranked on its own, and All matches shows Mayhem (ARAM in Best Runes, because Mayhem has no runes). Mayhem Classic games do not count.",
      ],
      [
        "How are champions, items and runes placed in S to D?",
        "By win rate pulled toward 50% with 20 extra games (10 wins, 10 losses), so a few lucky games do not put anything on top. S is 4 points or more above 50%, A 1.5 or more, B within 1.5 either way, C down to 4 below, D lower. Each needs at least 5 games to get a tier. Best Items counts finished items and upgraded boots, not components or starting items.",
      ],
      [
        "Why do augments have no win rates?",
        "Riot does not allow apps to show them. Most Picked orders augments by how often they are taken within their rarity, and an augment's own page shows what changes in your games with it against games on the same champions without it.",
      ],
    ],
  },
  {
    title: "Collection",
    items: [
      [
        "What is in Collection?",
        "Achievements are personal milestones counted from your saved games. Personal Best holds your records: the highest and best figures from your own matches. Challenges are the League client's own challenges; with the client closed you see the last saved copy and its age.",
      ],
      [
        "What is the difference from Leaderboards?",
        "Collection is about you. Leaderboards compare players: Ranking by Rift Valor, and online records.",
      ],
    ],
  },
  {
    title: "Data and backups",
    items: [
      [
        "Where is my data?",
        "On this computer, in %APPDATA%\\rift-records unless you chose other folders in Settings. There is no Rift Records account. The Storage page shows what is kept.",
      ],
      [
        "Are backups made automatically?",
        "With automatic backups turned on, a weekly and a monthly snapshot are taken. Before risky steps such as an import or a delete, Rift Records asks about a backup. The newest snapshot of each kind is kept, and so is an older one that holds more than twice as many games.",
      ],
      [
        "How do I move my data to another computer?",
        "In Settings → Backups, use Export to save your matches to a file, then Import on the other computer.",
      ],
      ["Does uninstalling delete my matches?", "No, unless you choose to delete them."],
    ],
  },
];

export default function Help() {
  return (
    <>
      <PageHeader titleStyle="utility" artKey="Soraka" title="Help" />
      <div data-surface="operate" className="columns-1 gap-4 xl:columns-2">
        {SECTIONS.map((section) => (
          <Panel key={section.title} className="mb-4 break-inside-avoid">
            <h2 className={PANEL_HEADING}>{section.title}</h2>
            {section.items.map(([question, answer]) => (
              <details key={question} className="group border-b border-lol-border/50 last:border-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 text-body font-medium text-lol-text-bright hover:text-lavender">
                  {question}
                  <ChevronDown className="size-4 shrink-0 text-lol-text transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-3 text-body text-lol-text">{answer}</p>
              </details>
            ))}
          </Panel>
        ))}
      </div>
    </>
  );
}
