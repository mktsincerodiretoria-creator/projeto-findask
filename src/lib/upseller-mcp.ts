import { prisma } from "@/lib/prisma";

const MCP_URL = "https://mcp.upseller.com/api";

async function getToken(): Promise<string> {
  if (process.env.UPSELLER_API_TOKEN) return process.env.UPSELLER_API_TOKEN;
  try {
    const setting = await prisma.setting.findUnique({ where: { key: "upseller_token" } });
    if (setting?.value) return setting.value;
  } catch {}
  throw new Error("Token UpSeller nao configurado. Va em Configuracoes.");
}

let sessionId: string | null = null;

async function mcpRequest(method: string, params: Record<string, unknown> = {}) {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "Authorization": `Bearer ${token}`,
    "X-Upseller-Language": "pt",
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;

  const body = {
    jsonrpc: "2.0",
    id: Date.now(),
    method,
    params,
  };

  const response = await fetch(MCP_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const newSession = response.headers.get("Mcp-Session-Id");
  if (newSession) sessionId = newSession;

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`MCP ${response.status}: ${text.substring(0, 300)}`);
  }

  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("text/event-stream")) {
    const text = await response.text();
    const lines = text.split("\n");
    let lastData = "";
    for (const line of lines) {
      if (line.startsWith("data: ")) lastData = line.slice(6);
    }
    if (lastData) {
      const parsed = JSON.parse(lastData);
      return parsed.result || parsed;
    }
    return null;
  }

  const data = await response.json();
  if (data.error) throw new Error(`MCP error: ${JSON.stringify(data.error)}`);
  return data.result || data;
}

async function initSession() {
  sessionId = null;
  await mcpRequest("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "FindAsk", version: "2.0" },
  });
}

async function callTool(toolName: string, args: Record<string, unknown> = {}) {
  if (!sessionId) await initSession();
  const result = await mcpRequest("tools/call", { name: toolName, arguments: args });
  if (result?.content) {
    for (const item of result.content) {
      if (item.type === "text" && item.text) {
        try { return JSON.parse(item.text); } catch { return item.text; }
      }
    }
  }
  return result;
}

// === Data Module Tools (MCP-only, have sales/margin data) ===

export async function mcpSalesByDate(startDate: string, endDate: string, storeId?: string) {
  const args: Record<string, unknown> = { start_date: startDate, end_date: endDate };
  if (storeId) args.store_id = storeId;
  return callTool("query_sales_by_date", args);
}

export async function mcpSalesByStore(startDate: string, endDate: string) {
  return callTool("query_sales_by_store", { start_date: startDate, end_date: endDate });
}

export async function mcpSalesByProduct(startDate: string, endDate: string, storeId?: string) {
  const args: Record<string, unknown> = { start_date: startDate, end_date: endDate };
  if (storeId) args.store_id = storeId;
  return callTool("query_sales_by_product", args);
}

export async function mcpSalesBySku(startDate: string, endDate: string, sku?: string) {
  const args: Record<string, unknown> = { start_date: startDate, end_date: endDate };
  if (sku) args.sku = sku;
  return callTool("query_sales_by_sku", args);
}

export async function mcpSlowMoving() {
  return callTool("query_slow_moving", {});
}

export async function mcpStores() {
  return callTool("query_store_list", {});
}

export async function mcpOrderDetail(orderId: string) {
  return callTool("get_order_detail", { order_id: orderId });
}

export async function mcpInventorySku(warehouseIds: string[], skuList?: string[]) {
  const args: Record<string, unknown> = { warehouse_id_list: warehouseIds };
  if (skuList) args.sku_list = skuList;
  return callTool("query_inventory_sku", args);
}

export async function mcpListTools() {
  if (!sessionId) await initSession();
  return mcpRequest("tools/list", {});
}
