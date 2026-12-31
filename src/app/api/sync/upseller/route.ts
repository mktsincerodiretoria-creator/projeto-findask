import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStores, getOrders, getOrderDetail } from "@/lib/upseller";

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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const daysBack = body.days || 7;

    // 1. Get stores (1 API call)
    const storesData = await getStores();
    const storeList = storesData?.store_list || [];

    if (storeList.length === 0) {
      return NextResponse.json({ error: "Nenhuma loja encontrada no UpSeller" }, { status: 404 });
    }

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
        update: { nickname: store.store_name || store.store_id, isActive: store.status === 1 },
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

    await wait(2000);

    // 2. Get order list - small batch (1 API call)
    const now = Math.floor(Date.now() / 1000);
    const from = now - daysBack * 24 * 60 * 60;

    const ordersData = await getOrders({
      page_number: 1,
      page_size: 10,
      ordered_after: from,
      ordered_before: now,
    });

    const orderList = ordersData?.order_list || [];
    let totalSynced = 0;
    let detailErrors = 0;

    // 3. Get details for each order (10 calls max, 2s delay each)
    for (const order of orderList) {
      const accountId = storeMap[order.store_id];
      if (!accountId) continue;

      await wait(2000);

      let detail;
      try {
        detail = await getOrderDetail(order.order_id);
      } catch {
        detailErrors++;
        // Save basic order without financial data
        const platformOrderId = String(order.platform_order_id || order.order_id);
        await prisma.order.upsert({
          where: { accountId_platformOrderId: { accountId, platformOrderId } },
          update: {},
          create: {
            accountId, platformOrderId,
            status: "paid", totalAmount: 0, currency: "BRL",
            orderDate: order.order_create_time ? new Date(order.order_create_time * 1000) : new Date(),
          },
        });
        totalSynced++;
        continue;
      }

      const orderInfo = detail?.order_info || order;
      const productList = detail?.product_list || [];
      const paymentInfo = detail?.payment_info || {};

      // Calculate revenue from products
      let totalAmount = 0;
      for (const p of productList) {
        totalAmount += (Number(p.unit_price) || 0) * (Number(p.quantity) || 1);
      }
      if (totalAmount === 0) totalAmount = Number(orderInfo.product_price_total) || 0;

      const buyerShipping = Number(paymentInfo.buyer_shipping_cost) || 0;
      const sellerShipping = Number(paymentInfo.seller_shipping_cost) || 0;
      const discount = Number(paymentInfo.discount) || 0;

      const statusMap: Record<number, string> = {
        1: "pending", 2: "pending", 3: "processing", 4: "processing",
        5: "processing", 6: "processing", 7: "cancelled", 8: "cancelled",
        9: "cancelled", 10: "shipped", 11: "paid",
      };
      const status = statusMap[orderInfo.order_status] || "paid";
      const platformOrderId = String(orderInfo.platform_order_id || order.platform_order_id || order.order_id);

      const orderDate = orderInfo.order_create_time
        ? new Date(orderInfo.order_create_time * 1000)
        : new Date();

      const savedOrder = await prisma.order.upsert({
        where: { accountId_platformOrderId: { accountId, platformOrderId } },
        update: {
          status, totalAmount,
          sellerShippingCost: sellerShipping,
          shippingCost: buyerShipping,
          discount,
        },
        create: {
          accountId, platformOrderId, status, totalAmount,
          currency: "BRL",
          sellerShippingCost: sellerShipping,
          shippingCost: buyerShipping,
          discount, orderDate,
        },
      });

      // Save items
      if (productList.length > 0) {
        await prisma.orderItem.deleteMany({ where: { orderId: savedOrder.id } });
        await prisma.orderItem.createMany({
          data: productList.map((p: Record<string, unknown>, idx: number) => ({
            id: `${savedOrder.id}-up-${idx}`,
            orderId: savedOrder.id,
            platformItemId: String(p.sku || `item-${idx}`),
            title: String(p.title || ""),
            quantity: Number(p.quantity) || 1,
            unitPrice: Number(p.unit_price) || 0,
            totalPrice: (Number(p.unit_price) || 0) * (Number(p.quantity) || 1),
            sku: String(p.sku || ""),
          })),
          skipDuplicates: true,
        });
      }

      totalSynced++;
    }

    return NextResponse.json({
      success: true,
      stores: Object.keys(storeMap).length,
      storeNames: storeList
        .filter((s: Record<string, unknown>) => storeMap[String(s.store_id)])
        .map((s: Record<string, unknown>) => `${s.store_name} (${s.platform})`),
      ordersSynced: totalSynced,
      detailErrors,
      message: `Sincronizado ${totalSynced} pedidos dos ultimos ${daysBack} dias. Clique novamente para mais.`,
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
