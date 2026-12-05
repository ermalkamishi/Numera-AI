"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  ChevronRight,
  Database,
  Factory,
  FileText,
  FolderOpen,
  Home,
  Landmark,
  PanelLeft,
  Plus,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Truck,
  Wallet,
} from "lucide-react";

const modules = [
  { label: "Home", icon: Home, color: "text-sky-600", href: "/" },
  { label: "Purchasing", icon: ShoppingCart, color: "text-indigo-600" },
  { label: "Sales", icon: Store, color: "text-rose-600" },
  { label: "Inventory", icon: Boxes, color: "text-violet-600" },
  { label: "Production", icon: Factory, color: "text-purple-600" },
  { label: "Assets", icon: Wallet, color: "text-amber-600" },
  { label: "Pricing", icon: Tag, color: "text-pink-600" },
  { label: "Finance", icon: Landmark, color: "text-emerald-600" },
  { label: "Documents", icon: FolderOpen, color: "text-orange-600" },
  { label: "Reports", icon: BarChart3, color: "text-slate-700" },
  { label: "Master Data", icon: Database, color: "text-teal-600" },
];

const automations = [
  { label: "AI Invoice Draft", icon: FileText, href: "/invoices/ai" },
  { label: "Stock & Suppliers", icon: Truck, href: "/stock/recommendations" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col bg-[#ececf1] px-3 py-5 md:flex">
      <div className="mb-6 flex items-center justify-between px-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Image src="/numera-mark.png" alt="" width={32} height={32} className="size-8 rounded-lg bg-white" priority />
          numera
        </Link>
        <PanelLeft className="size-5 text-gray-500" aria-hidden />
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto text-sm">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-600">AI Automations</p>
        {automations.map(({ label, icon: Icon, href }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                active ? "bg-white font-medium text-brand-700 shadow-sm" : "hover:bg-white/60"
              }`}
            >
              <Icon className="size-[18px] text-brand-600" aria-hidden />
              <span className="flex-1">{label}</span>
              <Sparkles className="size-3.5 text-brand-500" aria-hidden />
            </Link>
          );
        })}

        <p className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">Modules</p>
        {modules.map(({ label, icon: Icon, color, href }) => {
          const active = href === "/" && pathname === "/";
          const cls = `flex items-center gap-3 rounded-lg px-3 py-2.5 ${active ? "bg-white font-medium shadow-sm" : "hover:bg-white/60"}`;
          const inner = (
            <>
              <Icon className={`size-[18px] ${color}`} aria-hidden />
              <span className="flex-1">{label}</span>
              {!href && <ChevronRight className="size-4 text-gray-400" aria-hidden />}
            </>
          );
          return href ? (
            <Link key={label} href={href} className={cls}>
              {inner}
            </Link>
          ) : (
            <div key={label} className={`${cls} cursor-default text-gray-700`} title="Not part of this demo">
              {inner}
            </div>
          );
        })}
      </nav>

      <button className="mt-4 grid size-10 place-items-center rounded-lg bg-brand-100 text-brand-600" aria-label="Quick add">
        <Plus className="size-5" />
      </button>
    </aside>
  );
}
