import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function PageHeader({
  crumbs,
  title,
  subtitle,
  actions,
}: {
  crumbs: { label: string; href?: string }[];
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 pt-2">
      <div>
        <nav className="mb-1 text-sm text-muted-foreground">
          {crumbs.map((c, i) => (
            <span key={c.label}>
              {c.href ? (
                <Link href={c.href} className="underline underline-offset-2 hover:text-foreground">
                  {c.label}
                </Link>
              ) : (
                c.label
              )}
              {i < crumbs.length - 1 && <span className="mx-1.5">/</span>}
            </span>
          ))}
        </nav>
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function ModeBadge({ mode, note }: { mode?: "live" | "mock"; note?: string }) {
  if (!mode) return null;
  const badge = (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 border-transparent",
        mode === "live" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
      )}
    >
      <span className={cn("size-1.5 rounded-full", mode === "live" ? "bg-emerald-500" : "bg-amber-500")} />
      {mode === "live" ? "Live data" : "Demo data"}
    </Badge>
  );
  if (!note) return badge;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent className="max-w-xs">{note}</TooltipContent>
    </Tooltip>
  );
}
