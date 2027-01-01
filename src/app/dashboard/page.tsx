"use client";

import { useState, useEffect, useCallback } from "react";
import { formatCurrency } from "@/lib/utils";
import DateFilter from "@/components/DateFilter";
import ImportPlanilha from "@/components/ImportPlanilha";

interface StoreData {
  shopId: number; shopName: string; platform: string;
  validOrders: number; validSales: number; canceledOrders: number; customers: number;
}

interface OrderData {
  id: string; totalAmount: number; platformFee: number; sellerShippingCost: number;
  shippingCost: number; discount: number; productCost: number; calculatedTax: number;
  taxRate: number; margin: number; marginPercent: number;
  account: { platform: string };
}

const platformIcons: Record<string, string> = { MERCADO_LIVRE: "🟡", SHOPEE: "🧡", TIKTOK_SHOP: "🎵", AMAZON: "📦" };
const platformNames: Record<string, string> = { MERCADO_LIVRE: "Mercado Livre", SHOPEE: "Shopee", TIKTOK_SHOP: "TikTok Shop", AMAZON: "Amazon" };
const platformColors: Record<string, string> = {
  MERCADO_LIVRE: "border-yellow-400 bg-yellow-50",
  SHOPEE: "border-orange-400 bg-orange-50",
  TIKTOK_SHOP: "border-gray-400 bg-gray-50",
  AMAZON: "border-amber-400 bg-amber-50",
};

export default function DashboardPage() {
  const [mcpStores, setMcpStores] = useState<StoreData[]>([]);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [loadingMcp, setLoadingMcp] = useState(true);
  const [loadingDb, setLoadingDb] = useState(true);
  const [mcpError, setMcpError] = useState("");
  const [dateRange, setDateRange] = useState({ from: "", to: "" });
  const [taxRate, setTaxRate] = useState(0);

  const pad = (n: number) => String(n).padStart(2, "0");
  const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const fetchMcp = useCallback(async (from: string, to: string) => {
    setLoadingMcp(true);
    setMcpError("");
    try {
      const res = await fetch(`/api/margem?mode=store&from=${from}&to=${to}`);
      const data = await res.json();
      if (data.vendasPorLoja?.data?.list) setMcpStores(data.vendasPorLoja.data.list);
      else if (data.error) setMcpError(data.error);
    } catch (e) { setMcpError(String(e)); }
    finally { setLoadingMcp(false); }
  }, []);

  const fetchDb = useCallback(async (from: string, to: string) => {
    setLoadingDb(true);
    try {
      const res = await fetch(`/api/orders?from=${from}&to=${to}`);
      const data = await res.json();
      setOrders(data.orders || []);
      setTaxRate(data.taxRate || 0);
    } catch { }
    finally { setLoadingDb(false); }
  }, []);

  useEffect(() => {
    const now = new Date();
    const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const f = toDateStr(from), t = toDateStr(now);
    setDateRange({ from: f, to: t });
    fetchMcp(f, t);
    fetchDb(f, t);
  }, [fetchMcp, fetchDb]);

  function handleFilter(from: string, to: string) {
    setDateRange({ from, to });
    fetchMcp(from, to);
    fetchDb(from, to);
  }

  // MCP totals (real-time sales)
  const mcpTotal = mcpStores.reduce((s, st) => s + st.validSales, 0);
  const mcpOrders = mcpStores.reduce((s, st) => s + st.validOrders, 0);

  // DB totals (financial data from imported spreadsheets)
  const dbTotals = orders.reduce((a, o) => ({
    revenue: a.revenue + o.totalAmount,
    cost: a.cost + o.productCost,
    tax: a.tax + o.calculatedTax,
    fee: a.fee + o.platformFee,
    frete: a.frete + o.sellerShippingCost,
    discount: a.discount + o.discount,
    margin: a.margin + o.margin,
  }), { revenue: 0, cost: 0, tax: 0, fee: 0, frete: 0, discount: 0, margin: 0 });
  const dbMarginPct = dbTotals.revenue > 0 ? (dbTotals.margin / dbTotals.revenue) * 100 : 0;

  // DB by platform
  const dbByPlatform: Record<string, typeof dbTotals & { orders: number }> = {};
  for (const o of orders) {
    const p = o.account?.platform || "MERCADO_LIVRE";
    if (!dbByPlatform[p]) dbByPlatform[p] = { revenue: 0, cost: 0, tax: 0, fee: 0, frete: 0, discount: 0, margin: 0, orders: 0 };
    dbByPlatform[p].revenue += o.totalAmount;
    dbByPlatform[p].cost += o.productCost;
    dbByPlatform[p].tax += o.calculatedTax;
    dbByPlatform[p].fee += o.platformFee;
    dbByPlatform[p].frete += o.sellerShippingCost;
    dbByPlatform[p].margin += o.margin;
    dbByPlatform[p].orders += 1;
  }

  const hasDbData = orders.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">FindAsk - Dashboard Financeiro</h1>
          <p className="text-sm text-gray-500">
            {dateRange.from && dateRange.to
              ? `${new Date(dateRange.from + "T12:00:00").toLocaleDateString("pt-BR")} - ${new Date(dateRange.to + "T12:00:00").toLocaleDateString("pt-BR")}`
              : "Ultimos 7 dias"}
          </p>
        </div>
      </div>

      <DateFilter onFilter={handleFilter} />

      {/* === SECTION 1: Real-time sales from UpSeller MCP === */}
      <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-blue-900">Vendas em Tempo Real (UpSeller)</h2>
          {loadingMcp && <span className="text-xs text-blue-500">Carregando...</span>}
        </div>
        {mcpError ? (
          <p className="text-red-600 text-sm">{mcpError}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Faturamento</p>
                <p className="text-xl font-bold">{formatCurrency(mcpTotal)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Pedidos Validos</p>
                <p className="text-xl font-bold">{mcpOrders}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Ticket Medio</p>
                <p className="text-xl font-bold">{formatCurrency(mcpOrders > 0 ? mcpTotal / mcpOrders : 0)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Lojas Ativas</p>
                <p className="text-xl font-bold">{mcpStores.length}</p>
              </div>
            </div>
            {mcpStores.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-gray-500 text-xs">
                    <th className="pb-1">Loja</th><th className="pb-1 text-right">Vendas</th><th className="pb-1 text-right">Pedidos</th>
                  </tr></thead>
                  <tbody>
                    {mcpStores.sort((a, b) => b.validSales - a.validSales).map(st => (
                      <tr key={st.shopId} className="border-t border-blue-100">
                        <td className="py-1.5 font-medium">{st.shopName}</td>
                        <td className="py-1.5 text-right">{formatCurrency(st.validSales)}</td>
                        <td className="py-1.5 text-right">{st.validOrders}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* === SECTION 2: Financial data from imported spreadsheets === */}
      <div className="bg-green-50 border-2 border-green-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-lg font-bold text-green-900">Margem de Lucro Real (Planilha Importada)</h2>
            <p className="text-xs text-green-700">Dados do Mercado Turbo com tarifa, frete e custo reais</p>
          </div>
          {loadingDb && <span className="text-xs text-green-500">Carregando...</span>}
        </div>

        {!hasDbData ? (
          <div className="text-center py-6">
            <p className="text-green-800 font-medium mb-2">Nenhum dado financeiro importado para este periodo</p>
            <p className="text-green-600 text-sm mb-4">Importe a planilha do Mercado Turbo abaixo para ver a margem real</p>
          </div>
        ) : (
          <>
            {/* Main financial metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="bg-white rounded-lg p-4 border-2 border-green-300">
                <p className="text-xs text-gray-500">Faturamento</p>
                <p className="text-xl font-bold">{formatCurrency(dbTotals.revenue)}</p>
                <p className="text-xs text-gray-400">{orders.length} vendas</p>
              </div>
              <div className="bg-white rounded-lg p-4 border">
                <p className="text-xs text-gray-500">(-) Custos Totais</p>
                <p className="text-xl font-bold text-red-600">{formatCurrency(dbTotals.cost + dbTotals.tax + dbTotals.fee + dbTotals.frete)}</p>
              </div>
              <div className={`bg-white rounded-lg p-4 border-2 ${dbTotals.margin >= 0 ? "border-green-400" : "border-red-400"}`}>
                <p className="text-xs text-gray-500">= Margem Liquida</p>
                <p className={`text-xl font-bold ${dbTotals.margin >= 0 ? "text-green-600" : "text-red-600"}`}>{formatCurrency(dbTotals.margin)}</p>
                <p className="text-xs text-gray-400">{dbMarginPct.toFixed(1)}%</p>
              </div>
              <div className="bg-white rounded-lg p-4 border">
                <p className="text-xs text-gray-500">Ticket Medio</p>
                <p className="text-xl font-bold">{formatCurrency(orders.length > 0 ? dbTotals.revenue / orders.length : 0)}</p>
              </div>
            </div>

            {/* Cost breakdown */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Custo Produto</p>
                <p className="text-lg font-bold text-red-600">{formatCurrency(dbTotals.cost)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Imposto ({taxRate}%)</p>
                <p className="text-lg font-bold text-red-600">{formatCurrency(dbTotals.tax)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Tarifa Plataforma</p>
                <p className="text-lg font-bold text-red-600">{formatCurrency(dbTotals.fee)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Frete Vendedor</p>
                <p className="text-lg font-bold text-red-600">{formatCurrency(dbTotals.frete)}</p>
              </div>
              <div className="bg-white rounded-lg p-3 border">
                <p className="text-xs text-gray-500">Descontos</p>
                <p className="text-lg font-bold text-red-600">{formatCurrency(dbTotals.discount)}</p>
              </div>
            </div>

            {/* By platform */}
            <h3 className="font-semibold text-green-900 mb-2">Por Plataforma</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {Object.entries(dbByPlatform).sort((a, b) => b[1].revenue - a[1].revenue).map(([plat, data]) => {
                const mPct = data.revenue > 0 ? (data.margin / data.revenue) * 100 : 0;
                return (
                  <div key={plat} className={`rounded-lg border-2 p-3 ${platformColors[plat] || "border-gray-200 bg-white"}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold">{platformIcons[plat]} {platformNames[plat] || plat}</span>
                      <span className="font-bold">{formatCurrency(data.revenue)}</span>
                    </div>
                    <div className="text-xs space-y-0.5 text-gray-600">
                      <div className="flex justify-between"><span>{data.orders} vendas</span><span>Custo: {formatCurrency(data.cost)}</span></div>
                      <div className="flex justify-between"><span>Tarifa: {formatCurrency(data.fee)}</span><span>Frete: {formatCurrency(data.frete)}</span></div>
                      <div className={`flex justify-between font-bold ${data.margin >= 0 ? "text-green-700" : "text-red-700"}`}>
                        <span>Margem:</span><span>{formatCurrency(data.margin)} ({mPct.toFixed(1)}%)</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* === SECTION 3: Import spreadsheet === */}
      <div className="bg-amber-50 border-2 border-amber-200 rounded-xl p-5">
        <h2 className="text-lg font-bold text-amber-900 mb-1">Importar Planilha Financeira</h2>
        <p className="text-sm text-amber-700 mb-3">Exporte do Mercado Turbo (ML ou Shopee) e importe aqui para dados financeiros completos</p>
        <ImportPlanilha platform="MERCADO_LIVRE" onImportComplete={() => fetchDb(dateRange.from, dateRange.to)} />
      </div>
    </div>
  );
}
