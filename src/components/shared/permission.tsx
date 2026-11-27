import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAppState, type Permission } from "@/lib/app-state";
import { cn } from "@/lib/utils";

/** Renders children when permitted, otherwise a disabled lock affordance. */
export function Gated({
  permission,
  children,
  label = "Requires Operator/Admin",
  hide = false,
}: {
  permission: Permission;
  children: ReactNode;
  label?: string;
  hide?: boolean;
}) {
  const { can } = useAppState();
  if (can(permission)) return <>{children}</>;
  if (hide) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs font-medium text-muted-foreground opacity-70">
          <Lock className="size-3.5" /> Locked
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** A permanently unavailable action (hard-delete of canonical/raw data). */
export function PermanentlyUnavailable({
  label = "Delete",
  reason = "Hard delete of canonical and raw data is permanently unavailable on this platform",
  className,
}: {
  label?: string;
  reason?: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1.5 text-xs font-medium text-muted-foreground opacity-60",
            className,
          )}
          aria-disabled
        >
          <Lock className="size-3.5" /> {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-[240px]">{reason}</TooltipContent>
    </Tooltip>
  );
}

export function DisabledAction({
  label,
  reason,
  icon,
}: {
  label: string;
  reason: string;
  icon?: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground opacity-60">
          {icon}
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-[220px]">{reason}</TooltipContent>
    </Tooltip>
  );
}
