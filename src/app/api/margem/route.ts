import { NextRequest, NextResponse } from "next/server";
import {
  mcpSalesByDate,
  mcpSalesByStore,
  mcpSalesByProduct,
  mcpSalesBySku,
  mcpStores,
  mcpListTools,
} from "@/lib/upseller-mcp";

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
    const mode = searchParams.get("mode") || "full";

    if (mode === "tools") {
      const tools = await mcpListTools();
      return NextResponse.json({ tools });
    }

    if (mode === "stores") {
      const stores = await mcpStores();
      return NextResponse.json({ stores });
    }

    if (mode === "date") {
      const data = await mcpSalesByDate(from, to);
      return NextResponse.json({ vendasDiarias: data });
    }

    if (mode === "store") {
      const data = await mcpSalesByStore(from, to);
      return NextResponse.json({ vendasPorLoja: data });
    }

    if (mode === "product") {
      const data = await mcpSalesByProduct(from, to);
      return NextResponse.json({ vendasPorProduto: data });
    }

    if (mode === "sku") {
      const sku = searchParams.get("sku") || undefined;
      const data = await mcpSalesBySku(from, to, sku);
      return NextResponse.json({ vendasPorSku: data });
    }

    // Full mode: fetch all in parallel
    const results: Record<string, unknown> = { periodo: { de: from, ate: to } };
    const errors: Record<string, string | null> = {};

    const [salesDate, salesStore, salesProduct, salesSku, stores] = await Promise.allSettled([
      mcpSalesByDate(from, to),
      mcpSalesByStore(from, to),
      mcpSalesByProduct(from, to),
      mcpSalesBySku(from, to),
      mcpStores(),
    ]);

    results.vendasDiarias = salesDate.status === "fulfilled" ? salesDate.value : null;
    errors.vendasDiarias = salesDate.status === "rejected" ? String(salesDate.reason) : null;

    results.vendasPorLoja = salesStore.status === "fulfilled" ? salesStore.value : null;
    errors.vendasPorLoja = salesStore.status === "rejected" ? String(salesStore.reason) : null;

    results.vendasPorProduto = salesProduct.status === "fulfilled" ? salesProduct.value : null;
    errors.vendasPorProduto = salesProduct.status === "rejected" ? String(salesProduct.reason) : null;

    results.vendasPorSku = salesSku.status === "fulfilled" ? salesSku.value : null;
    errors.vendasPorSku = salesSku.status === "rejected" ? String(salesSku.reason) : null;

    results.lojas = stores.status === "fulfilled" ? stores.value : null;
    errors.lojas = stores.status === "rejected" ? String(stores.reason) : null;

    results.erros = errors;
    return NextResponse.json(results);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
