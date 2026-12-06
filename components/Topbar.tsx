import { Suspense } from "react";
import { connection } from "next/server";
import { Bell, CircleHelp, Grid3x3, LayoutGrid, Maximize, Search, Sun, BarChart2, type LucideIcon } from "lucide-react";
import { getCompanyName } from "@/lib/dashboard";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function IconButton({ icon: Icon, label, dot }: { icon: LucideIcon; label: string; dot?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="relative text-muted-foreground">
          <Icon className="size-[18px]" />
          {dot && <span className="absolute right-2 top-2 size-2 rounded-full bg-primary" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between px-6 lg:px-8">
      <div className="flex items-center gap-1">
        <IconButton icon={LayoutGrid} label="Apps" />
        <IconButton icon={BarChart2} label="Reports" />
      </div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="font-medium">
          EN
        </Button>
        <IconButton icon={Maximize} label="Full screen" />
        <IconButton icon={Search} label="Search" />
        <IconButton icon={CircleHelp} label="Help" />
        <IconButton icon={Bell} label="Notifications" dot />
        <IconButton icon={Sun} label="Theme" />
        <IconButton icon={Grid3x3} label="Modules" />
        <Separator orientation="vertical" className="mx-2 h-6!" />
        <Suspense fallback={<CompanyBadge name="Demo Client" />}>
          <LiveCompanyBadge />
        </Suspense>
      </div>
    </header>
  );
}

async function LiveCompanyBadge() {
  await connection();
  return <CompanyBadge name={(await getCompanyName()) ?? "Demo Client"} />;
}

function CompanyBadge({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-sm font-semibold text-foreground">{name}</span>
      <Avatar size="lg">
        <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">{initials || "N"}</AvatarFallback>
      </Avatar>
    </div>
  );
}
