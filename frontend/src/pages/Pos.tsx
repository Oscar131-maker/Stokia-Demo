import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  getProductPrices,
  getSpecialPrices,
  searchProducts,
  listWarehouses,
  listCustomers,
  listCategories,
} from "../api/catalog";
import { registerSale, type PaymentInput } from "../api/sales";
import { getWarehouseInventory } from "../api/inventory";
import { getErrorMessage } from "../api/client";
import { useCartStore } from "../store/cart";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import {
  IconBarcode,
  IconBox,
  IconCart,
  IconCash,
  IconCreditCard,
  IconMinus,
  IconPlus,
  IconReceipt,
  IconSearch,
  IconSwitch,
  IconTrash,
  IconUser,
} from "../components/icons";
import type { PaymentMethod, Product, SalesDocumentType } from "../types";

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

const PAYMENT_ICONS: Record<PaymentMethod, typeof IconCash> = {
  efectivo: IconCash,
  tarjeta: IconCreditCard,
  transferencia: IconSwitch,
};

export function Pos() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [documentType, setDocumentType] = useState<SalesDocumentType>("venta");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [payments, setPayments] = useState<PaymentInput[]>([{ method: "efectivo", amount: 0 }]);
  const [submitting, setSubmitting] = useState(false);

  const queryClient = useQueryClient();
  const { lines, warehouseId, customerId, setWarehouse, setCustomer, addProduct, updateLine, applyAutoPrice, removeLine, clear } =
    useCartStore();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const { data: warehouses } = useQuery({ queryKey: ["warehouses"], queryFn: listWarehouses });
  const { data: customers } = useQuery({ queryKey: ["customers"], queryFn: () => listCustomers() });
  const { data: categories } = useQuery({ queryKey: ["categories"], queryFn: listCategories });
  const { data: results, isFetching } = useQuery({
    queryKey: ["product-search", debouncedQuery],
    queryFn: () => searchProducts(debouncedQuery),
  });

  // Existencias de la bodega seleccionada (requisito 3.6: el vendedor elige
  // la bodega de origen "segun existencias disponibles").
  const { data: warehouseStock } = useQuery({
    queryKey: ["inventory", warehouseId],
    queryFn: () => getWarehouseInventory(warehouseId!),
    enabled: !!warehouseId,
  });
  // Filtro por chips de categoria (estilo mockup POS).
  const visibleResults = useMemo(
    () => results?.filter((p) => !categoryFilter || p.category === categoryFilter),
    [results, categoryFilter],
  );

  const stockMap = useMemo(
    () => new Map((warehouseStock ?? []).map((i) => [i.product_id, i.quantity])),
    [warehouseStock],
  );

  useEffect(() => {
    if (!warehouseId && warehouses && warehouses.length > 0) {
      setWarehouse(warehouses[0].id);
    }
  }, [warehouses, warehouseId, setWarehouse]);

  const subtotal = useMemo(
    () => lines.reduce((acc, l) => acc + l.quantity * l.unitPrice - l.discount, 0),
    [lines],
  );
  const total = subtotal;
  const paidTotal = payments.reduce((acc, p) => acc + (Number.isFinite(p.amount) ? p.amount : 0), 0);
  const remaining = total - paidTotal;
  const change = remaining < 0 ? -remaining : 0;

  // Jerarquia de precio (requisito 3.3): precio especial vigente del cliente
  // > primer precio de lista asignado > costo base como ultimo recurso.
  async function resolvePrice(product: Product): Promise<{ price: number; special: boolean }> {
    if (customerId) {
      try {
        const specials = await queryClient.fetchQuery({
          queryKey: ["special-prices", product.id],
          queryFn: () => getSpecialPrices(product.id),
          staleTime: 60_000,
        });
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const special = specials.find(
          (sp) =>
            sp.customer_id === customerId &&
            (!sp.valid_until || new Date(sp.valid_until) >= today),
        );
        if (special) return { price: Number(special.fixed_price), special: true };
      } catch {
        // Si falla la consulta, se continua con el precio de lista.
      }
    }
    try {
      const prices = await queryClient.fetchQuery({
        queryKey: ["product-prices", product.id],
        queryFn: () => getProductPrices(product.id),
        staleTime: 60_000,
      });
      const active = prices.find((p) => p.price_list?.active !== false) ?? prices[0];
      if (active && active.final_price != null) {
        return { price: Number(active.final_price), special: false };
      }
    } catch {
      // Sin precio de lista: se usa el costo base como fallback.
    }
    return { price: Number(product.base_cost), special: false };
  }

  async function handleAddProduct(product: Product) {
    const { price, special } = await resolvePrice(product);
    addProduct(product, price, special ? "special" : "auto");
    if (special) toast.success(`Precio especial aplicado: ${formatMoney(price)}`);
  }

  // Re-tasa las lineas sin edicion manual cuando cambia el cliente (los
  // precios especiales solo aplican con cliente seleccionado).
  const prevCustomerRef = useRef(customerId);
  useEffect(() => {
    if (prevCustomerRef.current === customerId) return;
    prevCustomerRef.current = customerId;
    const autoLines = useCartStore.getState().lines.filter((l) => l.priceSource !== "manual");
    for (const line of autoLines) {
      void resolvePrice(line.product).then(({ price, special }) => {
        applyAutoPrice(line.product.id, price, special ? "special" : "auto");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  function updatePayment(idx: number, patch: Partial<PaymentInput>) {
    setPayments((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  }

  async function handleCheckout(docType?: SalesDocumentType) {
    const doc = docType ?? documentType;
    if (!warehouseId) {
      toast.error("Selecciona una bodega de origen");
      return;
    }
    if (lines.length === 0) {
      toast.error("Agrega al menos un producto");
      return;
    }

    let salePayments = payments;
    if (doc === "venta") {
      if (remaining > 0.009) {
        toast.error(`Faltan ${formatMoney(remaining)} para completar el pago`);
        return;
      }
      if (remaining < -0.009) {
        if (payments.length > 1) {
          toast.error("En pago mixto los pagos deben sumar exactamente el total");
          return;
        }
        salePayments = [{ ...payments[0], amount: total }];
      }
    }

    setSubmitting(true);
    try {
      const transaction = await registerSale({
        documentType: doc,
        warehouseId,
        customerId,
        lines,
        payments: doc === "venta" ? salePayments : [],
      });
      const changeMsg = change > 0.009 ? ` (cambio ${formatMoney(change)})` : "";
      toast.success(`${DOCUMENT_LABELS[doc]} registrada: ${formatMoney(transaction.total)}${changeMsg}`);
      clear();
      setPayments([{ method: "efectivo", amount: 0 }]);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col lg:grid lg:h-[calc(100vh-4rem)] lg:grid-cols-[1fr_400px]">
      {/* Columna izquierda: catalogo */}
      <div className="flex flex-col border-b border-hairline lg:border-b-0 lg:border-r lg:overflow-hidden">
        <div className="px-4 pb-3 pt-5 sm:px-6 sm:pt-6">
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
            <IconCart className="h-6 w-6 text-primary" /> Punto de Venta
          </h1>
          <p className="mt-0.5 text-sm text-muted">Realiza tus ventas de forma rápida y sencilla</p>
        </div>

        {/* Buscador + bodega + tipo de documento */}
        <div className="flex flex-wrap items-center gap-3 px-4 pb-3 sm:px-6">
          <div className="relative min-w-[200px] flex-1">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar producto por nombre, código o referencia..."
              className="input py-3 pl-10 pr-12"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-primary-soft p-1.5" title="Lector de código">
              <IconBarcode className="h-4.5 w-4.5 text-primary" />
            </span>
          </div>
          <select
            value={warehouseId ?? ""}
            onChange={(e) => setWarehouse(e.target.value)}
            className="rounded-lg border border-hairline bg-surface px-3 py-3 text-sm font-medium text-ink outline-none focus:border-primary"
            title="Bodega de origen"
          >
            <option value="" disabled>
              Bodega
            </option>
            {warehouses?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <div className="flex overflow-hidden rounded-lg border border-hairline">
            {(Object.keys(DOCUMENT_LABELS) as SalesDocumentType[]).map((type) => (
              <button
                key={type}
                onClick={() => setDocumentType(type)}
                className={`px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  documentType === type ? "bg-primary text-white" : "bg-surface text-muted hover:bg-canvas"
                }`}
              >
                {DOCUMENT_LABELS[type]}
              </button>
            ))}
          </div>
        </div>

        {/* Chips de categoria */}
        <div className="flex flex-wrap items-center gap-2 px-4 pb-4 sm:px-6">
          <button
            onClick={() => setCategoryFilter("")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              categoryFilter === ""
                ? "bg-primary text-white"
                : "border border-hairline bg-surface text-body hover:border-primary/40"
            }`}
          >
            Todos
          </button>
          {categories?.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategoryFilter(categoryFilter === c.name ? "" : c.name)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                categoryFilter === c.name
                  ? "bg-primary text-white"
                  : "border border-hairline bg-surface text-body hover:border-primary/40"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* Grid de productos */}
        <div className="px-4 pb-6 sm:px-6 lg:flex-1 lg:overflow-y-auto">
          {isFetching && <p className="text-sm text-muted">Buscando...</p>}
          {!isFetching && visibleResults?.length === 0 && debouncedQuery && (
            <p className="text-sm text-muted">Sin resultados para "{debouncedQuery}"</p>
          )}
          {!isFetching && (!visibleResults || visibleResults.length === 0) && !debouncedQuery && (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted">
              <IconSearch className="h-8 w-8" />
              <p className="text-sm">Escribe para buscar productos del catálogo</p>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visibleResults?.map((product) => {
              const stockQty = stockMap.get(product.id);
              const outOfStock = stockQty != null && Number(stockQty) <= 0;
              return (
                <div
                  key={product.id}
                  className="group flex flex-col rounded-xl border border-hairline bg-surface p-3 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                >
                  <div className="mb-3 flex h-24 items-center justify-center rounded-lg bg-primary-soft/60">
                    <IconBox className="h-9 w-9 text-primary/40 transition-colors group-hover:text-primary/70" />
                  </div>
                  <SkuTag>{product.code}</SkuTag>
                  <p className="mt-1.5 line-clamp-2 min-h-10 text-sm font-medium leading-snug text-ink">
                    {product.name}
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] font-medium ${
                      stockQty == null || outOfStock ? "text-danger" : "text-muted"
                    }`}
                  >
                    {stockQty == null
                      ? "Sin existencias en bodega"
                      : outOfStock
                        ? "Agotado"
                        : `Stock: ${formatQuantity(stockQty)} und`}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="rounded-md bg-accent px-2 py-1 font-mono text-sm font-bold text-primary">
                      {formatMoney(product.base_cost)}
                    </span>
                    <button
                      onClick={() => handleAddProduct(product)}
                      disabled={outOfStock === true}
                      className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-40"
                      title="Agregar a la venta"
                    >
                      <IconCart className="h-4 w-4" />
                      Agregar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Columna derecha: detalle de venta */}
      <div className="flex flex-col bg-surface lg:overflow-hidden">
        <div className="flex items-center gap-2 border-b border-hairline px-4 pb-3 pt-5 sm:px-5">
          <IconUser className="h-4.5 w-4.5 text-primary" />
          <select
            value={customerId ?? ""}
            onChange={(e) => setCustomer(e.target.value || null)}
            className="flex-1 rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-primary"
          >
            <option value="">Cliente Final</option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between px-4 pb-2 pt-4 sm:px-5">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
            <IconCart className="h-4.5 w-4.5 text-primary" />
            Detalle de Venta <span className="text-muted">({lines.length})</span>
          </h2>
          {lines.length > 0 && (
            <button
              onClick={clear}
              className="flex items-center gap-1 text-xs font-semibold text-danger hover:underline"
            >
              <IconTrash className="h-3.5 w-3.5" /> Vaciar
            </button>
          )}
        </div>

        <div className="px-4 sm:px-5 lg:flex-1 lg:overflow-y-auto">
          {lines.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-muted">
              <IconCart className="h-8 w-8" />
              <p className="text-sm">Agrega productos para iniciar la venta</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-[1fr_auto_auto_auto_24px] gap-x-1.5 border-b border-hairline pb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">
                <span>Producto</span>
                <span className="w-[88px] text-center">Cant.</span>
                <span className="w-16 text-right">P. Unit.</span>
                <span className="w-16 text-right">Subtotal</span>
                <span />
              </div>
              <ul className="flex flex-col">
                {lines.map((line) => (
                  <li
                    key={line.product.id}
                    className="grid grid-cols-[1fr_auto_auto_auto_24px] items-center gap-x-1.5 border-b border-hairline/70 py-3 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium leading-tight text-ink">
                        {line.product.name}
                      </p>
                      {line.priceSource === "special" && (
                        <span className="mt-0.5 inline-block rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase text-warning">
                          Precio especial
                        </span>
                      )}
                      {line.discount > 0 && (
                        <span className="mt-0.5 inline-block rounded-full bg-success-soft px-1.5 py-0.5 text-[9px] font-bold uppercase text-success">
                          Desc. {formatMoney(line.discount)}
                        </span>
                      )}
                    </div>
                    <div className="flex w-[88px] items-center justify-center gap-0.5">
                      <button
                        onClick={() =>
                          updateLine(line.product.id, { quantity: Math.max(0.0001, line.quantity - 1) })
                        }
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-hairline text-muted transition-colors hover:bg-primary hover:text-white"
                      >
                        <IconMinus className="h-3 w-3" />
                      </button>
                      <input
                        type="number"
                        min={0.0001}
                        step="1"
                        value={line.quantity}
                        onChange={(e) => updateLine(line.product.id, { quantity: Number(e.target.value) })}
                        className="w-9 bg-transparent text-center font-mono text-sm font-semibold text-ink outline-none"
                      />
                      <button
                        onClick={() => updateLine(line.product.id, { quantity: line.quantity + 1 })}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-hairline text-muted transition-colors hover:bg-primary hover:text-white"
                      >
                        <IconPlus className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.product.id, { unitPrice: Number(e.target.value) })}
                      className="w-16 rounded-md border border-transparent bg-transparent px-1 py-0.5 text-right font-mono text-xs text-body outline-none transition-colors hover:border-hairline focus:border-primary"
                      title="Precio unitario (editable)"
                    />
                    <span className="w-16 text-right font-mono text-[13px] font-semibold text-ink">
                      {formatMoney(line.quantity * line.unitPrice - line.discount)}
                    </span>
                    <button
                      onClick={() => removeLine(line.product.id)}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-danger/70 transition-colors hover:bg-danger-soft hover:text-danger"
                      title="Quitar"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="border-t border-hairline px-4 py-4 sm:px-5">
          {/* Descuento por linea (compacto, opcional) */}
          {lines.length > 0 && (
            <details className="mb-3">
              <summary className="cursor-pointer text-xs font-semibold text-primary hover:underline">
                Descuentos por línea
              </summary>
              <ul className="mt-2 flex flex-col gap-1.5">
                {lines.map((line) => (
                  <li key={line.product.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-muted">{line.product.name}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.discount}
                      onChange={(e) => updateLine(line.product.id, { discount: Number(e.target.value) })}
                      className="w-20 rounded-md border border-hairline px-2 py-1 text-right font-mono outline-none focus:border-primary"
                    />
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="text-muted">Subtotal:</span>
            <span className="font-mono font-semibold text-ink">{formatMoney(subtotal)}</span>
          </div>
          <div className="mb-4 flex items-center justify-between rounded-lg bg-accent px-4 py-3">
            <span className="font-display text-sm font-bold text-primary">Total a Pagar:</span>
            <span className="font-display text-xl font-bold text-primary">{formatMoney(total)}</span>
          </div>

          {documentType === "venta" && (
            <div className="mb-4">
              <span className="mb-2 block text-xs font-semibold text-body">Método de Pago</span>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => {
                  const PayIcon = PAYMENT_ICONS[m];
                  const active = payments[0]?.method === m && payments.length === 1;
                  return (
                    <button
                      key={m}
                      onClick={() => setPayments([{ method: m, amount: payments[0]?.amount ?? 0 }])}
                      className={`flex flex-col items-center gap-1 rounded-lg border py-2.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-hairline bg-surface text-muted hover:border-primary/40 hover:text-ink"
                      }`}
                    >
                      <PayIcon className="h-4.5 w-4.5" />
                      {PAYMENT_LABELS[m]}
                    </button>
                  );
                })}
              </div>

              {payments.map((p, idx) => (
                <div key={idx} className="mt-2 flex items-center gap-2">
                  <span className="w-24 text-xs font-medium text-muted">{PAYMENT_LABELS[p.method]}</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={p.amount}
                    onChange={(e) => updatePayment(idx, { amount: Number(e.target.value) })}
                    className="flex-1 rounded-lg border border-hairline px-3 py-2 text-right font-mono text-sm outline-none focus:border-primary"
                    placeholder="0.00"
                  />
                  {payments.length > 1 && (
                    <select
                      value={p.method}
                      onChange={(e) => updatePayment(idx, { method: e.target.value as PaymentMethod })}
                      className="rounded-lg border border-hairline px-1.5 py-2 text-xs outline-none focus:border-primary"
                    >
                      {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                        <option key={m} value={m}>
                          {PAYMENT_LABELS[m]}
                        </option>
                      ))}
                    </select>
                  )}
                  {payments.length > 1 && (
                    <button
                      onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-danger hover:bg-danger-soft"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                onClick={() => setPayments((prev) => [...prev, { method: "tarjeta", amount: 0 }])}
                className="mt-2 text-xs font-semibold text-primary hover:underline"
              >
                + Agregar otro método (pago mixto)
              </button>
              <div
                className={`mt-1 text-right text-xs font-semibold ${
                  remaining > 0.009 ? "text-danger" : remaining < -0.009 ? "text-warning" : "text-success"
                }`}
              >
                {remaining > 0.009
                  ? `Falta ${formatMoney(remaining)}`
                  : remaining < -0.009
                    ? `Cambio ${formatMoney(change)}`
                    : "Pago completo"}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            {documentType !== "proforma" && (
              <button onClick={() => handleCheckout("proforma")} disabled={submitting} className="btn-ghost">
                <IconReceipt className="h-4 w-4" /> Generar Cotización
              </button>
            )}
            <button
              onClick={() => handleCheckout()}
              disabled={submitting}
              className={`btn-brand px-6 font-bold ${documentType === "proforma" ? "col-span-full" : ""}`}
            >
              {submitting ? "Procesando..." : `Cobrar ${DOCUMENT_LABELS[documentType]}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
