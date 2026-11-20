import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  assignProductPrice,
  createProduct,
  deleteSpecialPrice,
  getPriceHistory,
  getProductPrices,
  getSpecialPrices,
  listCategories,
  listCustomers,
  listPriceLists,
  searchProducts,
  updateProduct,
  updateProductPrice,
  upsertSpecialPrice,
} from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { SkuTag } from "../components/SkuTag";
import { formatMoney } from "../lib/format";
import { IconClose, IconPlus, IconSearch, IconTag, IconTrash } from "../components/icons";
import type { PriceHistoryEntry, Product, ProductPrice } from "../types";

export function ProductsPage() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [detail, setDetail] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data: products, isLoading } = useQuery({
    queryKey: ["products", debounced],
    queryFn: () => searchProducts(debounced),
  });
  const { data: categories } = useQuery({ queryKey: ["categories"], queryFn: listCategories });

  const filtered = useMemo(() => {
    const list = products ?? [];
    if (!category) return list;
    return list.filter((p) => (p.category ?? "") === category);
  }, [products, category]);

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconTag className="h-6 w-6 text-primary" />
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Productos</h1>
            <p className="text-sm text-muted">Catalogo, listas de precios y precios especiales por cliente</p>
          </div>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90"
        >
          <IconPlus className="h-4 w-4" /> Nuevo producto
        </button>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-60">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por codigo o nombre..."
            className="w-full rounded-md border border-hairline bg-surface py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm font-medium outline-none focus:border-primary"
        >
          <option value="">Todas las categorias</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.name}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando productos...</p>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Sin productos que coincidan.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Codigo</th>
                <th className="pb-2">Producto</th>
                <th className="pb-2">Categoria</th>
                <th className="pb-2">Marca</th>
                <th className="pb-2 text-right">Costo (CPP)</th>
                <th className="pb-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-hairline/60 last:border-0">
                  <td className="py-2.5 pr-2"><SkuTag>{p.code}</SkuTag></td>
                  <td className="py-2.5 pr-2">
                    <p className="font-medium text-ink">{p.name}</p>
                    {!p.active && (
                      <span className="rounded-full bg-hairline/70 px-2 py-0.5 text-[10px] font-bold uppercase text-muted">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-muted">{p.category ?? "-"}</td>
                  <td className="py-2.5 text-muted">{p.brand ?? "-"}</td>
                  <td className="py-2.5 text-right font-mono text-body">{formatMoney(p.base_cost)}</td>
                  <td className="py-2.5 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <button
                        onClick={() => setDetail(p)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary hover:underline"
                      >
                        <IconTag className="h-3.5 w-3.5" /> Precios
                      </button>
                      <button
                        onClick={() => {
                          setEditing(p);
                          setShowForm(true);
                        }}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Editar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && <ProductFormModal product={editing} onClose={() => setShowForm(false)} />}
      {detail && <ProductDetailModal product={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

// Formulario de alta/edicion de producto (solo datos de catalogo: el stock
// inicial se gestiona en Inventario, el costo se recalcula con las compras).
function ProductFormModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: categories } = useQuery({ queryKey: ["categories"], queryFn: listCategories });
  const [form, setForm] = useState({
    code: product?.code ?? "",
    name: product?.name ?? "",
    category: product?.category ?? "",
    brand: product?.brand ?? "",
    unit_of_measure: product?.unit_of_measure ?? "UND",
    base_cost: product?.base_cost ?? "0",
  });

  const mutation = useMutation({
    mutationFn: async () => {
      if (product) {
        await updateProduct(product.id, {
          name: form.name,
          category: form.category || undefined,
          brand: form.brand || undefined,
          unit_of_measure: form.unit_of_measure,
        });
      } else {
        await createProduct({
          code: form.code,
          name: form.name,
          category: form.category || undefined,
          brand: form.brand || undefined,
          unit_of_measure: form.unit_of_measure,
          base_cost: form.base_cost,
        });
      }
    },
    onSuccess: () => {
      toast.success(product ? "Producto actualizado" : "Producto creado");
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["all-products"] });
      onClose();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hairline p-4">
          <h2 className="font-display text-lg font-bold text-ink">
            {product ? "Editar producto" : "Nuevo producto"}
          </h2>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Codigo</span>
            <input
              value={form.code}
              disabled={!!product}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary disabled:bg-hairline/30"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Unidad</span>
            <input
              value={form.unit_of_measure}
              onChange={(e) => setForm({ ...form, unit_of_measure: e.target.value })}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          <label className="col-span-2 flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Nombre</span>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Categoria</span>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">Sin categoria</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Marca</span>
            <input
              value={form.brand}
              onChange={(e) => setForm({ ...form, brand: e.target.value })}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          {!product && (
            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Costo base inicial</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.base_cost}
                onChange={(e) => setForm({ ...form, base_cost: e.target.value })}
                className="rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-sm outline-none focus:border-primary"
              />
              <span className="text-[11px] text-muted">El costo se recalcula con cada recepcion de compra (CPP).</span>
            </label>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-hairline p-4">
          <button
            onClick={onClose}
            className="rounded-md border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline"
          >
            Cancelar
          </button>
          <button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !form.name || (!product && !form.code)}
            className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90 disabled:opacity-50"
          >
            {mutation.isPending ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Panel de precios del producto: listas de precio (margen/precio fijo),
// precios especiales por cliente y bitacora de cambios (requisitos 3.3).
function ProductDetailModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [tab, setTab] = useState<"listas" | "especiales" | "historial">("listas");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-5">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">{product.name}</h2>
            <p className="mt-0.5 flex items-center gap-2 text-sm text-muted">
              <SkuTag>{product.code}</SkuTag> Costo CPP: {formatMoney(product.base_cost)}
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-4 border-b border-hairline bg-canvas/30 px-5">
          {(
            [
              { key: "listas", label: "Listas de precio" },
              { key: "especiales", label: "Precios especiales" },
              { key: "historial", label: "Historial de cambios" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`border-b-2 px-2 py-3 text-xs font-semibold uppercase tracking-wide transition-colors ${
                tab === t.key ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto p-5">
          {tab === "listas" && <PriceListsTab product={product} />}
          {tab === "especiales" && <SpecialPricesTab product={product} />}
          {tab === "historial" && <PriceHistoryTab product={product} />}
        </div>
      </div>
    </div>
  );
}

function PriceListsTab({ product }: { product: Product }) {
  const queryClient = useQueryClient();
  const { data: prices, isLoading } = useQuery({
    queryKey: ["product-prices", product.id],
    queryFn: () => getProductPrices(product.id),
  });
  const { data: priceLists } = useQuery({ queryKey: ["price-lists"], queryFn: listPriceLists });

  const [newListId, setNewListId] = useState("");
  const [newMargin, setNewMargin] = useState("30");
  const [editingPrice, setEditingPrice] = useState<ProductPrice | null>(null);
  const [editMargin, setEditMargin] = useState("");
  const [editFixed, setEditFixed] = useState("");
  const [editReason, setEditReason] = useState("");

  const assignMutation = useMutation({
    mutationFn: () =>
      assignProductPrice({
        product_id: product.id,
        price_list_id: newListId,
        profit_margin_percent: newMargin,
      }),
    onSuccess: () => {
      toast.success("Precio asignado");
      queryClient.invalidateQueries({ queryKey: ["product-prices", product.id] });
      setNewListId("");
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateProductPrice(editingPrice!.id, {
        profit_margin_percent: editMargin || undefined,
        fixed_price: editFixed === "" ? null : editFixed,
        reason: editReason || undefined,
      }),
    onSuccess: () => {
      toast.success("Precio actualizado");
      queryClient.invalidateQueries({ queryKey: ["product-prices", product.id] });
      queryClient.invalidateQueries({ queryKey: ["price-history", product.id] });
      setEditingPrice(null);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const availableLists = (priceLists ?? []).filter(
    (pl) => !(prices ?? []).some((p) => p.price_list_id === pl.id),
  );

  if (isLoading) return <p className="text-sm text-muted">Cargando precios...</p>;

  return (
    <div className="flex flex-col gap-4">
      {(!prices || prices.length === 0) && (
        <p className="text-sm text-muted">Este producto no tiene precios asignados a ninguna lista.</p>
      )}
      {prices && prices.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
              <th className="pb-2">Lista</th>
              <th className="pb-2 text-right">Margen</th>
              <th className="pb-2 text-right">Precio fijo</th>
              <th className="pb-2 text-right">Precio final</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {prices.map((pp) => (
              <tr key={pp.id} className="border-b border-hairline/50 last:border-0">
                <td className="py-2.5 font-medium text-ink">{pp.price_list?.name ?? pp.price_list_id}</td>
                <td className="py-2.5 text-right font-mono text-body">{pp.profit_margin_percent}%</td>
                <td className="py-2.5 text-right font-mono text-body">
                  {pp.fixed_price != null ? formatMoney(pp.fixed_price) : "-"}
                </td>
                <td className="py-2.5 text-right font-mono font-bold text-primary">{formatMoney(pp.final_price)}</td>
                <td className="py-2.5 text-right">
                  <button
                    onClick={() => {
                      setEditingPrice(pp);
                      setEditMargin(pp.profit_margin_percent);
                      setEditFixed(pp.fixed_price ?? "");
                      setEditReason("");
                    }}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {editingPrice ? (
        <div className="rounded-md border border-primary/40 bg-accent-soft/40 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary">
            Editar {editingPrice.price_list?.name ?? "lista"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Margen %</span>
              <input
                type="number"
                step="0.01"
                value={editMargin}
                onChange={(e) => setEditMargin(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Precio fijo (opcional)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={editFixed}
                onChange={(e) => setEditFixed(e.target.value)}
                placeholder="Vacio = usa margen"
                className="rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Motivo</span>
              <input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="ej. promocion"
                className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </label>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              onClick={() => setEditingPrice(null)}
              className="rounded-md border border-hairline px-3 py-1.5 text-xs font-semibold text-ink hover:bg-hairline"
            >
              Cancelar
            </button>
            <button
              onClick={() => updateMutation.mutate()}
              disabled={updateMutation.isPending}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-bold text-primary hover:bg-accent/90 disabled:opacity-60"
            >
              Guardar precio
            </button>
          </div>
        </div>
      ) : (
        availableLists.length > 0 && (
          <div className="flex items-end gap-3 rounded-md border border-dashed border-hairline p-4">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Asignar a lista</span>
              <select
                value={newListId}
                onChange={(e) => setNewListId(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
              >
                <option value="">Selecciona una lista...</option>
                {availableLists.map((pl) => (
                  <option key={pl.id} value={pl.id}>{pl.name}</option>
                ))}
              </select>
            </label>
            <label className="flex w-32 flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Margen %</span>
              <input
                type="number"
                step="0.01"
                value={newMargin}
                onChange={(e) => setNewMargin(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-primary"
              />
            </label>
            <button
              onClick={() => assignMutation.mutate()}
              disabled={!newListId || assignMutation.isPending}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-50"
            >
              Asignar
            </button>
          </div>
        )
      )}
    </div>
  );
}

function SpecialPricesTab({ product }: { product: Product }) {
  const queryClient = useQueryClient();
  const { data: specials, isLoading } = useQuery({
    queryKey: ["special-prices", product.id],
    queryFn: () => getSpecialPrices(product.id),
  });
  const { data: customers } = useQuery({ queryKey: ["customers", "all"], queryFn: () => listCustomers() });

  const [customerId, setCustomerId] = useState("");
  const [price, setPrice] = useState("");
  const [validUntil, setValidUntil] = useState("");

  const upsertMutation = useMutation({
    mutationFn: () =>
      upsertSpecialPrice({
        product_id: product.id,
        customer_id: customerId,
        fixed_price: price,
        valid_until: validUntil || null,
      }),
    onSuccess: () => {
      toast.success("Precio especial guardado");
      queryClient.invalidateQueries({ queryKey: ["special-prices", product.id] });
      setCustomerId("");
      setPrice("");
      setValidUntil("");
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSpecialPrice(id),
    onSuccess: () => {
      toast.success("Precio especial eliminado");
      queryClient.invalidateQueries({ queryKey: ["special-prices", product.id] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (isLoading) return <p className="text-sm text-muted">Cargando precios especiales...</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">
        Un precio especial tiene prioridad sobre el precio de lista cuando ese cliente compra en el POS
        (mientras no este vencido).
      </p>

      {specials && specials.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
              <th className="pb-2">Cliente</th>
              <th className="pb-2 text-right">Precio</th>
              <th className="pb-2 text-right">Vence</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody>
            {specials.map((sp) => (
              <tr key={sp.id} className="border-b border-hairline/50 last:border-0">
                <td className="py-2.5">
                  <p className="font-medium text-ink">{sp.customer?.business_name ?? sp.customer_id}</p>
                  <p className="font-mono text-xs text-muted">{sp.customer?.tax_id}</p>
                </td>
                <td className="py-2.5 text-right font-mono font-bold text-primary">{formatMoney(sp.fixed_price)}</td>
                <td className="py-2.5 text-right text-xs text-muted">
                  {sp.valid_until ? new Date(sp.valid_until).toLocaleDateString("es-EC") : "Sin vencimiento"}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    onClick={() => deleteMutation.mutate(sp.id)}
                    className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                    title="Eliminar precio especial"
                  >
                    <IconTrash className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="flex items-end gap-3 rounded-md border border-dashed border-hairline p-4">
        <label className="flex flex-1 flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Cliente</span>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
          >
            <option value="">Selecciona un cliente...</option>
            {customers?.map((c) => (
              <option key={c.id} value={c.id}>{c.business_name} ({c.tax_id})</option>
            ))}
          </select>
        </label>
        <label className="flex w-28 flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Precio</span>
          <input
            type="number"
            step="0.01"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-primary"
          />
        </label>
        <label className="flex w-36 flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Vence (opc.)</span>
          <input
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </label>
        <button
          onClick={() => upsertMutation.mutate()}
          disabled={!customerId || !price || upsertMutation.isPending}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-50"
        >
          Guardar
        </button>
      </div>
    </div>
  );
}

function PriceHistoryTab({ product }: { product: Product }) {
  const { data: history, isLoading } = useQuery({
    queryKey: ["price-history", product.id],
    queryFn: () => getPriceHistory(product.id),
  });

  const FIELD_LABELS: Record<string, string> = {
    base_cost: "Costo base (CPP)",
    profit_margin_percent: "Margen",
    fixed_price: "Precio fijo",
    price_list: "Lista de precios",
  };

  if (isLoading) return <p className="text-sm text-muted">Cargando historial...</p>;
  if (!history || history.length === 0) {
    return <p className="py-8 text-center text-sm text-muted">Sin cambios de precio registrados.</p>;
  }

  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
          <th className="pb-2">Fecha</th>
          <th className="pb-2">Campo</th>
          <th className="pb-2 text-right">Anterior</th>
          <th className="pb-2 text-right">Nuevo</th>
          <th className="pb-2">Usuario</th>
          <th className="pb-2">Motivo</th>
        </tr>
      </thead>
      <tbody>
        {history.map((h: PriceHistoryEntry) => (
          <tr key={h.id} className="border-b border-hairline/50 last:border-0">
            <td className="py-2 pr-2 text-xs text-muted">
              {new Date(h.created_at).toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
            </td>
            <td className="py-2 pr-2 text-xs font-semibold text-body">{FIELD_LABELS[h.field_changed] ?? h.field_changed}</td>
            <td className="py-2 text-right font-mono text-xs text-muted">{h.previous_value ?? "-"}</td>
            <td className="py-2 text-right font-mono text-xs font-semibold text-ink">{h.new_value ?? "-"}</td>
            <td className="py-2 pl-2 text-xs text-muted">{h.changed_by?.full_name ?? "-"}</td>
            <td className="py-2 pl-2 text-xs text-muted">{h.reason ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
