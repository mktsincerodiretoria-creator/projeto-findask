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
    const storeId = searchParams.get("store_id") || undefined;
    const mode = searchParams.get("mode") || "full";

    if (mode === "tools") {
      const tools = await mcpListTools();
      return NextResponse.json({ tools });
    }

    // Fetch data via MCP (has complete sales/margin data)
    const results: Record<string, unknown> = { periodo: { de: from, ate: to } };
    const errors: Record<string, string | null> = {};

    // Sales by date
    try {
      results.vendasDiarias = await mcpSalesByDate(from, to, storeId);
    } catch (e) { errors.vendasDiarias = String(e); }

    // Sales by store
    try {
      results.vendasPorLoja = await mcpSalesByStore(from, to);
    } catch (e) { errors.vendasPorLoja = String(e); }

    // Sales by product
    try {
      results.vendasPorProduto = await mcpSalesByProduct(from, to, storeId);
    } catch (e) { errors.vendasPorProduto = String(e); }

    // Sales by SKU
    try {
      results.vendasPorSku = await mcpSalesBySku(from, to);
    } catch (e) { errors.vendasPorSku = String(e); }

    // Stores list
    try {
      results.lojas = await mcpStores();
    } catch (e) { errors.lojas = String(e); }

    results.erros = errors;
    return NextResponse.json(results);
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
