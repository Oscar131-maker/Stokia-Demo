import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  getCostComparison,
  listPurchases,
  listSuppliers,
  listWarehouses,
  registerPurchase,
  searchProducts,
} from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import { IconClose, IconPlus, IconSearch, IconTrash, IconTruck } from "../components/icons";
import type { Product, Transaction } from "../types";

interface PurchaseLine {
  key: number;
  product: Product;
  quantity: string;
  unit_cost: string;
}

export function PurchasesPage() {
  const [tab, setTab] = useState<"historial" | "nueva" | "comparativo">("historial");
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewing, setViewing] = useState<Transaction | null>(null);

  const filters = useMemo(
    () => ({
      supplier_id: supplierId || undefined,
      warehouse_id: warehouseId || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    }),
    [supplierId, warehouseId, dateFrom, dateTo],
  );

  const { data: purchases, isLoading } = useQuery({
    queryKey: ["purchases", filters],
    queryFn: () => listPurchases(filters),
    enabled: tab === "historial",
  });
  const { data: suppliers } = useQuery({ queryKey: ["suppliers", ""], queryFn: () => listSuppliers() });
  const { data: warehouses } = useQuery({ queryKey: ["warehouses"], queryFn: listWarehouses });

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6 flex items-center gap-2">
        <IconTruck className="h-6 w-6 text-primary" />
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Compras</h1>
          <p className="text-sm text-muted">Recepcion de mercaderia, historial y comparativo de costos</p>
        </div>
      </header>

      <div className="mb-6 flex items-center gap-4 border-b border-hairline">
        {(
          [
            { key: "historial", label: "Historial" },
            { key: "nueva", label: "Registrar recepcion" },
            { key: "comparativo", label: "Comparativo de costos" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
              tab === t.key ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "historial" && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-hairline bg-surface p-4">
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">Todos los proveedores</option>
              {suppliers?.map((s) => (
                <option key={s.id} value={s.id}>{s.business_name}</option>
              ))}
            </select>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">Todas las bodegas</option>
              {warehouses?.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm outline-none focus:border-primary"
            />
            <span className="text-xs text-muted">a</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-sm outline-none focus:border-primary"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-hairline bg-surface">
            {isLoading ? (
              <p className="p-4 sm:p-6 text-sm text-muted">Cargando compras...</p>
            ) : !purchases || purchases.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Sin recepciones de compra con estos filtros.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-canvas/60 text-xs uppercase tracking-wide text-muted">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Proveedor</th>
                    <th className="px-4 py-3">Bodega</th>
                    <th className="px-4 py-3">Registrado por</th>
                    <th className="px-4 py-3 text-right">Lineas</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => setViewing(tx)}
                      className="cursor-pointer border-b border-hairline/60 transition-colors last:border-0 hover:bg-canvas/60"
                    >
                      <td className="px-4 py-3 text-xs text-body">
                        {new Date(tx.created_at).toLocaleString("es-EC", {
                          day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{tx.supplier?.business_name ?? "-"}</td>
                      <td className="px-4 py-3 text-muted">{tx.warehouse?.name ?? "-"}</td>
                      <td className="px-4 py-3 text-muted">{tx.user?.full_name ?? "-"}</td>
                      <td className="px-4 py-3 text-right text-body">{tx.items.length}</td>
                      <td className="px-4 py-3 text-right font-display font-bold text-ink">{formatMoney(tx.total)}</td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-primary">Ver</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {tab === "nueva" && <NewPurchaseForm warehouses={warehouses ?? []} suppliers={suppliers ?? []} />}
      {tab === "comparativo" && <CostComparison />}

      {viewing && <PurchaseDetailModal tx={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// Formulario de recepcion de mercaderia (requisito 3.5): cada linea suma stock
// a la bodega de destino y recalcula el Costo Promedio Ponderado en el backend.
function NewPurchaseForm({
  warehouses,
  suppliers,
}: {
  warehouses: { id: string; name: string }[];
  suppliers: { id: string; business_name: string }[];
}) {
  const queryClient = useQueryClient();
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [productSearch, setProductSearch] = useState("");

  const { data: searchResults } = useQuery({
    queryKey: ["purchase-product-search", productSearch],
    queryFn: () => searchProducts(productSearch),
    enabled: productSearch.length >= 2,
  });

  const mutation = useMutation({
    mutationFn: () =>
      registerPurchase({
        supplier_id: supplierId,
        warehouse_id: warehouseId,
        notes: notes || undefined,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: l.quantity,
          unit_cost: l.unit_cost,
        })),
      }),
    onSuccess: () => {
      toast.success("Compra registrada: stock y costos actualizados");
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["all-products"] });
      setSupplierId("");
      setNotes("");
      setLines([]);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const total = lines.reduce(
    (acc, l) => acc + (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0),
    0,
  );

  function addLine(product: Product) {
    if (lines.some((l) => l.product.id === product.id)) {
      toast.error("El producto ya esta en la lista");
      return;
    }
    setLines((prev) => [
      ...prev,
      { key: Date.now(), product, quantity: "1", unit_cost: product.base_cost },
    ]);
    setProductSearch("");
  }

  function updateLine(key: number, field: "quantity" | "unit_cost", value: string) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        <h2 className="mb-4 font-display text-base font-semibold text-ink">Productos a recibir</h2>

        <div className="relative mb-4">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder="Buscar producto por codigo o nombre..."
            className="w-full rounded-md border border-hairline bg-canvas py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
          {productSearch.length >= 2 && searchResults && (
            <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-hairline bg-surface shadow-lg">
              {searchResults.length === 0 ? (
                <p className="px-3 py-2 text-xs text-muted">Sin resultados</p>
              ) : (
                searchResults.slice(0, 8).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => addLine(p)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-canvas"
                  >
                    <span className="flex items-center gap-2">
                      <SkuTag>{p.code}</SkuTag>
                      <span className="text-ink">{p.name}</span>
                    </span>
                    <IconPlus className="h-4 w-4 text-primary" />
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="rounded-md border border-dashed border-hairline py-10 text-center text-sm text-muted">
            Agrega productos a la recepcion
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Producto</th>
                <th className="pb-2 text-right">Cantidad</th>
                <th className="pb-2 text-right">Costo unit.</th>
                <th className="pb-2 text-right">Subtotal</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key} className="border-b border-hairline/50 last:border-0">
                  <td className="py-2 pr-2">
                    <div className="flex items-center gap-2">
                      <SkuTag>{l.product.code}</SkuTag>
                      <span className="text-ink">{l.product.name}</span>
                    </div>
                  </td>
                  <td className="py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={l.quantity}
                      onChange={(e) => updateLine(l.key, "quantity", e.target.value)}
                      className="w-24 rounded-md border border-hairline bg-canvas px-2 py-1 text-right font-mono text-sm outline-none focus:border-primary"
                    />
                  </td>
                  <td className="py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={l.unit_cost}
                      onChange={(e) => updateLine(l.key, "unit_cost", e.target.value)}
                      className="w-28 rounded-md border border-hairline bg-canvas px-2 py-1 text-right font-mono text-sm outline-none focus:border-primary"
                    />
                  </td>
                  <td className="py-2 text-right font-mono font-semibold text-ink">
                    {formatMoney((Number(l.quantity) || 0) * (Number(l.unit_cost) || 0))}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                      className="rounded-md p-1 text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <IconTrash className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="h-fit rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        <h2 className="mb-4 font-display text-base font-semibold text-ink">Datos de la compra</h2>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Proveedor</span>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">Selecciona...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.business_name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Bodega de destino</span>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">Selecciona...</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Notas</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Factura del proveedor, referencia..."
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          <div className="flex items-center justify-between border-t-2 border-hairline pt-3">
            <span className="text-sm font-semibold text-muted">Total compra</span>
            <span className="font-display text-xl font-bold text-primary">{formatMoney(total)}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            Al registrar, cada producto incrementa su existencia en la bodega y su costo base se recalcula
            con el Costo Promedio Ponderado.
          </p>
          <button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !supplierId || !warehouseId || lines.length === 0}
            className="rounded-md bg-accent py-2.5 text-sm font-semibold text-primary hover:bg-accent/90 disabled:opacity-50"
          >
            {mutation.isPending ? "Registrando..." : "Registrar recepcion"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Comparativo de costos por proveedor (requisito 3.4): para el producto
// buscado, muestra ultimo costo, promedio y minimo pagado a cada proveedor.
function CostComparison() {
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<Product | null>(null);

  const { data: results } = useQuery({
    queryKey: ["cost-product-search", search],
    queryFn: () => searchProducts(search),
    enabled: !product && search.length >= 2,
  });

  const { data: rows, isLoading } = useQuery({
    queryKey: ["cost-comparison", product?.id],
    queryFn: () => getCostComparison(product!.id),
    enabled: !!product,
  });

  const bestAvg = useMemo(() => {
    const values = (rows ?? [])
      .map((r) => (r.avg_cost != null ? Number(r.avg_cost) : null))
      .filter((v): v is number => v != null);
    return values.length ? Math.min(...values) : null;
  }, [rows]);

  return (
    <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
      <div className="relative mb-4 max-w-lg">
        <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setProduct(null);
          }}
          placeholder="Buscar producto para comparar costos entre proveedores..."
          className="w-full rounded-md border border-hairline bg-canvas py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
        />
        {!product && search.length >= 2 && results && (
          <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-hairline bg-surface shadow-lg">
            {results.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted">Sin resultados</p>
            ) : (
              results.slice(0, 8).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setProduct(p);
                    setSearch(`${p.code} - ${p.name}`);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas"
                >
                  <SkuTag>{p.code}</SkuTag>
                  <span className="text-ink">{p.name}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {product && (
        <p className="mb-3 text-sm text-muted">
          Comparando proveedores para <span className="font-semibold text-ink">{product.name}</span> — CPP actual:{" "}
          <span className="font-mono font-semibold text-ink">{formatMoney(product.base_cost)}</span>
        </p>
      )}

      {!product ? (
        <p className="py-8 text-center text-sm text-muted">Selecciona un producto para ver el comparativo.</p>
      ) : isLoading ? (
        <p className="text-sm text-muted">Cargando comparativo...</p>
      ) : !rows || rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Ningun proveedor ha vendido este producto aun.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
              <th className="pb-2">Proveedor</th>
              <th className="pb-2 text-right">Ultimo costo</th>
              <th className="pb-2 text-right">Costo promedio</th>
              <th className="pb-2 text-right">Costo minimo</th>
              <th className="pb-2 text-right">Cant. comprada</th>
              <th className="pb-2 text-right">Ultima compra</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isBest = r.avg_cost != null && Number(r.avg_cost) === bestAvg;
              return (
                <tr key={r.supplier_id} className="border-b border-hairline/50 last:border-0">
                  <td className="py-2.5">
                    <span className="font-medium text-ink">{r.supplier_name}</span>
                    {isBest && (
                      <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase text-success">
                        Mejor precio
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold text-ink">
                    {r.last_cost != null ? formatMoney(r.last_cost) : "-"}
                  </td>
                  <td className="py-2.5 text-right font-mono text-body">
                    {r.avg_cost != null ? formatMoney(r.avg_cost) : "-"}
                  </td>
                  <td className="py-2.5 text-right font-mono text-body">
                    {r.min_cost != null ? formatMoney(r.min_cost) : "-"}
                  </td>
                  <td className="py-2.5 text-right font-mono text-xs text-muted">{formatQuantity(r.total_quantity)}</td>
                  <td className="py-2.5 text-right text-xs text-muted">
                    {r.last_purchase_at
                      ? new Date(r.last_purchase_at).toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric" })
                      : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

function PurchaseDetailModal({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-5">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Recepcion de compra</h2>
            <p className="mt-0.5 text-sm text-muted">
              {new Date(tx.created_at).toLocaleString("es-EC")} · {tx.warehouse?.name ?? ""} ·{" "}
              {tx.user?.full_name ?? ""}
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">
          <p className="mb-3 text-sm">
            <span className="font-semibold text-muted">Proveedor: </span>
            <span className="font-semibold text-ink">{tx.supplier?.business_name ?? "-"}</span>
            {tx.supplier?.tax_id && <span className="ml-2 font-mono text-xs text-muted">{tx.supplier.tax_id}</span>}
          </p>
          <table className="mb-4 w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Producto</th>
                <th className="pb-2 text-right">Cant.</th>
                <th className="pb-2 text-right">Costo unit.</th>
                <th className="pb-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {tx.items.map((item) => (
                <tr key={item.id} className="border-b border-hairline/50 last:border-0">
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      {item.product?.code && <SkuTag>{item.product.code}</SkuTag>}
                      <span className="text-ink">{item.product?.name ?? item.product_id}</span>
                    </div>
                  </td>
                  <td className="py-2.5 text-right font-mono text-body">{formatQuantity(item.quantity)}</td>
                  <td className="py-2.5 text-right font-mono text-body">{formatMoney(item.unit_cost)}</td>
                  <td className="py-2.5 text-right font-mono font-semibold text-ink">{formatMoney(item.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end">
            <div className="flex items-center gap-3 rounded-xl border border-hairline bg-canvas/50 px-4 py-2">
              <span className="text-sm font-semibold text-muted">Total</span>
              <span className="font-display text-lg font-bold text-primary">{formatMoney(tx.total)}</span>
            </div>
          </div>
          {tx.notes && <p className="mt-3 text-xs text-muted">Notas: {tx.notes}</p>}
        </div>
      </div>
    </div>
  );
}
