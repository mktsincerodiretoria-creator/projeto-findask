// Cliente da API aberta do UpSeller (somente leitura).
// Docs: https://www.upseller.com/pt/help-doc-article-3400
// O token fica SO na variavel de ambiente UPSELLER_API_TOKEN, nunca no codigo.

const BASE_URL = "https://openapi.upseller.com";
const TIMEOUT_MS = 15000;

interface Envelope<T> {
  code: number;
  message: string;
  requestId?: string;
  data: T;
}

export interface UpWarehouse {
  warehouseId: string;
  warehouseName: string;
  isDefault: boolean;
}

export interface UpStore {
  store_id: string;
  store_name: string;
  platform: string;
  status?: number; // 1 valida, 2 expirada
  expired_time?: number; // Unix em segundos
}

export interface UpSku {
  sku: string;
  skuTitle: string | null;
  warehouseName: string;
  unitCost: number | null;
  isMinStock: boolean;
  up_info: { onHand: number; allocated: number; available: number; inTransit: number } | null;
}

export interface UpOrder {
  order_id: string;
  store_id: string;
  platform: string;
  order_status: number;
  order_create_time: number;
  voided: boolean;
}

// Status da lista de pedidos de todas as plataformas (getOrderList)
export const ORDER_STATUS: Record<number, string> = {
  1: "Nao pago",
  2: "Nao mapeado",
  3: "Atribuir logistica",
  4: "Para emitir NF",
  5: "Para programar",
  6: "Para imprimir",
  7: "Para retirada",
  8: "Falha na coleta",
  9: "Coleta com problema",
  10: "Enviado",
  11: "Concluido",
  12: "Outros",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function isUpsellerConfigured(): boolean {
  return Boolean(process.env.UPSELLER_API_TOKEN);
}

async function call<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.UPSELLER_API_TOKEN;
  if (!token) throw new Error("UPSELLER_API_TOKEN nao configurado");

  // So consultas passam por aqui, entao repetir e seguro.
  let lastError = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** attempt);
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Upseller-Api-Token": token,
          "X-Upseller-Language": "pt",
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      lastError = `sem resposta (${e instanceof Error ? e.name : "erro"})`;
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = `HTTP ${res.status}`;
      continue;
    }
    const json = (await res.json().catch(() => null)) as Envelope<T> | null;
    if (!res.ok || !json || json.code !== 0) {
      throw new Error(
        `UpSeller ${path}: ${json?.message || `HTTP ${res.status}`} (requestId ${json?.requestId || "-"})`
      );
    }
    return json.data;
  }
  throw new Error(`UpSeller ${path}: ${lastError}`);
}

export function getWarehouses() {
  return call<UpWarehouse[]>("/erp/inventory/getWarehouseList/v1", { warehouseType: "ALL" });
}

export async function getStores() {
  const data = await call<{ store_list?: UpStore[] }>("/erp/orders/getStoreList/v1");
  return data?.store_list || [];
}

// O nome da lista nao aparece no trecho publicado da doc; aceita a primeira lista encontrada.
function firstArray<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  const found = Object.values((data || {}) as Record<string, unknown>).find(Array.isArray);
  if (!found) throw new Error("UpSeller: formato inesperado na lista de estoque");
  return found as T[];
}

/** Le o estoque inteiro. complete=false quando o tempo acabou antes do fim. */
export async function getStock(warehouseIds: string[], deadline: number) {
  const items: UpSku[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page: { nextPageNo?: string; hasMore?: boolean } = await call("/erp/inventory/pageWarehouseSku/v1", {
      warehouseIdList: warehouseIds,
      pageSize: 100,
      ...(cursor ? { pageNo: cursor } : {}),
    });
    items.push(...firstArray<UpSku>(page));
    if (!page.hasMore || !page.nextPageNo) return { items, complete: true };
    if (Date.now() > deadline) return { items, complete: false };
    cursor = page.nextPageNo;
    await sleep(650); // plano Profissional: 100 chamadas/min por interface
  }
}

/** Pedidos mais recentes primeiro. Sem filtro de data o UpSeller devolve o ultimo mes. */
export async function getRecentOrders(deadline: number) {
  const orders: UpOrder[] = [];
  for (let page = 1; ; page++) {
    const data = await call<{ order_list?: UpOrder[]; has_more?: boolean; total?: number }>(
      "/erp/orders/getOrderList/v1",
      { page_number: page, page_size: 100 }
    );
    const list = data?.order_list || [];
    orders.push(...list);
    const total = data?.total ?? orders.length;
    if (!data?.has_more || list.length === 0) return { orders, total, complete: true };
    if (Date.now() > deadline) return { orders, total, complete: false };
    await sleep(1100); // limite documentado: 1 consulta por segundo
  }
}
