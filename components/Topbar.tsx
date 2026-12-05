import { Bell, CircleHelp, Grid3x3, LayoutGrid, Maximize, Search, Sun, BarChart2 } from "lucide-react";

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between px-6 lg:px-8">
      <div className="flex items-center gap-4 text-gray-500">
        <LayoutGrid className="size-5" aria-hidden />
        <BarChart2 className="size-5" aria-hidden />
      </div>
      <div className="flex items-center gap-5 text-gray-500">
        <span className="text-sm font-medium text-gray-700">EN</span>
        <Maximize className="size-[18px]" aria-hidden />
        <Search className="size-[18px]" aria-hidden />
        <CircleHelp className="size-[18px]" aria-hidden />
        <span className="relative">
          <Bell className="size-[18px]" aria-hidden />
          <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-brand-600" />
        </span>
        <Sun className="size-[18px]" aria-hidden />
        <Grid3x3 className="size-[18px]" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold text-gray-800">Demo Client</span>
          <span className="grid size-9 place-items-center rounded-full bg-gray-300 text-sm font-semibold text-white">DC</span>
        </div>
      </div>
    </header>
  );
}
