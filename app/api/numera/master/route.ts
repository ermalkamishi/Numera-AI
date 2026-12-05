import { connection } from "next/server";
import { getMasterData } from "@/lib/dashboard";

// Active customers and sellable items for the invoice editor's pickers (no secrets).
export async function GET() {
  await connection();
  const data = await getMasterData();
  if (!data) return Response.json({ customers: [], items: [] });
  return Response.json(data);
}
