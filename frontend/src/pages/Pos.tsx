import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  getProductPrices,
  getSpecialPrices,
  searchProducts,
  listWarehouses,
  listCustomers,
} from "../api/catalog";
import { registerSale, type PaymentInput } from "../api/sales";
import { getWarehouseInventory } from "../api/inventory";
import { getErrorMessage } from "../api/client";
import { useCartStore } from "../store/cart";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import { IconCart } from "../components/icons";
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

export function Pos() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [documentType, setDocumentType] = useState<SalesDocumentType>("venta");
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

  async function handleCheckout() {
    if (!warehouseId) {
      toast.error("Selecciona una bodega de origen");
      return;
    }
    if (lines.length === 0) {
      toast.error("Agrega al menos un producto");
      return;
    }

    let salePayments = payments;
    if (documentType === "venta") {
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
        documentType,
        warehouseId,
        customerId,
        lines,
        payments: documentType === "venta" ? salePayments : [],
      });
      const changeMsg = change > 0.009 ? ` (cambio ${formatMoney(change)})` : "";
      toast.success(`${DOCUMENT_LABELS[documentType]} registrada: ${formatMoney(transaction.total)}${changeMsg}`);
      clear();
      setPayments([{ method: "efectivo", amount: 0 }]);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid h-screen grid-cols-1 lg:grid-cols-[1fr_400px]">
      {/* Columna de busqueda */}
      <div className="flex flex-col overflow-hidden border-r border-hairline">
        <div className="flex flex-wrap items-center gap-3 border-b border-hairline bg-surface px-6 py-4">
          <select
            value={warehouseId ?? ""}
            onChange={(e) => setWarehouse(e.target.value)}
            className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm font-medium text-ink outline-none focus:border-accent"
          >
            <option value="" disabled>
              Bodega de origen
            </option>
            {warehouses?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <div className="flex overflow-hidden rounded-md border-2 border-hairline">
            {(Object.keys(DOCUMENT_LABELS) as SalesDocumentType[]).map((type) => (
              <button
                key={type}
                onClick={() => setDocumentType(type)}
                className={`px-3 py-2 text-xs font-semibold uppercase tracking-wide transition-colors ${
                  documentType === type ? "bg-steel text-white" : "bg-surface text-muted hover:bg-canvas"
                }`}
              >
                {DOCUMENT_LABELS[type]}
              </button>
            ))}
          </div>

          <select
            value={customerId ?? ""}
            onChange={(e) => setCustomer(e.target.value || null)}
            className="ml-auto rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-accent"
          >
            <option value="">Cliente ocasional</option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business_name}
              </option>
            ))}
          </select>
        </div>

        <div className="px-6 py-4">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por codigo o nombre..."
            className="w-full rounded-lg border-2 border-hairline bg-surface px-4 py-3.5 font-mono text-base text-ink outline-none focus:border-accent"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {isFetching && <p className="text-sm text-muted">Buscando...</p>}
          {!isFetching && results?.length === 0 && debouncedQuery && (
            <p className="text-sm text-muted">Sin resultados para "{debouncedQuery}"</p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {results?.map((product) => {
              const stockQty = stockMap.get(product.id);
              const outOfStock = stockQty != null && Number(stockQty) <= 0;
              return (
                <button
                  key={product.id}
                  onClick={() => handleAddProduct(product)}
                  className="flex flex-col items-start gap-2 rounded-lg border-2 border-hairline bg-surface p-4 text-left transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-[3px_3px_0_0_rgba(232,89,12,0.25)]"
                >
                  <SkuTag>{product.code}</SkuTag>
                  <p className="text-sm font-medium leading-snug text-ink">{product.name}</p>
                  <div className="mt-auto flex w-full items-center justify-between gap-2">
                    <p className="font-mono text-sm font-semibold text-accent">{formatMoney(product.base_cost)}</p>
                    {warehouseId && (
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          stockQty == null || outOfStock ? "text-danger" : "text-success"
                        }`}
                      >
                        {stockQty == null
                          ? "Sin stock"
                          : outOfStock
                            ? "Agotado"
                            : `${formatQuantity(stockQty)} disp.`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Columna del carrito */}
      <div className="flex flex-col overflow-hidden bg-surface">
        <div className="flex items-center gap-2 border-b border-hairline px-6 py-4">
          <IconCart className="h-5 w-5 text-accent" />
          <h2 className="font-display text-lg font-semibold text-ink">Carrito</h2>
          <span className="ml-auto text-xs text-muted">{lines.length} items</span>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {lines.length === 0 ? (
            <p className="text-sm text-muted">Busca y agrega productos para iniciar la venta.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {lines.map((line) => (
                <li key={line.product.id} className="border-b border-hairline pb-4 last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{line.product.name}</p>
                      <SkuTag>{line.product.code}</SkuTag>
                    </div>
                    <button
                      onClick={() => removeLine(line.product.id)}
                      className="text-xs font-semibold text-danger hover:underline"
                    >
                      Quitar
                    </button>
                  </div>
                  {line.priceSource === "special" && (
                    <span className="mt-1 inline-block rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                      Precio especial
                    </span>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={0.0001}
                      step="1"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.product.id, { quantity: Number(e.target.value) })}
                      className="w-16 rounded-md border-2 border-hairline bg-canvas px-2 py-1.5 text-center font-mono text-sm outline-none focus:border-accent"
                    />
                    <span className="text-xs text-muted">x</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(line.product.id, { unitPrice: Number(e.target.value) })}
                      className="w-24 rounded-md border-2 border-hairline bg-canvas px-2 py-1.5 text-center font-mono text-sm outline-none focus:border-accent"
                    />
                    <label className="ml-auto flex items-center gap-1" title="Descuento de linea">
                      <span className="text-[10px] font-bold uppercase text-muted">Desc.</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.discount}
                        onChange={(e) => updateLine(line.product.id, { discount: Number(e.target.value) })}
                        className="w-20 rounded-md border-2 border-hairline bg-canvas px-2 py-1.5 text-right font-mono text-sm outline-none focus:border-accent"
                      />
                    </label>
                    <span className="font-mono text-sm font-semibold text-ink">
                      {formatMoney(line.quantity * line.unitPrice - line.discount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-hairline px-6 py-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="font-display text-base font-semibold text-ink">Total</span>
            <span className="font-mono text-2xl font-bold text-ink">{formatMoney(total)}</span>
          </div>

          {documentType === "venta" && (
            <div className="mb-4 flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Pago mixto</span>
              {payments.map((p, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={p.method}
                    onChange={(e) => updatePayment(idx, { method: e.target.value as PaymentMethod })}
                    className="rounded-md border-2 border-hairline bg-canvas px-2 py-1.5 text-xs outline-none focus:border-accent"
                  >
                    {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_LABELS[m]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={p.amount}
                    onChange={(e) => updatePayment(idx, { amount: Number(e.target.value) })}
                    className="flex-1 rounded-md border-2 border-hairline bg-canvas px-2 py-1.5 text-right font-mono text-sm outline-none focus:border-accent"
                  />
                  {payments.length > 1 && (
                    <button
                      onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-danger"
                    >
                      x
                    </button>
                  )}
                </div>
              ))}
              <button
                onClick={() => setPayments((prev) => [...prev, { method: "efectivo", amount: 0 }])}
                className="self-start text-xs font-semibold text-accent hover:underline"
              >
                + agregar otro metodo de pago
              </button>
              <div className={`text-right text-xs font-semibold ${remaining > 0.009 ? "text-danger" : remaining < -0.009 ? "text-accent" : "text-success"}`}>
                {remaining > 0.009
                  ? `Falta ${formatMoney(remaining)}`
                  : remaining < -0.009
                    ? `Cambio ${formatMoney(change)}`
                    : "Pago completo"}
              </div>
            </div>
          )}

          <button
            onClick={handleCheckout}
            disabled={submitting}
            className="w-full rounded-md bg-accent py-3 text-sm font-bold uppercase tracking-wide text-white transition-colors hover:bg-accent-active disabled:opacity-60"
          >
            {submitting ? "Procesando..." : `Confirmar ${DOCUMENT_LABELS[documentType]}`}
          </button>
        </div>
      </div>
    </div>
  );
}
