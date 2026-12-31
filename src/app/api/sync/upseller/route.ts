import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getStores,
  getOrders,
  getOrderDetail,
  getProducts,
} from "@/lib/upseller";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PLATFORM_MAP: Record<string, string> = {
  mercado: "MERCADO_LIVRE",
  shopee: "SHOPEE",
  tiktok: "TIKTOK_SHOP",
  amazon: "AMAZON",
  shein: "SHEIN",
  magalu: "MAGALU",
};

function mapPlatform(upPlatform: string): string {
  const lower = upPlatform.toLowerCase();
  for (const [key, val] of Object.entries(PLATFORM_MAP)) {
    if (lower.includes(key)) return val;
  }
  return "MERCADO_LIVRE";
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const daysBack = body.days || 30;

    // 1. Get all stores from UpSeller
    const storesData = await getStores();
    const storeList = storesData?.store_list || [];

    if (storeList.length === 0) {
      return NextResponse.json({ error: "Nenhuma loja encontrada no UpSeller" }, { status: 404 });
    }

    // 2. Ensure accounts exist in DB for each store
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

    // 3. Fetch orders from all platforms
    const now = Math.floor(Date.now() / 1000);
    const from = now - daysBack * 24 * 60 * 60;

    let totalSynced = 0;
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= 20) {
      const ordersData = await getOrders({
        page_number: page,
        page_size: 50,
        ordered_after: from,
        ordered_before: now,
      });

      const orderList = ordersData?.order_list || [];
      if (orderList.length === 0) break;
      hasMore = ordersData?.has_more || false;

      for (const order of orderList) {
        const accountId = storeMap[order.store_id];
        if (!accountId) continue;

        // Get order details for financial data
        let detail;
        try {
          detail = await getOrderDetail(order.order_id);
        } catch {
          continue;
        }

        const orderInfo = detail?.order_info || order;
        const productList = detail?.product_list || [];
        const paymentInfo = detail?.payment_info || {};
        const shippingInfo = detail?.shipping_info || {};

        // Calculate totals from product list
        let totalAmount = 0;
        for (const p of productList) {
          totalAmount += (Number(p.unit_price) || 0) * (Number(p.quantity) || 1);
        }
        if (totalAmount === 0) totalAmount = Number(orderInfo.product_price_total) || 0;

        const buyerShipping = Number(paymentInfo.buyer_shipping_cost) || 0;
        const sellerShipping = Number(paymentInfo.seller_shipping_cost) || 0;
        const discount = Number(paymentInfo.discount) || 0;

        // Map order status
        const statusMap: Record<number, string> = {
          1: "pending", 2: "pending", 3: "processing", 4: "processing",
          5: "processing", 6: "processing", 7: "cancelled", 8: "cancelled",
          9: "cancelled", 10: "shipped", 11: "paid",
        };
        const status = statusMap[orderInfo.order_status] || "paid";

        const orderDate = orderInfo.order_create_time
          ? new Date(orderInfo.order_create_time * 1000)
          : orderInfo.ordered_time
            ? new Date(orderInfo.ordered_time * 1000)
            : new Date();

        const savedOrder = await prisma.order.upsert({
          where: {
            accountId_platformOrderId: {
              accountId,
              platformOrderId: String(order.order_id),
            },
          },
          update: {
            status,
            totalAmount,
            sellerShippingCost: sellerShipping,
            shippingCost: buyerShipping,
            discount,
          },
          create: {
            accountId,
            platformOrderId: String(order.order_id),
            status,
            totalAmount,
            currency: "BRL",
            sellerShippingCost: sellerShipping,
            shippingCost: buyerShipping,
            discount,
            orderDate,
          },
        });

        // Save order items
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

      page++;
    }

    // 4. Sync product costs from UpSeller
    let costsSynced = 0;
    try {
      const productsData = await getProducts(100);
      const products = productsData?.data || [];
      for (const product of products) {
        const sku = product.sku;
        const costPrice = Number(product.sales_info?.cost_price) || 0;
        const title = product.basic_info?.title || "";

        if (sku && costPrice > 0) {
          await prisma.productCost.upsert({
            where: { sku },
            update: { cost: costPrice, title },
            create: { sku, cost: costPrice, title },
          });
          costsSynced++;
        }
      }
    } catch (e) {
      console.warn("UpSeller products sync error:", e);
    }

    return NextResponse.json({
      success: true,
      stores: storeList.length,
      storeNames: storeList.map((s: Record<string, unknown>) => `${s.store_name} (${s.platform})`),
      ordersSynced: totalSynced,
      costsSynced,
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
