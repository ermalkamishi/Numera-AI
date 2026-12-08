"use client";

// Shared building blocks of the Quotations and Invoicing workspaces (shadcn/ui based).
import { useState } from "react";
import { CircleAlert, Loader2, UploadCloud, X } from "lucide-react";
import type { InvoiceSummary } from "@/lib/invoices";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/invoicing/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";

/** Full-page overlay while a file is dragged over the page. */
export function DropOverlay({ title, text }: { title: string; text: string }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-primary/10 backdrop-blur-[2px]">
      <Card className="border-2 border-dashed border-primary px-10 text-center shadow-xl ring-0">
        <CardContent>
          <UploadCloud className="mx-auto size-9 text-primary" />
          <p className="mt-2 font-semibold text-foreground">{title}</p>
          <p className="text-sm text-muted-foreground">{text}</p>
        </CardContent>
      </Card>
    </div>
  );
}

export function ErrorAlert({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
      <CircleAlert />
      <AlertDescription className="flex items-start justify-between gap-3">
        <span>{message}</span>
        <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label="Dismiss">
          <X />
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** Shown while the automation reads the input. */
export function ProcessingCard({ label, text }: { label: string; text: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-accent">
          <Loader2 className="size-7 animate-spin text-primary" />
        </span>
        <div>
          <p className="font-medium text-foreground">{label}</p>
          <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="mt-2 w-full max-w-md space-y-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      </CardContent>
    </Card>
  );
}

/** Searchable list of invoices or quotations. */
export function DocumentList({
  docs,
  selected,
  onSelect,
  noun,
  showValidUntil,
}: {
  docs: InvoiceSummary[];
  selected: string | null;
  onSelect: (id: string) => void;
  noun: string; // "invoices" | "quotations"
  showValidUntil?: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = q ? docs.filter((d) => `${d.number} ${d.customer}`.toLowerCase().includes(q)) : docs;

  return (
    <Card className="gap-0 py-0">
      <div className="border-b p-3">
        <Input placeholder="Search number or customer" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ScrollArea className="h-[360px] sm:h-[480px] xl:h-[640px]">
        <ul>
          {list.map((d) => (
            <li key={d.id}>
              <button
                onClick={() => onSelect(d.id)}
                className={cn(
                  "flex w-full items-start justify-between gap-3 border-b px-4 py-3 text-left text-sm transition-colors",
                  selected === d.id ? "bg-accent" : "hover:bg-muted/60",
                )}
              >
                <span className="min-w-0">
                  <span className="num block font-medium text-foreground">{d.number}</span>
                  <span className="block truncate text-muted-foreground">{d.customer}</span>
                  <span className="num block text-xs text-muted-foreground">
                    <span className="whitespace-nowrap">{d.date}</span>
                    {showValidUntil && d.validUntil ? <span className="whitespace-nowrap"> · valid until {d.validUntil}</span> : null}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="num font-medium text-foreground">{fmtMoney(d.total, d.currency)}</span>
                  <StatusBadge status={d.status} />
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">{docs.length ? `No ${noun} match “${query}”.` : `No ${noun} yet.`}</li>
          )}
        </ul>
      </ScrollArea>
      <CardFooter className="border-t py-2 text-xs text-muted-foreground">
        {docs.length} {noun}
      </CardFooter>
    </Card>
  );
}

/** Placeholder while the selected document loads. */
export function DocumentSkeleton({ empty }: { empty?: string }) {
  if (empty) {
    return (
      <Card>
        <CardContent className="flex h-56 items-center justify-center text-sm text-muted-foreground">{empty}</CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="space-y-6 py-4">
        <div className="flex justify-between">
          <div className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-64" />
          </div>
          <Skeleton className="h-8 w-28" />
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </CardContent>
    </Card>
  );
}
