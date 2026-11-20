import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { listWarehouses, searchProducts, createProduct, updateProduct, listCategories, deactivateProduct } from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { getWarehouseInventory, adjustStock, setMinStock, getProductKardex } from "../api/inventory";
import { SkuTag } from "../components/SkuTag";
import { formatQuantity, formatMoney } from "../lib/format";
import { IconBox, IconClipboard, IconClose } from "../components/icons";
import type { Inventory as InventoryType, KardexEntry, MovementType, Product } from "../types";

const MOVEMENT_LABELS: Record<MovementType, string> = {
  entrada_compra: "Entrada compra",
  salida_venta: "Salida venta",
  ajuste_positivo: "Ajuste +",
  ajuste_negativo: "Ajuste -",
  devolucion_cliente: "Devolucion cliente",
  devolucion_proveedor: "Devolucion proveedor",
  transferencia_entrada: "Transf. entrada",
  transferencia_salida: "Transf. salida",
};

interface FormState {
  code: string;
  name: string;
  category: string;
  brand: string;
  unit_of_measure: string;
  base_cost: string;
  quantity: string;
  min_stock: string;
  warehouse_id: string;
}

const EMPTY_FORM: FormState = {
  code: "",
  name: "",
  category: "",
  brand: "",
  unit_of_measure: "UND",
  base_cost: "0",
  quantity: "0",
  min_stock: "0",
  warehouse_id: "",
};

export function InventoryPage() {
  const queryClient = useQueryClient();
  const [warehouseId, setWarehouseId] = useState<string>("");
  const { data: warehouses } = useQuery({ queryKey: ["warehouses"], queryFn: listWarehouses });
  const { data: products } = useQuery({ queryKey: ["all-products"], queryFn: () => searchProducts("") });
  const { data: categories } = useQuery({ queryKey: ["categories"], queryFn: listCategories });

  useEffect(() => {
    if (!warehouseId && warehouses && warehouses.length > 0) setWarehouseId(warehouses[0].id);
  }, [warehouses, warehouseId]);

  const { data: inventory, isLoading } = useQuery({
    queryKey: ["inventory", warehouseId],
    queryFn: () => getWarehouseInventory(warehouseId),
    enabled: !!warehouseId,
  });

  const productMap = new Map((products ?? []).map((p) => [p.id, p]));

  const [isOpen, setIsOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryType | null>(null);
  const [kardexProduct, setKardexProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!form.warehouse_id) {
        throw new Error("Selecciona una bodega");
      }
      const product = await createProduct({
        code: form.code,
        name: form.name,
        category: form.category || undefined,
        brand: form.brand || undefined,
        unit_of_measure: form.unit_of_measure,
        base_cost: form.base_cost,
      });
      if (Number(form.quantity) > 0) {
        await adjustStock({
          product_id: product.id,
          warehouse_id: form.warehouse_id,
          quantity: form.quantity,
          positive: true,
          notes: "Stock inicial",
        });
      }
    },
    onSuccess: () => invalidateAndClose(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingProduct || !editingItem) return;
      await updateProduct(editingProduct.id, {
        name: form.name,
        category: form.category || undefined,
        brand: form.brand || undefined,
        unit_of_measure: form.unit_of_measure,
      });

      if (form.warehouse_id !== editingItem.warehouse_id) {
        // Trasladar stock completo de la bodega anterior a la nueva
        if (Number(editingItem.quantity) > 0) {
          await adjustStock({
            product_id: editingProduct.id,
            warehouse_id: editingItem.warehouse_id,
            quantity: editingItem.quantity,
            positive: false,
            notes: "Cambio de bodega - salida",
          });
          await adjustStock({
            product_id: editingProduct.id,
            warehouse_id: form.warehouse_id,
            quantity: editingItem.quantity,
            positive: true,
            notes: "Cambio de bodega - entrada",
          });
        }
        await setMinStock(form.warehouse_id, editingProduct.id, form.min_stock);
      } else {
        await setMinStock(editingItem.warehouse_id, editingProduct.id, form.min_stock);
      }
    },
    onSuccess: () => invalidateAndClose(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        await deactivateProduct(id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["all-products"] });
      queryClient.invalidateQueries({ queryKey: ["inventory", warehouseId] });
      setSelectedIds(new Set());
    },
  });

  function invalidateAndClose() {
    queryClient.invalidateQueries({ queryKey: ["all-products"] });
    queryClient.invalidateQueries({ queryKey: ["inventory", warehouseId] });
    setIsOpen(false);
    setEditingProduct(null);
    setEditingItem(null);
    setForm(EMPTY_FORM);
  }

  function openCreate() {
    setEditingProduct(null);
    setForm({ ...EMPTY_FORM, warehouse_id: warehouses?.[0]?.id ?? "" });
    setIsOpen(true);
  }

  function openEdit(product: Product, item: InventoryType) {
    setEditingProduct(product);
    setEditingItem(item);
    setForm({
      code: product.code,
      name: product.name,
      category: product.category ?? "",
      brand: product.brand ?? "",
      unit_of_measure: product.unit_of_measure,
      base_cost: product.base_cost,
      quantity: item.quantity,
      min_stock: item.min_stock,
      warehouse_id: item.warehouse_id,
    });
    setIsOpen(true);
  }

  const isEditing = !!editingProduct;

  const allSelected = inventory && inventory.length > 0 && selectedIds.size === inventory.length;

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set((inventory ?? []).map((i) => i.product_id)));
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconBox className="h-6 w-6 text-primary" />
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Inventario</h1>
        </div>
        <div className="flex items-center gap-3">
          {selectedIds.size > 0 && (
            <button
              onClick={() => deactivateMutation.mutate(Array.from(selectedIds))}
              className="rounded-md bg-danger px-4 py-2 text-sm font-semibold text-white hover:bg-danger/90"
            >
              Eliminar {selectedIds.size}
            </button>
          )}
          <button
            onClick={openCreate}
            className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90"
          >
            Nuevo producto
          </button>
          <select
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
          >
            {warehouses?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando existencias...</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2 pr-2">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 accent-primary"
                  />
                </th>
                <th className="pb-2">Producto</th>
                <th className="pb-2 text-right">Existencia</th>
                <th className="pb-2 text-right">Minimo</th>
                <th className="pb-2 text-right">Estado</th>
                <th className="pb-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {inventory?.map((item) => {
                const product = productMap.get(item.product_id);
                const checked = selectedIds.has(item.product_id);
                return (
                  <tr key={item.id} className="border-b border-hairline/60 last:border-0">
                    <td className="py-2.5 pr-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(item.product_id)}
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <SkuTag>{product?.code ?? "?"}</SkuTag>
                        <span className="font-medium text-ink">{product?.name ?? item.product_id}</span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono">{formatQuantity(item.quantity)}</td>
                    <td className="py-2.5 text-right font-mono text-muted">{formatQuantity(item.min_stock)}</td>
                    <td className="py-2.5 text-right">
                      {item.is_low_stock ? (
                        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                          Stock bajo
                        </span>
                      ) : (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                          OK
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {product && (
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => setKardexProduct(product)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary hover:underline"
                            title="Ver kardex de movimientos"
                          >
                            <IconClipboard className="h-3.5 w-3.5" /> Kardex
                          </button>
                          <button
                            onClick={() => openEdit(product, item)}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            Editar
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex w-full max-w-2xl max-h-[85vh] flex-col rounded-xl border border-hairline bg-surface shadow-xl">
            <div className="border-b border-hairline p-4">
              <h2 className="font-display text-xl font-bold text-ink">
                {isEditing ? "Editar producto" : "Nuevo producto"}
              </h2>
            </div>
            <div className="overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field label="Codigo" hint="Codigo unico del producto, ej. MART-001">
                <input
                  placeholder="MART-001"
                  value={form.code}
                  disabled={isEditing}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary disabled:bg-hairline/30"
                />
              </Field>
              <Field label="Nombre" hint="Nombre descriptivo, ej. Martillo de uña 16 oz">
                <input
                  placeholder="Martillo de uña 16 oz"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </Field>
              <Field label="Categoria" hint="Selecciona la categoria del producto">
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                >
                  <option value="">Sin categoria</option>
                  {categories?.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Marca" hint="Marca o fabricante, ej. Truper">
                <input
                  placeholder="Truper"
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </Field>
              <Field label="Unidad de medida" hint="Como se vende: UND, CJA, GAL, KG, MTR">
                <input
                  placeholder="UND"
                  value={form.unit_of_measure}
                  onChange={(e) => setForm({ ...form, unit_of_measure: e.target.value })}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </Field>
              {!isEditing && (
                <Field label="Costo base" hint="Costo de compra por unidad, ej. 8.50">
                  <input
                    placeholder="8.50"
                    type="number"
                    step="0.01"
                    value={form.base_cost}
                    onChange={(e) => setForm({ ...form, base_cost: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </Field>
              )}
              {!isEditing && (
                <Field label="Bodega" hint="Bodega donde ingresara el stock inicial">
                  <select
                    value={form.warehouse_id}
                    onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  >
                    {warehouses?.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {!isEditing && (
                <Field label="Existencia inicial" hint="Cantidad que ingresa a la bodega ahora, ej. 50">
                  <input
                    placeholder="50"
                    type="number"
                    step="0.01"
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </Field>
              )}
              {isEditing && (
                <Field label="Bodega" hint="Cambiar la bodega donde esta el stock">
                  <select
                    value={form.warehouse_id}
                    onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  >
                    {warehouses?.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
                <Field label="Stock minimo" hint="Cantidad minima para alertar reabastecimiento, ej. 10">
                  <input
                    placeholder="10"
                    type="number"
                    step="0.01"
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-hairline p-4">
              <button
                onClick={() => setIsOpen(false)}
                className="rounded-md border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
              <button
                onClick={() => (isEditing ? updateMutation.mutate() : createMutation.mutate())}
                disabled={(!isEditing && !form.code) || !form.name || (isEditing ? updateMutation.isPending : createMutation.isPending)}
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90 disabled:opacity-50"
              >
                {isEditing
                  ? updateMutation.isPending
                    ? "Guardando..."
                    : "Guardar cambios"
                  : createMutation.isPending
                    ? "Guardando..."
                    : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
      {kardexProduct && (
        <KardexModal
          product={kardexProduct}
          warehouseId={warehouseId}
          warehouses={warehouses ?? []}
          onClose={() => setKardexProduct(null)}
        />
      )}
    </div>
  );
}

// Modal del Kardex (requisito 3.1: consulta del libro contable de inventario).
// Filtrable por bodega, tipo de movimiento y rango de fechas.
function KardexModal({
  product,
  warehouseId,
  warehouses,
  onClose,
}: {
  product: Product;
  warehouseId: string;
  warehouses: { id: string; name: string }[];
  onClose: () => void;
}) {
  const [filterWarehouse, setFilterWarehouse] = useState(warehouseId);
  const [filterType, setFilterType] = useState<MovementType | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data: entries, isLoading } = useQuery({
    queryKey: ["kardex", product.id, filterWarehouse, filterType, from, to],
    queryFn: () =>
      getProductKardex(product.id, {
        warehouse_id: filterWarehouse || undefined,
        movement_type: (filterType || undefined) as MovementType | undefined,
        date_from: from || undefined,
        date_to: to || undefined,
      }),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-5">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">Kardex de movimientos</h2>
            <p className="mt-0.5 flex items-center gap-2 text-sm text-muted">
              <SkuTag>{product.code}</SkuTag> {product.name}
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-b border-hairline bg-canvas/30 px-5 py-3">
          <select
            value={filterWarehouse}
            onChange={(e) => setFilterWarehouse(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium outline-none focus:border-primary"
          >
            <option value="">Todas las bodegas</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as MovementType | "")}
            className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium outline-none focus:border-primary"
          >
            <option value="">Todos los movimientos</option>
            {Object.entries(MOVEMENT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-primary"
          />
          <span className="text-xs text-muted">a</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-primary"
          />
        </div>

        <div className="overflow-y-auto p-5">
          {isLoading ? (
            <p className="text-sm text-muted">Cargando movimientos...</p>
          ) : !entries || entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Sin movimientos registrados con estos filtros</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2">Fecha</th>
                  <th className="pb-2">Movimiento</th>
                  <th className="pb-2">Bodega</th>
                  <th className="pb-2 text-right">Cant.</th>
                  <th className="pb-2 text-right">Costo unit.</th>
                  <th className="pb-2 text-right">Saldo</th>
                  <th className="pb-2">Usuario</th>
                  <th className="pb-2">Notas</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e: KardexEntry) => {
                  const isIn = ["entrada_compra", "ajuste_positivo", "devolucion_cliente", "transferencia_entrada"].includes(e.movement_type);
                  return (
                    <tr key={e.id} className="border-b border-hairline/50 last:border-0">
                      <td className="py-2 pr-2 text-xs text-muted">
                        {new Date(e.created_at).toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="py-2 pr-2">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${isIn ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                          {MOVEMENT_LABELS[e.movement_type] ?? e.movement_type}
                        </span>
                      </td>
                      <td className="py-2 pr-2 text-xs text-body">{e.warehouse?.name ?? "-"}</td>
                      <td className={`py-2 text-right font-mono font-semibold ${isIn ? "text-success" : "text-danger"}`}>
                        {isIn ? "+" : "-"}{formatQuantity(e.quantity)}
                      </td>
                      <td className="py-2 text-right font-mono text-xs text-body">{formatMoney(e.unit_cost)}</td>
                      <td className="py-2 text-right font-mono font-semibold text-ink">{formatQuantity(e.balance_after)}</td>
                      <td className="py-2 pl-2 text-xs text-muted">{e.user?.full_name ?? "-"}</td>
                      <td className="py-2 pl-2 text-xs text-muted">{e.notes ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">{label}</label>
      {children}
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
}
