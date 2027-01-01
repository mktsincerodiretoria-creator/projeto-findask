"use client";

import { useState, useEffect, useCallback } from "react";
import { formatCurrency } from "@/lib/utils";
import DateFilter from "@/components/DateFilter";
import SyncButton from "@/components/SyncButton";

interface StoreData {
  shopId: number;
  shopName: string;
  platform: string;
  currency: string;
  orderCount: number;
  amount: number;
  validOrders: number;
  validSales: number;
  canceledOrders: number;
  canceledSales: number;
  customers: number;
  salesPerCustomer: number;
}

const platformColors: Record<string, string> = {
  mercado: "border-yellow-400 bg-yellow-50",
  shopee: "border-orange-400 bg-orange-50",
  tiktok: "border-gray-600 bg-gray-50",
  amazon: "border-amber-500 bg-amber-50",
};

const platformIcons: Record<string, string> = {
  mercado: "🟡",
  shopee: "🧡",
  tiktok: "🎵",
  amazon: "📦",
};

const platformNames: Record<string, string> = {
  mercado: "Mercado Livre",
  shopee: "Shopee",
  tiktok: "TikTok Shop",
  amazon: "Amazon",
};

export default function DashboardPage() {
  const [stores, setStores] = useState<StoreData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateRange, setDateRange] = useState({ from: "", to: "" });

  const fetchData = useCallback(async (from?: string, to?: string) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ mode: "store" });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await fetch(`/api/margem?${params.toString()}`);
      const data = await res.json();
      if (data.vendasPorLoja?.data?.list) {
        setStores(data.vendasPorLoja.data.list);
      } else if (data.error) {
        setError(data.error);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const now = new Date();
    const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const f = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
    const t = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    setDateRange({ from: f, to: t });
    fetchData(f, t);
  }, [fetchData]);

  function handleFilter(from: string, to: string) {
    setDateRange({ from, to });
    fetchData(from, to);
  }

  // Tax rate (user configurable, default 10.7%)
  const taxRate = 10.7;

  // Platform fee estimates (standard marketplace rates)
  const feeRates: Record<string, number> = {
    mercado: 16, // ML ~16% (tarifa + frete vendedor)
    shopee: 20,  // Shopee ~20% (comissao + taxa + frete)
    tiktok: 15,  // TikTok ~15% (comissao + frete)
    amazon: 18,  // Amazon ~18% (referral + FBA)
  };

  // Aggregate totals
  const totalSales = stores.reduce((s, st) => s + st.validSales, 0);
  const totalOrders = stores.reduce((s, st) => s + st.validOrders, 0);
  const totalCancelled = stores.reduce((s, st) => s + st.canceledOrders, 0);
  const totalCustomers = stores.reduce((s, st) => s + st.customers, 0);
  const avgTicket = totalOrders > 0 ? totalSales / totalOrders : 0;

  // Group by platform with estimated costs
  const byPlatform: Record<string, { sales: number; orders: number; cancelled: number; customers: number; stores: string[]; tax: number; fees: number; margin: number }> = {};
  for (const store of stores) {
    const p = store.platform;
    if (!byPlatform[p]) byPlatform[p] = { sales: 0, orders: 0, cancelled: 0, customers: 0, stores: [], tax: 0, fees: 0, margin: 0 };
    const storeTax = store.validSales * (taxRate / 100);
    const storeFees = store.validSales * ((feeRates[p] || 16) / 100);
    const storeMargin = store.validSales - storeTax - storeFees;
    byPlatform[p].sales += store.validSales;
    byPlatform[p].orders += store.validOrders;
    byPlatform[p].cancelled += store.canceledOrders;
    byPlatform[p].customers += store.customers;
    byPlatform[p].tax += storeTax;
    byPlatform[p].fees += storeFees;
    byPlatform[p].margin += storeMargin;
    byPlatform[p].stores.push(store.shopName);
  }

  const totalTax = Object.values(byPlatform).reduce((s, p) => s + p.tax, 0);
  const totalFees = Object.values(byPlatform).reduce((s, p) => s + p.fees, 0);
  const totalMargin = totalSales - totalTax - totalFees;
  const marginPct = totalSales > 0 ? (totalMargin / totalSales) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard Geral</h1>
          <p className="text-sm text-gray-500">
            {dateRange.from && dateRange.to
              ? `${new Date(dateRange.from + "T12:00:00").toLocaleDateString("pt-BR")} - ${new Date(dateRange.to + "T12:00:00").toLocaleDateString("pt-BR")}`
              : "Ultimos 7 dias"}
          </p>
          <p className="text-xs text-blue-600 mt-0.5">Dados em tempo real via UpSeller MCP</p>
        </div>
        <SyncButton onSyncComplete={() => fetchData(dateRange.from, dateRange.to)} />
      </div>

      <DateFilter onFilter={handleFilter} />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span className="ml-3 text-gray-500">Carregando dados do UpSeller...</span>
        </div>
      ) : (
        <>
          {/* Main metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border-2 border-green-200 p-5">
              <p className="text-xs text-gray-500 font-medium uppercase">Faturamento</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{formatCurrency(totalSales)}</p>
              <p className="text-xs text-gray-400 mt-1">{totalOrders} pedidos | {stores.length} lojas</p>
            </div>
            <div className="bg-white rounded-xl border p-5">
              <p className="text-xs text-gray-500 font-medium uppercase">(-) Impostos ({taxRate}%)</p>
              <p className="text-2xl font-bold text-red-600 mt-1">{formatCurrency(totalTax)}</p>
            </div>
            <div className="bg-white rounded-xl border p-5">
              <p className="text-xs text-gray-500 font-medium uppercase">(-) Tarifas + Frete (est.)</p>
              <p className="text-2xl font-bold text-red-600 mt-1">{formatCurrency(totalFees)}</p>
              <p className="text-xs text-gray-400 mt-1">ML~16% Shopee~20% TT~15%</p>
            </div>
            <div className={`bg-white rounded-xl border-2 p-5 ${totalMargin >= 0 ? "border-green-300" : "border-red-300"}`}>
              <p className="text-xs text-gray-500 font-medium uppercase">= Margem Estimada</p>
              <p className={`text-2xl font-bold mt-1 ${totalMargin >= 0 ? "text-green-600" : "text-red-600"}`}>{formatCurrency(totalMargin)}</p>
              <p className="text-xs text-gray-400 mt-1">{marginPct.toFixed(1)}% (sem custo produto)</p>
            </div>
          </div>

          {/* Secondary metrics */}
          <div className="grid grid-cols-3 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border p-4">
              <p className="text-xs text-gray-500 font-medium uppercase">Ticket Medio</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{formatCurrency(avgTicket)}</p>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <p className="text-xs text-gray-500 font-medium uppercase">Clientes</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{totalCustomers}</p>
            </div>
            <div className="bg-white rounded-xl border p-4">
              <p className="text-xs text-gray-500 font-medium uppercase">Cancelamentos</p>
              <p className={`text-xl font-bold mt-1 ${totalCancelled > 0 ? "text-red-600" : "text-green-600"}`}>
                {totalCancelled} ({totalOrders > 0 ? ((totalCancelled / (totalOrders + totalCancelled)) * 100).toFixed(1) : "0"}%)
              </p>
            </div>
          </div>

          {/* By Platform */}
          <div>
            <h2 className="text-lg font-semibold text-gray-800 mb-3">Resumo por Plataforma</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {Object.entries(byPlatform).sort((a, b) => b[1].sales - a[1].sales).map(([platform, data]) => (
                <div key={platform} className={`rounded-xl border-2 p-4 ${platformColors[platform] || "border-gray-200 bg-gray-50"}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{platformIcons[platform] || "🔹"}</span>
                      <h3 className="font-semibold text-gray-800">{platformNames[platform] || platform}</h3>
                    </div>
                    <span className="text-lg font-bold text-gray-900">{formatCurrency(data.sales)}</span>
                  </div>
                  <div className="space-y-1 text-sm text-gray-600">
                    <div className="flex justify-between">
                      <span>Pedidos</span>
                      <span className="font-medium">{data.orders} {data.cancelled > 0 && <span className="text-red-400">({data.cancelled} canc.)</span>}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Imposto ({taxRate}%)</span>
                      <span className="text-red-500 font-medium">-{formatCurrency(data.tax)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tarifas+Frete ({feeRates[platform] || 16}%)</span>
                      <span className="text-red-500 font-medium">-{formatCurrency(data.fees)}</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>Margem est.</span>
                      <span className={data.margin >= 0 ? "text-green-600" : "text-red-600"}>
                        {formatCurrency(data.margin)} ({data.sales > 0 ? ((data.margin / data.sales) * 100).toFixed(0) : 0}%)
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-gray-200 text-xs text-gray-400">
                    {data.stores.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Individual stores table */}
          <div>
            <h2 className="text-lg font-semibold text-gray-800 mb-3">Detalhamento por Loja</h2>
            <div className="bg-white rounded-lg border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Loja</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Plataforma</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Faturamento</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Pedidos</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Cancelados</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Clientes</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-600">Ticket Medio</th>
                  </tr>
                </thead>
                <tbody>
                  {stores.sort((a, b) => b.validSales - a.validSales).map((store) => (
                    <tr key={store.shopId} className="border-t hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium">{store.shopName}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1">
                          {platformIcons[store.platform] || "🔹"}
                          {platformNames[store.platform] || store.platform}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">{formatCurrency(store.validSales)}</td>
                      <td className="px-4 py-3 text-right">{store.validOrders}</td>
                      <td className={`px-4 py-3 text-right ${store.canceledOrders > 0 ? "text-red-500" : ""}`}>{store.canceledOrders}</td>
                      <td className="px-4 py-3 text-right">{store.customers}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(store.salesPerCustomer)}</td>
                    </tr>
                  ))}
                  {stores.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">Nenhum dado. Configure o token UpSeller em Config.</td></tr>
                  )}
                </tbody>
                {stores.length > 0 && (
                  <tfoot className="bg-gray-50 font-semibold">
                    <tr className="border-t-2">
                      <td className="px-4 py-3" colSpan={2}>TOTAL</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(totalSales)}</td>
                      <td className="px-4 py-3 text-right">{totalOrders}</td>
                      <td className="px-4 py-3 text-right text-red-500">{totalCancelled}</td>
                      <td className="px-4 py-3 text-right">{totalCustomers}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(avgTicket)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
