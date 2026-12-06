import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const STYLE: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-700",
  OVERDUE: "bg-red-50 text-red-700",
  CONFIRMED: "bg-sky-50 text-sky-700",
  UNPAID: "bg-amber-50 text-amber-700",
  PARTIALLY_PAID: "bg-amber-50 text-amber-700",
  DRAFT: "bg-gray-100 text-gray-600",
  ACCEPTED: "bg-emerald-50 text-emerald-700",
  CONVERTED: "bg-violet-50 text-violet-700",
  REJECTED: "bg-red-50 text-red-700",
  EXPIRED: "bg-gray-100 text-gray-600",
};

export function StatusBadge({ status }: { status: string }) {
  if (!status) return null;
  const label = status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
  return (
    <Badge variant="outline" className={cn("rounded-md border-transparent", STYLE[status] ?? "bg-gray-100 text-gray-600")}>
      {label}
    </Badge>
  );
}
