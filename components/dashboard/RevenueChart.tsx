"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtMoney } from "@/lib/format";

export function RevenueChart({ data }: { data: { label: string; current: number; previous: number }[] }) {
  const short = (v: number) => (Math.abs(v) >= 1_000_000 ? `${Math.round(v / 100_000) / 10}M` : Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke="#eef0f3" strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={6} />
        <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} width={48} />
        <Tooltip formatter={(v) => fmtMoney(Number(v))} cursor={{ fill: "#f4f4ff" }} />
        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="previous" name="Previous year" fill="#c6cbff" radius={[3, 3, 0, 0]} maxBarSize={18} />
        <Bar dataKey="current" name="Last 12 months" fill="#5148e5" radius={[3, 3, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
