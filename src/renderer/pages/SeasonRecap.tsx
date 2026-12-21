import { PageHeader } from "../components/SplashHero";
import { EmptyState } from "../components/EmptyState";

export default function SeasonRecap() {
  return (
    <div className="flex min-h-full w-full flex-col gap-4">
      <PageHeader artKey="Ashe" title="Season Recap" />
      <EmptyState text="Nothing here yet." variant="roomy" />
    </div>
  );
}
