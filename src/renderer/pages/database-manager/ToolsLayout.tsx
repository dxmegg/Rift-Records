import { NavLink, Outlet } from "react-router-dom";

// Every /tools page: the list of tools on the left (above the page in a narrow window)
const GROUPS: { title: string | null; tools: [to: string, name: string][] }[] = [
  { title: null, tools: [["/tools", "Overview"]] },
  {
    title: "Get data",
    tools: [
      ["/tools/downloader", "Data Downloader"],
      ["/tools/static", "Static data"],
      ["/tools/accounts", "Accounts"],
    ],
  },
  {
    title: "Fix",
    tools: [
      ["/tools/scanner", "Database Scanner"],
      ["/tools/repair", "Repair Center"],
      ["/tools/game", "Game Inspector"],
    ],
  },
  {
    title: "Keep safe",
    tools: [
      ["/tools/backups", "Backups"],
      ["/tools/maintenance", "Maintenance"],
    ],
  },
  {
    title: "Advanced",
    tools: [
      ["/tools/tables", "Table Browser"],
      ["/tools/jobs", "Jobs & Logs"],
    ],
  },
  { title: "Score", tools: [["/tools/score", "Score simulator"]] },
];

export default function ToolsLayout() {
  return (
    <div className="flex min-h-full w-full flex-col gap-5 lg:flex-row">
      <nav
        aria-label="Tools"
        className="flex shrink-0 flex-wrap gap-x-5 gap-y-3 lg:sticky lg:top-0 lg:w-44 lg:flex-col lg:flex-nowrap lg:self-start"
      >
        {GROUPS.map((group) => (
          <div key={group.title ?? "overview"} className="flex flex-col gap-0.5">
            {group.title && (
              <div className="px-3 text-caption font-bold uppercase tracking-wider text-lol-text">
                {group.title}
              </div>
            )}
            {group.tools.map(([to, name]) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/tools"}
                className={({ isActive }) =>
                  `relative rounded-item px-3 py-1.5 text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
                    isActive
                      ? "bg-card-active font-semibold text-lol-text-bright before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:bg-brand"
                      : "text-lol-text hover:bg-white/5 hover:text-lol-text-bright"
                  }`
                }
              >
                {name}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
    </div>
  );
}
