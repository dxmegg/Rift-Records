import type { ReactNode } from "react";
import { HomeCard } from "./HomeCard";

interface StatCardProps {
  label: string;
  value?: ReactNode;
  subtext?: ReactNode;
  // Footer content — rendered below the main card content
  children?: ReactNode;
}

export default function StatCard({ label, value, subtext, children }: StatCardProps) {
  return (
    <HomeCard className="flex flex-col p-4">
      <div className="flex flex-col h-full justify-center gap-2 min-h-0">
        <div className="relative flex items-center gap-1.5 mb-1">
          <span className="text-label xl:text-label 2xl:text-caption font-bold text-lol-text ">
            {label}
          </span>
        </div>
        {value !== undefined && (
          <div className="relative flex items-center min-w-0 mt-1 text-section xl:text-section 2xl:text-section font-bold text-lol-text-bright leading-none">
            {value}
          </div>
        )}
        {subtext && (
          <div className="relative text-caption xl:text-body 2xl:text-body text-lol-text mt-0.5">
            {subtext}
          </div>
        )}
        {children && <div className="relative mt-0">{children}</div>}
      </div>
    </HomeCard>
  );
}
