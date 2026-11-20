import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import clsx from "clsx";
import { listCustomers } from "../api/catalog";
import { listSales, voidSale } from "../api/sales";
import { getErrorMessage } from "../api/client";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import { useAuthStore } from "../store/auth";
import {
  IconBan,
  IconCalendar,
  IconChevron,
  IconClose,
  IconHistory,
  IconPrinter,
  IconReceipt,
  IconSearch,
} from "../components/icons";
import type { PaymentMethod, SalesDocumentType, Transaction } from "../types";

const DOCUMENT_LABELS: Record<SalesDocumentType, string> = {
  venta: "Venta",
  proforma: "Proforma",
  remision: "Remision",
};

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};

const DOC_BADGE_STYLES: Record<SalesDocumentType, string> = {
  venta: "bg-accent-soft text-primary",
  proforma: "bg-primary/10 text-primary",
  remision: "bg-warning-soft text-warning",
};

type DatePreset = "hoy" | "ayer" | "7dias" | "mes" | "todo";

const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: "hoy", label: "Hoy" },
  { key: "ayer", label: "Ayer" },
  { key: "7dias", label: "Ultimos 7 dias" },
  { key: "mes", label: "Este mes" },
  { key: "todo", label: "Todo" },
];

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function presetRange(preset: DatePreset): { from?: string; to?: string } {
  const today = new Date();
  if (preset === "todo") return {};
  if (preset === "hoy") return { from: toISODate(today), to: toISODate(today) };
  if (preset === "ayer") {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    return { from: toISODate(y), to: toISODate(y) };
  }
  if (preset === "7dias") {
    const f = new Date(today);
    f.setDate(f.getDate() - 6);
    return { from: toISODate(f), to: toISODate(today) };
  }
  // mes
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: toISODate(first), to: toISODate(today) };
}

function formatDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" }),
  };
}

function docNumber(tx: Transaction): string {
  return tx.document_number ?? `#${tx.id.slice(0, 8).toUpperCase()}`;
}

const PAGE_SIZE = 100;

export function SalesHistory() {
  // Filtros de fichas/documento. El estado vive en la URL (?ficha=) para que el
  // submenu del POS pueda abrir el historial ya filtrado y compartir enlaces.
  const [searchParams, setSearchParams] = useSearchParams();
  const fichaParam = (searchParams.get("ficha") as SalesDocumentType | null) ?? "";
  const [documentType, setDocumentType] = useState<SalesDocumentType | "">(fichaParam);

  // URL -> estado (clicks del submenu, boton atras/adelante)
  useEffect(() => {
    setDocumentType(fichaParam);
  }, [fichaParam]);

  // estado -> URL (clicks en las tabs de esta pagina)
  const setDocType = (t: SalesDocumentType | "") => {
    setDocumentType(t);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (t) next.set("ficha", t);
        else next.delete("ficha");
        return next;
      },
      { replace: true },
    );
  };
  const [status, setStatus] = useState<"completada" | "anulada" | "">("");
  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [preset, setPreset] = useState<DatePreset>("hoy");
  const [dateFrom, setDateFrom] = useState<string>(() => presetRange("hoy").from ?? "");
  const [dateTo, setDateTo] = useState<string>(() => presetRange("hoy").to ?? "");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [viewing, setViewing] = useState<Transaction | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Al cambiar cualquier filtro, se reinicia la paginacion
  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [documentType, status, customerId, debouncedQ, dateFrom, dateTo]);

  const { data: customers } = useQuery({
    queryKey: ["customers", "all"],
    queryFn: () => listCustomers(),
  });

  const filteredCustomers = useMemo(() => {
    const list = customers ?? [];
    const term = customerSearch.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (c) => c.business_name.toLowerCase().includes(term) || c.tax_id.toLowerCase().includes(term),
    );
  }, [customers, customerSearch]);

  const filters = useMemo(
    () => ({
      customerId: customerId || undefined,
      documentType: (documentType || undefined) as SalesDocumentType | undefined,
      status: (status || undefined) as "completada" | "anulada" | undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      q: debouncedQ || undefined,
      limit,
    }),
    [customerId, documentType, status, dateFrom, dateTo, debouncedQ, limit],
  );

  const { data: sales, isLoading, isFetching, isError } = useQuery({
    queryKey: ["sales-history", filters],
    queryFn: () => listSales(filters),
  });

  const summary = useMemo(() => {
    const list = sales ?? [];
    const completadas = list.filter((s) => s.status === "completada");
    const total = completadas.reduce((acc, s) => acc + Number(s.total), 0);
    const promedio = completadas.length > 0 ? total / completadas.length : 0;
    return { count: list.length, total, promedio };
  }, [sales]);

  const hasActiveFilters =
    !!documentType || !!status || !!customerId || !!debouncedQ || preset !== "todo";

  function applyPreset(p: DatePreset) {
    setPreset(p);
    const range = presetRange(p);
    setDateFrom(range.from ?? "");
    setDateTo(range.to ?? "");
  }

  function clearFilters() {
    setDocType("");
    setStatus("");
    setCustomerId("");
    setCustomerSearch("");
    setQ("");
    setPreset("todo");
    setDateFrom("");
    setDateTo("");
  }

  const canLoadMore = !!sales && sales.length >= limit;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <IconHistory className="h-6 w-6 text-primary" />
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Historial de ventas</h1>
            <p className="text-sm text-muted">Fichas, facturas, proformas y remisiones del punto de venta</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SummaryChip label="Documentos" value={String(summary.count)} />
          <SummaryChip label="Total vendido" value={formatMoney(summary.total)} accent />
          <SummaryChip label="Ticket promedio" value={formatMoney(summary.promedio)} />
        </div>
      </header>

      {/* Barra de filtros */}
      <div className="mb-6 rounded-xl border border-hairline bg-surface p-4">
        {/* Fichas por tipo de documento */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Ficha</span>
          <div className="flex overflow-hidden rounded-md border border-hairline">
            <DocTypeTab label="Todas" active={documentType === ""} onClick={() => setDocType("")} />
            {(Object.keys(DOCUMENT_LABELS) as SalesDocumentType[]).map((t) => (
              <DocTypeTab
                key={t}
                label={DOCUMENT_LABELS[t]}
                active={documentType === t}
                onClick={() => setDocType(t)}
              />
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Estado</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className="rounded-md border border-hairline bg-canvas px-3 py-1.5 text-sm font-medium text-ink outline-none focus:border-primary"
            >
              <option value="">Todos</option>
              <option value="completada">Completada</option>
              <option value="anulada">Anulada</option>
            </select>
          </div>
        </div>

        {/* Buscador + cliente + fechas */}
        <div className="flex flex-wrap items-end gap-3">
          <label className="relative flex-1 min-w-52">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por numero de documento..."
              className="w-full rounded-md border border-hairline bg-canvas py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
            />
          </label>

          <div className="min-w-52">
            <input
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Filtrar clientes..."
              className="mb-1.5 w-full rounded-md border border-hairline bg-canvas px-3 py-1.5 text-xs outline-none focus:border-primary"
            />
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm font-medium text-ink outline-none focus:border-primary"
            >
              <option value="">Todos los clientes</option>
              {filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name} ({c.tax_id})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <IconCalendar className="h-4 w-4 text-muted" />
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPreset("todo");
              }}
              className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm text-ink outline-none focus:border-primary"
            />
            <span className="text-xs text-muted">a</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPreset("todo");
              }}
              className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm text-ink outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Presets de fecha + limpiar */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => applyPreset(p.key)}
              className={clsx(
                "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                preset === p.key
                  ? "bg-primary text-white"
                  : "bg-hairline/60 text-body hover:bg-hairline",
              )}
            >
              {p.label}
            </button>
          ))}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="ml-auto inline-flex items-center gap-1 rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger hover:bg-danger/20"
            >
              <IconClose className="h-3 w-3" /> Limpiar filtros
            </button>
          )}
          {isFetching && !isLoading && (
            <span className="ml-auto text-xs text-muted">Actualizando...</span>
          )}
        </div>
      </div>

      {/* Tabla de documentos */}
      <div className="overflow-hidden rounded-xl border border-hairline bg-surface">
        {isLoading ? (
          <SkeletonRows />
        ) : isError ? (
          <EmptyState title="No se pudo cargar el historial" subtitle="Verifica la conexion e intenta de nuevo" />
        ) : !sales || sales.length === 0 ? (
          <EmptyState title="Sin resultados" subtitle="No hay documentos que coincidan con los filtros aplicados" />
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline bg-canvas/60 text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Documento</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Bodega</th>
                <th className="px-4 py-3">Atendido por</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {sales.map((tx) => (
                <SaleRow key={tx.id} tx={tx} onOpen={() => setViewing(tx)} />
              ))}
            </tbody>
          </table>
        )}
        {canLoadMore && (
          <button
            onClick={() => setLimit((l) => l + PAGE_SIZE)}
            className="w-full border-t border-hairline bg-canvas/40 py-3 text-sm font-semibold text-primary transition-colors hover:bg-canvas"
          >
            Cargar mas documentos
          </button>
        )}
      </div>

      {viewing && (
        <SaleDetailModal
          tx={viewing}
          onClose={() => setViewing(null)}
          onVoided={(updated) => setViewing(updated)}
        />
      )}
    </div>
  );
}

// Reimpresion de documento (requisito 3.6): abre una ventana con formato de
// recibo limpio y dispara el dialogo de impresion del navegador.
function printDocument(tx: Transaction) {
  const rows = tx.items
    .map(
      (item) => `<tr>
        <td>${item.product?.name ?? item.product_id}</td>
        <td style="text-align:right">${formatQuantity(item.quantity)}</td>
        <td style="text-align:right">${formatMoney(item.unit_price)}</td>
        <td style="text-align:right">${formatMoney(item.subtotal)}</td>
      </tr>`,
    )
    .join("");

  const payments = tx.payments
    .map((p) => `<li>${PAYMENT_LABELS[p.method]}: ${formatMoney(p.amount)}${p.reference ? ` (ref ${p.reference})` : ""}</li>`)
    .join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${docNumber(tx)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1c1b19; max-width: 420px; margin: 24px auto; font-size: 13px; }
    h1 { font-size: 18px; margin-bottom: 2px; }
    .meta { color: #666; font-size: 12px; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th { text-align: left; border-bottom: 1px solid #999; padding: 4px 0; font-size: 11px; text-transform: uppercase; }
    td { padding: 4px 0; border-bottom: 1px dotted #ccc; }
    .totals td { border: none; padding: 2px 0; }
    .grand { font-size: 16px; font-weight: bold; border-top: 2px solid #1c1b19; padding-top: 6px; }
    .voided { border: 2px solid #c1361b; color: #c1361b; padding: 4px 8px; display: inline-block; font-weight: bold; margin: 8px 0; }
    ul { margin: 4px 0; padding-left: 16px; }
  </style></head><body>
  <h1>STOKIA Ferreteria</h1>
  <p class="meta">${tx.document_type ? DOCUMENT_LABELS[tx.document_type] : "Documento"} ${docNumber(tx)} ·
    ${new Date(tx.created_at).toLocaleString("es-EC")} · ${tx.warehouse?.name ?? ""}<br/>
    Cliente: ${tx.customer?.business_name ?? "Consumidor final"} · Atendido por: ${tx.user?.full_name ?? "-"}</p>
  ${tx.status === "anulada" ? '<span class="voided">ANULADA</span>' : ""}
  <table><thead><tr><th>Producto</th><th style="text-align:right">Cant.</th><th style="text-align:right">P. unit.</th><th style="text-align:right">Subtotal</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <table class="totals">
    <tr><td>Subtotal</td><td style="text-align:right">${formatMoney(tx.subtotal)}</td></tr>
    <tr><td>Descuento</td><td style="text-align:right">-${formatMoney(tx.discount)}</td></tr>
    <tr><td>Impuesto</td><td style="text-align:right">${formatMoney(tx.tax)}</td></tr>
    <tr><td class="grand">TOTAL</td><td class="grand" style="text-align:right">${formatMoney(tx.total)}</td></tr>
  </table>
  ${payments ? `<p style="margin-bottom:2px;font-weight:bold">Pagos</p><ul>${payments}</ul>` : ""}
  ${tx.notes ? `<p class="meta">Notas: ${tx.notes}</p>` : ""}
  </body></html>`;

  const win = window.open("", "_blank", "width=480,height=640");
  if (!win) {
    toast.error("El navegador bloqueo la ventana de impresion");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}

function SummaryChip({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div
      className={clsx(
        "rounded-xl border px-4 py-2",
        accent ? "border-primary/40 bg-accent-soft" : "border-hairline bg-surface",
      )}
    >
      <p className={clsx("text-[10px] font-semibold uppercase tracking-wide", accent ? "text-primary" : "text-muted")}>
        {label}
      </p>
      <p className={clsx("font-display text-base font-bold", accent ? "text-primary" : "text-ink")}>{value}</p>
    </div>
  );
}

function DocTypeTab({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "border-r border-hairline px-4 py-2 text-sm font-semibold transition-colors last:border-r-0",
        active ? "bg-accent text-primary" : "bg-canvas text-body hover:bg-hairline/50",
      )}
    >
      {label}
    </button>
  );
}

function SaleRow({ tx, onOpen }: { tx: Transaction; onOpen: () => void }) {
  const { date, time } = formatDateTime(tx.created_at);
  const anulada = tx.status === "anulada";
  return (
    <tr
      onClick={onOpen}
      className="cursor-pointer border-b border-hairline/60 transition-colors last:border-0 hover:bg-canvas/60"
    >
      <td className="px-4 py-3">
        <p className="font-medium text-ink">{date}</p>
        <p className="text-xs text-muted">{time}</p>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {tx.document_type && (
            <span
              className={clsx(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
                DOC_BADGE_STYLES[tx.document_type],
              )}
            >
              {DOCUMENT_LABELS[tx.document_type]}
            </span>
          )}
          <span className="font-mono text-xs font-semibold text-ink">{docNumber(tx)}</span>
          {anulada && (
            <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-bold uppercase text-danger">
              Anulada
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        {tx.customer ? (
          <div>
            <p className="font-medium text-ink">{tx.customer.business_name}</p>
            <p className="font-mono text-xs text-muted">{tx.customer.tax_id}</p>
          </div>
        ) : (
          <span className="text-muted">Consumidor final</span>
        )}
      </td>
      <td className="px-4 py-3 text-muted">{tx.warehouse?.name ?? "-"}</td>
      <td className="px-4 py-3 text-muted">{tx.user?.full_name ?? "-"}</td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          {tx.payments.length === 0 ? (
            <span className="text-xs text-muted">-</span>
          ) : (
            tx.payments.map((p) => (
              <span key={p.id} className="rounded-full bg-hairline/70 px-2 py-0.5 text-[11px] font-medium text-body">
                {PAYMENT_LABELS[p.method]}
              </span>
            ))
          )}
        </div>
      </td>
      <td className={clsx("px-4 py-3 text-right font-display font-bold", anulada ? "text-muted line-through" : "text-ink")}>
        {formatMoney(tx.total)}
      </td>
      <td className="px-4 py-3 text-right">
        <IconChevron className="ml-auto h-4 w-4 text-muted" />
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return (
    <div className="divide-y divide-hairline/60">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <div className="h-4 w-24 animate-pulse rounded bg-hairline" />
          <div className="h-4 w-32 animate-pulse rounded bg-hairline" />
          <div className="h-4 flex-1 animate-pulse rounded bg-hairline" />
          <div className="h-4 w-20 animate-pulse rounded bg-hairline" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <IconReceipt className="mb-3 h-10 w-10 text-hairline" />
      <p className="font-display text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm text-muted">{subtitle}</p>
    </div>
  );
}

function SaleDetailModal({
  tx,
  onClose,
  onVoided,
}: {
  tx: Transaction;
  onClose: () => void;
  onVoided: (tx: Transaction) => void;
}) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canVoid = !!user && ["administrador", "gerencia"].includes(user.role.name);
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReason, setVoidReason] = useState("");

  const voidMutation = useMutation({
    mutationFn: () => voidSale(tx.id, voidReason || undefined),
    onSuccess: (updated) => {
      toast.success("Documento anulado");
      queryClient.invalidateQueries({ queryKey: ["sales-history"] });
      queryClient.invalidateQueries({ queryKey: ["current-register"] });
      onVoided(updated);
      setShowVoidForm(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const { date, time } = formatDateTime(tx.created_at);
  const anulada = tx.status === "anulada";
  const itemCount = tx.items.reduce((acc, i) => acc + Number(i.quantity), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado del documento */}
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-white">
              <IconReceipt className="h-5.5 w-5.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-bold text-ink">
                  {tx.document_type ? DOCUMENT_LABELS[tx.document_type] : "Documento"} {docNumber(tx)}
                </h2>
                {anulada && (
                  <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-bold uppercase text-danger">
                    Anulada
                  </span>
                )}
              </div>
              <p className="text-sm text-muted">
                {date} · {time} · {tx.warehouse?.name ?? "Bodega"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-2 text-muted transition-colors hover:bg-hairline hover:text-ink"
            title="Cerrar"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6">
          {/* Cliente + cajero */}
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-hairline bg-canvas/50 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Cliente</p>
              {tx.customer ? (
                <>
                  <p className="text-sm font-semibold text-ink">{tx.customer.business_name}</p>
                  <p className="font-mono text-xs text-muted">{tx.customer.tax_id}</p>
                  {tx.customer.phone && <p className="mt-0.5 text-xs text-muted">{tx.customer.phone}</p>}
                </>
              ) : (
                <p className="text-sm text-muted">Consumidor final</p>
              )}
            </div>
            <div className="rounded-xl border border-hairline bg-canvas/50 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Atendido por</p>
              <p className="text-sm font-semibold text-ink">{tx.user?.full_name ?? "-"}</p>
              <p className="text-xs text-muted capitalize">{tx.user?.role.name ?? ""}</p>
            </div>
          </div>

          {/* Items */}
          <table className="mb-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Producto</th>
                <th className="pb-2 text-right">Cant.</th>
                <th className="pb-2 text-right">P. unit.</th>
                <th className="pb-2 text-right">Desc.</th>
                <th className="pb-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {tx.items.map((item) => (
                <tr key={item.id} className="border-b border-hairline/50 last:border-0">
                  <td className="py-2.5 pr-2">
                    <p className="font-medium text-ink">{item.product?.name ?? item.product_id}</p>
                    {item.product?.code && <SkuTag>{item.product.code}</SkuTag>}
                  </td>
                  <td className="py-2.5 text-right text-body">{formatQuantity(item.quantity)}</td>
                  <td className="py-2.5 text-right text-body">{formatMoney(item.unit_price)}</td>
                  <td className="py-2.5 text-right text-muted">
                    {Number(item.discount) > 0 ? `-${formatMoney(item.discount)}` : "-"}
                  </td>
                  <td className="py-2.5 text-right font-semibold text-ink">{formatMoney(item.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Pagos + totales */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-40">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Pagos</p>
              {tx.payments.length === 0 ? (
                <p className="text-sm text-muted">Sin pagos registrados</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {tx.payments.map((p) => (
                    <div key={p.id} className="flex items-center gap-2 text-sm">
                      <span className="rounded-full bg-hairline/70 px-2.5 py-0.5 text-xs font-semibold text-body">
                        {PAYMENT_LABELS[p.method]}
                      </span>
                      <span className="font-medium text-ink">{formatMoney(p.amount)}</span>
                      {p.reference && <span className="font-mono text-xs text-muted">ref {p.reference}</span>}
                    </div>
                  ))}
                </div>
              )}
              {tx.notes && (
                <div className="mt-3">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Notas</p>
                  <p className="text-sm text-body">{tx.notes}</p>
                </div>
              )}
            </div>
            <div className="w-56 rounded-xl border border-hairline bg-canvas/50 p-3 text-sm">
              <TotalLine label="Subtotal" value={formatMoney(tx.subtotal)} />
              <TotalLine label="Descuento" value={`-${formatMoney(tx.discount)}`} muted />
              <TotalLine label="Impuesto" value={formatMoney(tx.tax)} muted />
              <div className="mt-2 flex items-center justify-between border-t-2 border-hairline pt-2">
                <span className="font-display text-sm font-bold text-ink">Total</span>
                <span className={clsx("font-display text-lg font-bold", anulada ? "text-muted line-through" : "text-primary")}>
                  {formatMoney(tx.total)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-hairline bg-canvas/40 px-5 py-3 text-xs text-muted">
          <span>
            {tx.items.length} lineas · {formatQuantity(itemCount)} unidades
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => printDocument(tx)}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:text-ink"
            >
              <IconPrinter className="h-3.5 w-3.5" /> Imprimir
            </button>
            {canVoid && !anulada && (
              <button
                onClick={() => setShowVoidForm(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:bg-danger/90"
              >
                <IconBan className="h-3.5 w-3.5" /> Anular
              </button>
            )}
          </div>
        </div>

        {showVoidForm && (
          <div className="border-t border-danger/30 bg-danger-soft/50 px-5 py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-danger">
              Anular documento {docNumber(tx)}
            </p>
            <p className="mb-3 text-xs text-body">
              Se revertira el inventario{tx.document_type === "venta" ? " y el efectivo cobrado en esta caja" : ""}.
              La accion queda registrada en la auditoria.
            </p>
            <div className="flex gap-2">
              <input
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Motivo de la anulacion (opcional)"
                className="flex-1 rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-danger"
              />
              <button
                onClick={() => voidMutation.mutate()}
                disabled={voidMutation.isPending}
                className="rounded-md bg-danger px-4 py-2 text-xs font-bold text-white hover:bg-danger/90 disabled:opacity-60"
              >
                {voidMutation.isPending ? "Anulando..." : "Confirmar anulacion"}
              </button>
              <button
                onClick={() => setShowVoidForm(false)}
                className="rounded-md border border-hairline px-3 py-2 text-xs font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TotalLine({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className={muted ? "text-muted" : "text-body"}>{label}</span>
      <span className={muted ? "text-muted" : "font-medium text-ink"}>{value}</span>
    </div>
  );
}
