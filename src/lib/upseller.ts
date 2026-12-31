const UPSELLER_API = "https://openapi.upseller.com";

function getToken(): string {
  const token = process.env.UPSELLER_API_TOKEN;
  if (!token) throw new Error("UPSELLER_API_TOKEN nao configurado");
  return token;
}

async function upsellerPost(endpoint: string, body: Record<string, unknown> = {}) {
  const response = await fetch(`${UPSELLER_API}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Upseller-Api-Token": getToken(),
      "X-Upseller-Language": "pt",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`UpSeller API ${response.status}: ${text.substring(0, 200)}`);
  }

  const data = await response.json();
  if (data.code !== 0) {
    throw new Error(`UpSeller error: ${data.message || JSON.stringify(data)}`);
  }
  return data.data;
}

async function upsellerGet(endpoint: string) {
  const response = await fetch(`${UPSELLER_API}${endpoint}`, {
    method: "GET",
    headers: {
      "X-Upseller-Api-Token": getToken(),
      "X-Upseller-Language": "pt",
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`UpSeller API ${response.status}: ${text.substring(0, 200)}`);
  }

  const data = await response.json();
  if (data.code !== 0) {
    throw new Error(`UpSeller error: ${data.message || JSON.stringify(data)}`);
  }
  return data.data;
}

export async function getStores() {
  return upsellerPost("/erp/orders/getStoreList/v1");
}

export async function getOrders(params: {
  page_number?: number;
  page_size?: number;
  platform?: string;
  store_id?: string;
  order_status?: number;
  ordered_after?: number;
  ordered_before?: number;
}) {
  return upsellerPost("/erp/orders/getOrderList/v1", params);
}

export async function getOrderDetail(orderId: string) {
  return upsellerPost("/erp/orders/getOrderDetail/v1", {
    order_id: orderId,
    include_infos: ["order_info", "product_list", "shipping_info", "payment_info"],
  });
}

export async function getWarehouses() {
  return upsellerPost("/erp/inventory/getWarehouseList/v1", { warehouseType: "ALL" });
}

export async function getInventory(warehouseIds: string[], skuList?: string[]) {
  const body: Record<string, unknown> = {
    warehouseIdList: warehouseIds,
    pageSize: 100,
  };
  if (skuList) body.skuList = skuList;
  return upsellerPost("/erp/inventory/pageWarehouseSku/v1", body);
}

export async function getProducts(pageSize = 50) {
  return upsellerGet(`/erp/products/get_product_details/v1?product_type=ALL&page_size=${pageSize}`);
}

export async function getSalesByDate(params: {
  start_date: string;
  end_date: string;
  store_id?: string;
}) {
  return upsellerPost("/erp/data/querySalesByDate/v1", params);
}

export async function getSalesByStore(params: {
  start_date: string;
  end_date: string;
}) {
  return upsellerPost("/erp/data/querySalesByStore/v1", params);
}

export async function getSalesByProduct(params: {
  start_date: string;
  end_date: string;
  store_id?: string;
}) {
  return upsellerPost("/erp/data/querySalesByProduct/v1", params);
}

export async function getSalesBySku(params: {
  start_date: string;
  end_date: string;
  sku?: string;
}) {
  return upsellerPost("/erp/data/querySalesBySku/v1", params);
}

export async function getSlowMoving() {
  return upsellerPost("/erp/data/querySlowMoving/v1", {});
}
