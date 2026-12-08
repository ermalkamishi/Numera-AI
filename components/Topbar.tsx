import { Suspense } from "react";
import { connection } from "next/server";
import { Bell, CircleHelp, Grid3x3, LayoutGrid, Maximize, Search, Sun, BarChart2, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getCompanyName } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import { MobileNav } from "@/components/Sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function IconButton({ icon: Icon, label, dot, className }: { icon: LucideIcon; label: string; dot?: boolean; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className={cn("relative text-muted-foreground", className)}>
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
    <header className="flex h-16 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-1">
        <MobileNav />
        <Link href="/" className="mr-1 flex items-center gap-2 lg:hidden" aria-label="numera home">
          <Image src="/numera-mark.png" alt="" width={28} height={28} className="size-7 rounded-lg" />
          <span className="hidden text-[15px] font-semibold tracking-tight text-foreground min-[420px]:inline">numera</span>
        </Link>
        <IconButton icon={LayoutGrid} label="Apps" className="hidden md:inline-flex" />
        <IconButton icon={BarChart2} label="Reports" className="hidden md:inline-flex" />
      </div>
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <Button variant="ghost" size="sm" className="hidden font-medium sm:inline-flex">
          EN
        </Button>
        <IconButton icon={Maximize} label="Full screen" className="hidden md:inline-flex" />
        <IconButton icon={Search} label="Search" />
        <IconButton icon={CircleHelp} label="Help" className="hidden sm:inline-flex" />
        <IconButton icon={Bell} label="Notifications" dot />
        <IconButton icon={Sun} label="Theme" className="hidden md:inline-flex" />
        <IconButton icon={Grid3x3} label="Modules" className="hidden md:inline-flex" />
        <Separator orientation="vertical" className="mx-2 hidden h-6! sm:block" />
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
    <div className="flex items-center gap-2.5" title={name}>
      <span className="hidden max-w-[220px] truncate text-sm font-semibold text-foreground md:inline">{name}</span>
      <Avatar size="lg" className="ml-1 sm:ml-0">
        <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">{initials || "N"}</AvatarFallback>
      </Avatar>
    </div>
  );
}
