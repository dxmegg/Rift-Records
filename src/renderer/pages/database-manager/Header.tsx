import { Link } from "react-router-dom";

// The title of a Database Manager page, with the way back to its overview
export function ManagerHeader({ title }: { title: string }) {
  return (
    <div className="space-y-1.5">
      <Link
        to="/settings"
        state={{ tab: "manager" }}
        className="text-caption text-lol-text hover:text-lol-text-bright"
      >
        ← Database Manager
      </Link>
      <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
        {title}
      </h1>
    </div>
  );
}
