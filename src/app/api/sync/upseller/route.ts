import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStores, getOrders } from "@/lib/upseller";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PLATFORM_MAP: Record<string, string> = {
  mercado: "MERCADO_LIVRE",
  shopee: "SHOPEE",
  tiktok: "TIKTOK_SHOP",
  amazon: "AMAZON",
  shein: "SHOPEE",
  magalu: "MERCADO_LIVRE",
};

function mapPlatform(upPlatform: string): string {
  const lower = upPlatform.toLowerCase();
  for (const [key, val] of Object.entries(PLATFORM_MAP)) {
    if (lower.includes(key)) return val;
  }
  return "MERCADO_LIVRE";
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const daysBack = body.days || 15;

    // 1. Get all stores
    const storesData = await getStores();
    const storeList = storesData?.store_list || [];

    if (storeList.length === 0) {
      return NextResponse.json({ error: "Nenhuma loja encontrada no UpSeller" }, { status: 404 });
    }

    // 2. Create/update accounts per store
    const storeMap: Record<string, string> = {};
    for (const store of storeList) {
      const platform = mapPlatform(store.platform || "");
      const validPlatforms = ["MERCADO_LIVRE", "SHOPEE", "TIKTOK_SHOP", "AMAZON"];
      if (!validPlatforms.includes(platform)) continue;

      const account = await prisma.account.upsert({
        where: {
          platform_platformId: {
            platform: platform as "MERCADO_LIVRE" | "SHOPEE" | "TIKTOK_SHOP" | "AMAZON",
            platformId: String(store.store_id),
          },
        },
        update: {
          nickname: store.store_name || store.store_id,
          isActive: store.status === 1,
        },
        create: {
          platform: platform as "MERCADO_LIVRE" | "SHOPEE" | "TIKTOK_SHOP" | "AMAZON",
          platformId: String(store.store_id),
          accessToken: "upseller",
          nickname: store.store_name || store.store_id,
          isActive: true,
        },
      });
      storeMap[store.store_id] = account.id;
    }

    await delay(1000);

    // 3. Fetch orders - use only getOrderList (no individual detail calls)
    const now = Math.floor(Date.now() / 1000);
    const from = now - daysBack * 24 * 60 * 60;

    let totalSynced = 0;
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= 5) {
      const ordersData = await getOrders({
        page_number: page,
        page_size: 20,
        ordered_after: from,
        ordered_before: now,
      });

      const orderList = ordersData?.order_list || [];
      if (orderList.length === 0) break;
      hasMore = ordersData?.has_more || false;

      for (const order of orderList) {
        const accountId = storeMap[order.store_id];
        if (!accountId) continue;

        const statusMap: Record<number, string> = {
          1: "pending", 2: "pending", 3: "processing", 4: "processing",
          5: "processing", 6: "processing", 7: "cancelled", 8: "cancelled",
          9: "cancelled", 10: "shipped", 11: "paid",
        };
        const status = statusMap[order.order_status] || "paid";

        const orderDate = order.order_create_time
          ? new Date(order.order_create_time * 1000)
          : order.ordered_time
            ? new Date(order.ordered_time * 1000)
            : new Date();

        const platformOrderId = String(order.platform_order_id || order.order_id);

        await prisma.order.upsert({
          where: {
            accountId_platformOrderId: { accountId, platformOrderId },
          },
          update: { status },
          create: {
            accountId,
            platformOrderId,
            status,
            totalAmount: 0,
            currency: "BRL",
            orderDate,
          },
        });

        totalSynced++;
      }

      // Rate limit: wait between pages
      if (hasMore) await delay(2000);
      page++;
    }

    return NextResponse.json({
      success: true,
      stores: Object.keys(storeMap).length,
      storeNames: storeList
        .filter((s: Record<string, unknown>) => storeMap[String(s.store_id)])
        .map((s: Record<string, unknown>) => `${s.store_name} (${s.platform})`),
      ordersSynced: totalSynced,
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
