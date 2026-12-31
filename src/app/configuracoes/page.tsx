"use client";

import { useState, useEffect } from "react";

export default function ConfiguracoesPage() {
  const [taxRate, setTaxRate] = useState("");
  const [upsellerToken, setUpsellerToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [message, setMessage] = useState("");
  const [tokenMessage, setTokenMessage] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data.tax_rate) setTaxRate(data.tax_rate);
        if (data.upseller_token) setUpsellerToken(data.upseller_token);
      });
  }, []);

  async function saveTaxRate() {
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tax_rate: taxRate }),
      });
      if (res.ok) {
        setMessage("Imposto salvo com sucesso!");
      } else {
        setMessage("Erro ao salvar");
      }
    } catch {
      setMessage("Erro de conexao");
    } finally {
      setSaving(false);
      setTimeout(() => setMessage(""), 3000);
    }
  }

  async function saveUpsellerToken() {
    setSavingToken(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ upseller_token: upsellerToken }),
      });
      if (res.ok) {
        setTokenMessage("Token UpSeller salvo com sucesso!");
      } else {
        setTokenMessage("Erro ao salvar token");
      }
    } catch {
      setTokenMessage("Erro de conexao");
    } finally {
      setSavingToken(false);
      setTimeout(() => setTokenMessage(""), 3000);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Configuracoes</h1>

      {/* Token UpSeller */}
      <div className="bg-white rounded-lg border p-6">
        <h2 className="text-lg font-semibold mb-1">Token UpSeller (API)</h2>
        <p className="text-sm text-gray-500 mb-4">
          Informe o token da API do UpSeller para sincronizar pedidos, produtos e custos de todas as suas lojas
          (Mercado Livre, Shopee, TikTok Shop, Amazon).
        </p>

        <div className="flex items-center gap-3">
          <input
            type="password"
            value={upsellerToken}
            onChange={(e) => setUpsellerToken(e.target.value)}
            placeholder="Cole aqui seu token UpSeller"
            className="px-4 py-2 w-80 border rounded-lg text-sm outline-none focus:border-blue-500"
          />

          <button
            onClick={saveUpsellerToken}
            disabled={savingToken}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-400"
          >
            {savingToken ? "Salvando..." : "Salvar Token"}
          </button>

          {tokenMessage && (
            <span className={`text-sm ${tokenMessage.includes("sucesso") ? "text-green-600" : "text-red-500"}`}>
              {tokenMessage}
            </span>
          )}
        </div>

        <div className="mt-4 bg-blue-50 rounded-lg p-3 text-sm text-blue-700">
          <strong>Onde encontrar:</strong> No painel do UpSeller, va em Configuracoes &gt; API &gt; Gerar Token.
          O token e do tipo <code className="bg-blue-100 px-1 rounded">X-Upseller-Api-Token</code>.
        </div>
      </div>

      {/* Imposto - Simples Nacional */}
      <div className="bg-white rounded-lg border p-6">
        <h2 className="text-lg font-semibold mb-1">Imposto (Simples Nacional)</h2>
        <p className="text-sm text-gray-500 mb-4">
          Informe o percentual de imposto que voce paga. Esse valor sera aplicado sobre o faturamento de cada venda.
        </p>

        <div className="flex items-center gap-3">
          <div className="flex items-center border rounded-lg overflow-hidden">
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
              placeholder="Ex: 6.00"
              className="px-4 py-2 w-32 text-lg outline-none"
            />
            <span className="bg-gray-100 px-3 py-2 text-gray-600 font-medium">%</span>
          </div>

          <button
            onClick={saveTaxRate}
            disabled={saving}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-400"
          >
            {saving ? "Salvando..." : "Salvar"}
          </button>

          {message && (
            <span className={`text-sm ${message.includes("sucesso") ? "text-green-600" : "text-red-500"}`}>
              {message}
            </span>
          )}
        </div>

        <div className="mt-4 bg-blue-50 rounded-lg p-3 text-sm text-blue-700">
          <strong>Exemplo:</strong> Se voce paga 6% de Simples Nacional, uma venda de R$ 100,00 tera R$ 6,00 descontado como imposto.
        </div>
      </div>
    </div>
  );
}
