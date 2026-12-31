import { NextRequest, NextResponse } from "next/server";
import {
  getStores,
  getSalesByDate,
  getSalesByStore,
  getSalesByProduct,
  getSalesBySku,
} from "@/lib/upseller";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const from = searchParams.get("from") || todayStr();
    const to = searchParams.get("to") || todayStr();
    const storeId = searchParams.get("store_id") || undefined;
    const taxRate = parseFloat(searchParams.get("tax") || "10.7");

    // Fetch data in parallel
    const [storesData, salesByDate, salesByStore, salesByProduct, salesBySku] = await Promise.allSettled([
      getStores(),
      getSalesByDate({ start_date: from, end_date: to, store_id: storeId }),
      getSalesByStore({ start_date: from, end_date: to }),
      getSalesByProduct({ start_date: from, end_date: to, store_id: storeId }),
      getSalesBySku({ start_date: from, end_date: to }),
    ]);

    const stores = storesData.status === "fulfilled" ? storesData.value?.store_list || [] : [];
    const dailySales = salesByDate.status === "fulfilled" ? salesByDate.value : null;
    const storeSales = salesByStore.status === "fulfilled" ? salesByStore.value : null;
    const productSales = salesByProduct.status === "fulfilled" ? salesByProduct.value : null;
    const skuSales = salesBySku.status === "fulfilled" ? salesBySku.value : null;

    return NextResponse.json({
      periodo: { de: from, ate: to },
      taxaImposto: taxRate,
      lojas: stores.map((s: Record<string, unknown>) => ({
        id: s.store_id,
        nome: s.store_name,
        plataforma: s.platform,
        status: s.status === 1 ? "ativa" : "inativa",
      })),
      vendasDiarias: dailySales,
      vendasPorLoja: storeSales,
      vendasPorProduto: productSales,
      vendasPorSku: skuSales,
      erros: {
        salesByDate: salesByDate.status === "rejected" ? String(salesByDate.reason) : null,
        salesByStore: salesByStore.status === "rejected" ? String(salesByStore.reason) : null,
        salesByProduct: salesByProduct.status === "rejected" ? String(salesByProduct.reason) : null,
        salesBySku: salesBySku.status === "rejected" ? String(salesBySku.reason) : null,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
