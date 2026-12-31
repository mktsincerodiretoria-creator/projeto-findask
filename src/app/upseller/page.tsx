"use client";

import { useCallback, useEffect, useState } from "react";
import { formatCurrency } from "@/lib/utils";

interface Overview {
  warehouses: { id: string; name: string; isDefault: boolean }[];
  stores: { id: string; name: string; platform: string; expired: boolean; daysLeft: number | null }[];
}
interface Orders {
  read: number;
  total: number;
  complete: boolean;
  since: string | null;
  status: { code: number; label: string; count: number }[];
  unmapped: { store: string; count: number }[];
}
interface Stock {
  totalSkus: number;
  complete: boolean;
  low: { sku: string; title: string; warehouse: string; available: number; inTransit: number }[];
  costDiffs: { sku: string; title: string; upseller: number; findash: number }[];
  missingCost: { sku: string; title: string; upseller: number }[];
}
type Result<T> = { loading: boolean; error?: string; configured?: boolean; data?: T };

const LIMIT = 50;

function usePart<T>(part: string) {
  const [result, setResult] = useState<Result<T>>({ loading: true });
  const load = useCallback(async () => {
    setResult({ loading: true });
    try {
      const res = await fetch(`/api/upseller?part=${part}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setResult({ loading: false, configured: json.configured, data: json.configured ? json : undefined });
    } catch (e) {
      setResult({ loading: false, configured: true, error: e instanceof Error ? e.message : String(e) });
    }
  }, [part]);
  useEffect(() => { load(); }, [load]);
  return { ...result, load };
}

function Card({ title, state, children }: { title: string; state: Result<unknown>; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-lg border p-5">
      <h2 className="text-lg font-semibold text-gray-900 mb-3">{title}</h2>
      {state.loading ? <p className="text-sm text-gray-500">Lendo o UpSeller...</p>
        : state.error ? <p className="text-sm text-red-600">Erro: {state.error}</p>
        : children}
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (rows.length === 0) return <p className="text-sm text-green-700">Nada pendente.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-50">
          <tr>{head.map((h) => <th key={h} className="text-left px-3 py-2 font-medium text-gray-600">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(0, LIMIT).map((r, i) => (
            <tr key={i} className="border-t">{r.map((c, j) => <td key={j} className="px-3 py-2 text-gray-900">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length > LIMIT && <p className="text-xs text-gray-500 mt-2">Mostrando {LIMIT} de {rows.length}.</p>}
    </div>
  );
}

export default function UpsellerPage() {
  const overview = usePart<Overview>("overview");
  const orders = usePart<Orders>("orders");
  const stock = usePart<Stock>("stock");

  if (overview.configured === false) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">UpSeller</h1>
        <div className="bg-yellow-50 border border-yellow-300 rounded-lg p-5 text-sm text-yellow-900 space-y-1">
          <p className="font-semibold">Falta o token.</p>
          <p>1. No UpSeller, com a conta principal: Plataforma Aberta &gt; API / MCP &gt; Gerar.</p>
          <p>2. Na hospedagem do FinDash, crie a variavel UPSELLER_API_TOKEN com esse token e publique de novo.</p>
        </div>
      </div>
    );
  }

  const o = orders.data;
  const s = stock.data;
  const busy = overview.loading || orders.loading || stock.loading;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">UpSeller</h1>
        <button onClick={() => { overview.load(); orders.load(); stock.load(); }} disabled={busy}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:bg-gray-400">
          {busy ? "Lendo..." : "Atualizar"}
        </button>
      </div>

      <Card title="Pedidos por etapa" state={orders}>
        {o && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {o.status.map((x) => (
                <div key={x.code} className={`rounded-lg border p-3 ${[2, 8, 9].includes(x.code) ? "bg-red-50 border-red-200" : ""}`}>
                  <p className="text-xs text-gray-700 font-medium">{x.label}</p>
                  <p className="text-xl font-bold text-gray-900">{x.count}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-3">
              {o.read} de {o.total} pedidos lidos{o.since && `, desde ${new Date(o.since).toLocaleDateString("pt-BR")}`}.
              {!o.complete && " Leitura parcial: os pedidos mais antigos nao entraram na conta."}
            </p>
            {o.unmapped.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-red-700 mb-2">Nao mapeados por loja</h3>
                <Table head={["Loja", "Pedidos"]} rows={o.unmapped.map((u) => [u.store, u.count])} />
              </div>
            )}
          </>
        )}
      </Card>

      <Card title="Lojas e autorizacao" state={overview}>
        {overview.data && (
          <Table head={["Loja", "Plataforma", "Autorizacao"]}
            rows={overview.data.stores.map((x) => [x.name, x.platform,
              x.expired ? "EXPIRADA: reconectar" : x.daysLeft === null ? "Valida" : `Valida, vence em ${x.daysLeft} dias`])} />
        )}
      </Card>

      <Card title="Custo diferente entre UpSeller e FinDash" state={stock}>
        {s && (
          <>
            <Table head={["SKU", "Produto", "UpSeller", "FinDash", "Diferenca"]}
              rows={s.costDiffs.map((d) => [d.sku, d.title, formatCurrency(d.upseller), formatCurrency(d.findash), formatCurrency(d.upseller - d.findash)])} />
            {!s.complete && <p className="text-xs text-gray-500 mt-2">Leitura parcial: {s.totalSkus} SKUs lidos.</p>}
          </>
        )}
      </Card>

      <Card title="SKUs sem custo no FinDash" state={stock}>
        {s && <Table head={["SKU", "Produto", "Custo no UpSeller"]}
          rows={s.missingCost.map((d) => [d.sku, d.title, d.upseller > 0 ? formatCurrency(d.upseller) : "sem custo"])} />}
      </Card>

      <Card title="Estoque zerado ou baixo" state={stock}>
        {s && (
          <>
            <p className="text-xs text-yellow-800 bg-yellow-50 border border-yellow-200 rounded p-2 mb-3">
              Saldo do UpSeller. Enquanto nao houver inventario, nao use para decidir compra.
            </p>
            <Table head={["SKU", "Produto", "Armazem", "Disponivel", "Em transito"]}
              rows={s.low.map((d) => [d.sku, d.title, d.warehouse, d.available, d.inTransit])} />
          </>
        )}
      </Card>
    </div>
  );
}
