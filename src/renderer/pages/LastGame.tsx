import { LiveLastGame } from "../components/live/LiveLastGame";

export default function LastGame() {
  return (
    <div className="mx-auto flex w-full max-w-[2200px] min-w-0 flex-col gap-4">
      <h1 className="font-display text-headline font-bold text-lol-text-bright">Last Game</h1>
      <LiveLastGame />
    </div>
  );
}
