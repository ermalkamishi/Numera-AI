"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  ChevronRight,
  Landmark,
  Package,
  PanelLeft,
  Settings,
  ShoppingCart,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

type CountKey = "quotations" | "invoices" | "creditNotes" | "purchaseOrders" | "goodsReceipts" | "suppliers" | "customers" | "items";

interface SubItem {
  label: string;
  href?: string; // only our demo pages are real links
  count?: CountKey;
}
interface Section {
  label: string;
  icon: LucideIcon;
  items: SubItem[];
}

// Structure follows numera.mk/en/docs. Sub-pages without href are shown but not navigable in this demo.
const SECTIONS: Section[] = [
  {
    label: "Getting Started",
    icon: BookOpen,
    items: [{ label: "Overview", href: "/" }, { label: "Introduction" }, { label: "Quick Start" }, { label: "Navigation Overview" }],
  },
  {
    label: "Sales",
    icon: ShoppingCart,
    items: [
      { label: "Sales Process" },
      { label: "Customers", count: "customers" },
      { label: "Quotations", href: "/sales/quotations", count: "quotations" },
      { label: "Outbound Orders" },
      { label: "Outbound Deliveries" },
      { label: "Invoicing", href: "/sales/invoicing", count: "invoices" },
      { label: "Credit Notes", count: "creditNotes" },
      { label: "Point of Sale" },
    ],
  },
  {
    label: "Purchasing",
    icon: Package,
    items: [
      { label: "Purchase Process" },
      { label: "Inbound Orders", count: "purchaseOrders" },
      { label: "Inbound Deliveries", count: "goodsReceipts" },
      { label: "Inbound Invoices" },
      { label: "Supplier Management", count: "suppliers" },
    ],
  },
  {
    label: "Inventory",
    icon: Warehouse,
    items: [
      { label: "Overview" },
      { label: "Items", count: "items" },
      { label: "Stock Movements", href: "/inventory/stock-movements" },
      { label: "Transfer Orders" },
      { label: "Inventory Counts" },
      { label: "Batch Management" },
      { label: "Inventory Costing" },
    ],
  },
  { label: "Accounting", icon: Calculator, items: [{ label: "Overview" }, { label: "Chart of Accounts" }, { label: "Year-End Closing" }] },
  { label: "Payroll", icon: Users, items: [{ label: "Overview" }, { label: "Employee Records" }] },
  { label: "Assets", icon: Building2, items: [{ label: "Asset Register" }, { label: "Depreciation" }] },
  { label: "Banking", icon: Landmark, items: [{ label: "Payments" }, { label: "Bank Accounts" }, { label: "Bank Statements" }] },
  { label: "Reporting", icon: BarChart3, items: [{ label: "Sales Analysis" }, { label: "Financial Reports" }, { label: "Inventory Reports" }] },
  { label: "Administration", icon: Settings, items: [{ label: "Company Settings" }, { label: "Users & Roles" }, { label: "Integrations" }] },
];

const isActive = (href: string | undefined, path: string) => Boolean(href) && (href === "/" ? path === "/" : path.startsWith(href!));

export function Sidebar() {
  const pathname = usePathname();
  const activeSection = SECTIONS.find((s) => s.items.some((i) => isActive(i.href, pathname)))?.label;
  const [open, setOpen] = useState<Set<string>>(() => new Set(activeSection ? [activeSection] : []));
  const [nav, setNav] = useState<{ company: string | null; counts: Partial<Record<CountKey, number>> }>({ company: null, counts: {} });

  // Open the section of the current page after client-side navigation.
  const [lastActive, setLastActive] = useState(activeSection);
  if (activeSection !== lastActive) {
    setLastActive(activeSection);
    if (activeSection && !open.has(activeSection)) setOpen(new Set(open).add(activeSection));
  }

  useEffect(() => {
    fetch("/api/numera/nav")
      .then((r) => r.json())
      .then(setNav)
      .catch(() => {});
  }, []);

  const toggle = (label: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return (
    <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col border-r border-line bg-[#fafafa] md:flex">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <Image src="/numera-mark.png" alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg" priority />
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-tight tracking-tight text-gray-900">numera</span>
            {nav.company && <span className="block truncate text-xs text-gray-500">{nav.company}</span>}
          </span>
        </Link>
        <PanelLeft className="size-5 shrink-0 text-gray-400" aria-hidden />
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4 text-[15px]">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          const expanded = open.has(section.label);
          const current = section.label === activeSection;
          return (
            <div key={section.label}>
              <button
                type="button"
                onClick={() => toggle(section.label)}
                aria-expanded={expanded}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  current ? "bg-[#efeefb] text-brand-600" : "text-gray-900 hover:bg-gray-100"
                }`}
              >
                <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="flex-1 font-medium">{section.label}</span>
                <ChevronRight
                  className={`size-4 shrink-0 transition-transform duration-200 ${expanded ? "rotate-90" : ""} ${current ? "text-brand-600" : "text-gray-700"}`}
                  aria-hidden
                />
              </button>

              <div className={`grid transition-[grid-template-rows] duration-200 ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <ul className="ml-[22px] overflow-hidden border-l border-line pl-3 text-sm">
                  {section.items.map((item) => {
                    const active = isActive(item.href, pathname);
                    const count = item.count ? nav.counts[item.count] : undefined;
                    const content = (
                      <>
                        <span className="flex-1 truncate">{item.label}</span>
                        {count !== undefined && (
                          <span className="num rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">{count}</span>
                        )}
                      </>
                    );
                    const base = "flex items-center gap-2 rounded-lg px-3 py-2 my-0.5";
                    return (
                      <li key={item.label}>
                        {item.href ? (
                          <Link
                            href={item.href}
                            tabIndex={expanded ? 0 : -1}
                            className={`${base} ${active ? "bg-white font-medium text-brand-700 shadow-sm" : "text-gray-700 hover:bg-gray-100"}`}
                          >
                            {content}
                          </Link>
                        ) : (
                          <span className={`${base} cursor-default text-gray-500`} title="Not part of this demo">
                            {content}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
