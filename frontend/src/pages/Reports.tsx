import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listCategories, listUsers, searchProducts } from "../api/catalog";
import { getSalesReport, type SalesGroupBy } from "../api/reports";
import { formatMoney, formatQuantity } from "../lib/format";
import { IconChart, IconSearch } from "../components/icons";
import type { Product } from "../types";

const GROUP_OPTIONS: { key: SalesGroupBy; label: string }[] = [
  { key: "dia", label: "Por dia" },
  { key: "usuario", label: "Por usuario" },
  { key: "producto", label: "Por producto" },
  { key: "categoria", label: "Por categoria" },
];

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ReportsPage() {
  const [groupBy, setGroupBy] = useState<SalesGroupBy>("dia");
  const today = useMemo(() => new Date(), []);
  const firstOfMonth = useMemo(() => new Date(today.getFullYear(), today.getMonth(), 1), [today]);
  const [dateFrom, setDateFrom] = useState(() => toISODate(firstOfMonth));
  const [dateTo, setDateTo] = useState(() => toISODate(today));
  const [userId, setUserId] = useState("");
  const [category, setCategory] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [productSearch, setProductSearch] = useState("");

  const { data: users } = useQuery({ queryKey: ["users"], queryFn: listUsers });
  const { data: categories } = useQuery({ queryKey: ["categories"], queryFn: listCategories });
  const { data: productResults } = useQuery({
    queryKey: ["report-product-search", productSearch],
    queryFn: () => searchProducts(productSearch),
    enabled: !product && productSearch.length >= 2,
  });

  const filters = {
    group_by: groupBy,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    user_id: userId || undefined,
    category: category || undefined,
    product_id: product?.id,
  };

  const { data: rows, isLoading, isFetching } = useQuery({
    queryKey: ["sales-report", filters],
    queryFn: () => getSalesReport(filters),
  });

  const totals = useMemo(() => {
    const list = rows ?? [];
    return {
      documents: list.reduce((acc, r) => acc + r.transactions_count, 0),
      quantity: list.reduce((acc, r) => acc + Number(r.quantity), 0),
      total: list.reduce((acc, r) => acc + Number(r.total), 0),
    };
  }, [rows]);

  const maxTotal = useMemo(
    () => Math.max(0, ...(rows ?? []).map((r) => Number(r.total))),
    [rows],
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6 flex items-center gap-2">
        <IconChart className="h-6 w-6 text-primary" />
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Reportes de ventas</h1>
          <p className="text-sm text-muted">Ventas por periodo, usuario, producto y categoria</p>
        </div>
        {isFetching && !isLoading && <span className="ml-auto text-xs text-muted">Actualizando...</span>}
      </header>

      {/* Agrupacion */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Agrupar</span>
        <div className="flex overflow-hidden rounded-md border border-hairline">
          {GROUP_OPTIONS.map((g) => (
            <button
              key={g.key}
              onClick={() => setGroupBy(g.key)}
              className={`border-r border-hairline px-4 py-2 text-sm font-semibold transition-colors last:border-r-0 ${
                groupBy === g.key ? "bg-accent text-primary" : "bg-surface text-body hover:bg-hairline/50"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filtros */}
      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-hairline bg-surface p-4">
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm outline-none focus:border-primary"
          />
          <span className="text-xs text-muted">a</span>
          <input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm outline-none focus:border-primary"
          />
        </div>

        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Todos los usuarios</option>
          {users?.map((u) => (
            <option key={u.id} value={u.id}>{u.full_name}</option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Todas las categorias</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>

        <div className="relative min-w-56 flex-1">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={product ? product.name : productSearch}
            onChange={(e) => {
              setProduct(null);
              setProductSearch(e.target.value);
            }}
            placeholder="Filtrar por producto..."
            className="w-full rounded-md border border-hairline bg-canvas py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
          {product && (
            <button
              onClick={() => {
                setProduct(null);
                setProductSearch("");
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted hover:text-danger"
            >
              Quitar
            </button>
          )}
          {!product && productSearch.length >= 2 && productResults && productResults.length > 0 && (
            <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-hairline bg-surface shadow-lg">
              {productResults.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  onClick={() => setProduct(p)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas"
                >
                  <span className="font-mono text-xs text-muted">{p.code}</span>
                  <span className="text-ink">{p.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resumen */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SummaryCard label="Documentos" value={String(totals.documents)} />
        <SummaryCard label="Unidades vendidas" value={formatQuantity(totals.quantity)} />
        <SummaryCard label="Total vendido" value={formatMoney(totals.total)} accent />
      </div>

      {/* Resultado */}
      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando reporte...</p>
        ) : !rows || rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Sin ventas para los filtros seleccionados.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">{GROUP_OPTIONS.find((g) => g.key === groupBy)?.label.replace("Por ", "") ?? "Grupo"}</th>
                <th className="pb-2 text-right">Documentos</th>
                <th className="pb-2 text-right">Unidades</th>
                <th className="pb-2 text-right">Total</th>
                <th className="pb-2 w-1/3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct = maxTotal > 0 ? (Number(r.total) / maxTotal) * 100 : 0;
                return (
                  <tr key={r.key} className="border-b border-hairline/50 last:border-0">
                    <td className="py-2.5 pr-2 font-medium text-ink">{r.label}</td>
                    <td className="py-2.5 text-right font-mono text-body">{r.transactions_count}</td>
                    <td className="py-2.5 text-right font-mono text-body">{formatQuantity(r.quantity)}</td>
                    <td className="py-2.5 text-right font-mono font-semibold text-ink">{formatMoney(r.total)}</td>
                    <td className="py-2.5 pl-4">
                      <div className="h-2 overflow-hidden rounded-full bg-hairline/60">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function SummaryCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${accent ? "border-accent bg-accent-soft" : "border-hairline bg-surface"}`}>
      <p className={`text-[10px] font-semibold uppercase tracking-wide ${accent ? "text-primary" : "text-muted"}`}>
        {label}
      </p>
      <p className={`font-display text-xl font-bold ${accent ? "text-primary" : "text-ink"}`}>{value}</p>
    </div>
  );
}
