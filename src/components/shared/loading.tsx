import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Simulates an API round-trip so skeletons are visible on route change. */
export function useSimulatedLoad(ms = 450) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), ms);
    return () => window.clearTimeout(t);
  }, [ms]);
  return loading;
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-muted", className)} />;
}

export function SkeletonCards({ count = 5 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-surface p-4">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="size-9" />
            <SkeletonBlock className="h-4 w-16" />
          </div>
          <SkeletonBlock className="mt-4 h-6 w-24" />
          <SkeletonBlock className="mt-2 h-3 w-28" />
          <SkeletonBlock className="mt-4 h-8 w-full" />
        </div>
      ))}
    </>
  );
}

export function ChartSkeleton({ className }: { className?: string }) {
  return <SkeletonBlock className={cn("h-[260px] w-full", className)} />;
}
