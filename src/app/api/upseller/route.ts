import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ORDER_STATUS,
  getRecentOrders,
  getStock,
  getStores,
  getWarehouses,
  isUpsellerConfigured,
} from "@/lib/upseller";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const READ_BUDGET_MS = 35000;
const norm = (sku: string) => sku.trim().toUpperCase();

async function overview() {
  const [warehouses, stores] = await Promise.all([getWarehouses(), getStores()]);
  const now = Date.now() / 1000;
  return {
    warehouses: warehouses.map((w) => ({ id: w.warehouseId, name: w.warehouseName, isDefault: w.isDefault })),
    stores: stores
      .filter((s) => s.platform !== "physical")
      .map((s) => ({
        id: s.store_id,
        name: s.store_name,
        platform: s.platform,
        expired: s.status === 2,
        daysLeft: s.expired_time ? Math.floor((s.expired_time - now) / 86400) : null,
      }))
      .sort((a, b) => Number(b.expired) - Number(a.expired) || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999)),
  };
}

async function orders() {
  const [result, stores] = await Promise.all([getRecentOrders(Date.now() + READ_BUDGET_MS), getStores()]);
  const names = new Map(stores.map((s) => [s.store_id, s.store_name]));
  const active = result.orders.filter((o) => !o.voided);
  const byStatus: Record<number, number> = {};
  const unmapped: Record<string, number> = {};
  for (const o of active) {
    byStatus[o.order_status] = (byStatus[o.order_status] || 0) + 1;
    if (o.order_status === 2) {
      const store = names.get(o.store_id) || o.platform;
      unmapped[store] = (unmapped[store] || 0) + 1;
    }
  }
  const oldest = result.orders.reduce((m, o) => Math.min(m, o.order_create_time || m), Infinity);
  return {
    read: result.orders.length,
    total: result.total,
    complete: result.complete,
    since: Number.isFinite(oldest) ? new Date(oldest * 1000).toISOString() : null,
    status: Object.entries(byStatus)
      .map(([code, count]) => ({ code: Number(code), label: ORDER_STATUS[Number(code)] || `Status ${code}`, count }))
      .sort((a, b) => a.code - b.code),
    unmapped: Object.entries(unmapped)
      .map(([store, count]) => ({ store, count }))
      .sort((a, b) => b.count - a.count),
  };
}

async function stock() {
  const warehouses = await getWarehouses();
  if (warehouses.length === 0) return { totalSkus: 0, complete: true, low: [], costDiffs: [], missingCost: [] };

  const [{ items, complete }, costs] = await Promise.all([
    getStock(warehouses.map((w) => String(w.warehouseId)).slice(0, 100), Date.now() + READ_BUDGET_MS),
    prisma.productCost.findMany({ select: { sku: true, cost: true } }),
  ]);
  const costMap = new Map(costs.map((c) => [norm(c.sku), c.cost]));

  const seen = new Set<string>();
  const costDiffs: Array<{ sku: string; title: string; upseller: number; findash: number }> = [];
  const missingCost: Array<{ sku: string; title: string; upseller: number }> = [];
  for (const i of items) {
    const key = norm(i.sku);
    const upCost = Number(i.unitCost) || 0;
    if (seen.has(key)) continue;
    seen.add(key);
    const cost = costMap.get(key);
    const title = i.skuTitle || "";
    if (!cost) missingCost.push({ sku: i.sku, title, upseller: upCost });
    else if (upCost > 0 && Math.abs(upCost - cost) >= 0.01) {
      costDiffs.push({ sku: i.sku, title, upseller: upCost, findash: cost });
    }
  }

  return {
    totalSkus: seen.size,
    complete,
    low: items
      .filter((i) => i.isMinStock || (i.up_info !== null && i.up_info.available <= 0))
      .map((i) => ({
        sku: i.sku,
        title: i.skuTitle || "",
        warehouse: i.warehouseName,
        available: i.up_info?.available ?? 0,
        inTransit: i.up_info?.inTransit ?? 0,
      }))
      .sort((a, b) => a.available - b.available),
    costDiffs: costDiffs.sort((a, b) => Math.abs(b.upseller - b.findash) - Math.abs(a.upseller - a.findash)),
    missingCost,
  };
}

const parts = { overview, orders, stock };

// GET /api/upseller?part=overview|orders|stock  (somente leitura; nao grava nada)
export async function GET(request: NextRequest) {
  if (!isUpsellerConfigured()) return NextResponse.json({ configured: false });
  const part = request.nextUrl.searchParams.get("part") || "overview";
  if (!Object.prototype.hasOwnProperty.call(parts, part)) {
    return NextResponse.json({ error: "part invalido" }, { status: 400 });
  }
  try {
    return NextResponse.json({ configured: true, ...(await parts[part as keyof typeof parts]()) });
  } catch (error) {
    console.error("UpSeller API error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
  }
}
