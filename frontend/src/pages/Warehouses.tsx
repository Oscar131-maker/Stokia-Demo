import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  listWarehouses,
  createWarehouse,
  updateWarehouse,
  deactivateWarehouse,
  searchProducts,
} from "../api/catalog";
import { adjustStock, getProductInventory } from "../api/inventory";
import { getErrorMessage } from "../api/client";
import { IconBox } from "../components/icons";
import type { Warehouse, ProductInventoryItem } from "../types";

function ProductStockSummary({ productId, currentWarehouseId }: { productId: string; currentWarehouseId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["product-inventory", productId],
    queryFn: () => getProductInventory(productId),
    enabled: !!productId,
  });

  if (isLoading) return <p className="text-xs text-muted">Cargando existencias...</p>;
  if (!data || data.length === 0) return <p className="text-xs text-warning">Sin existencias en ninguna bodega.</p>;

  return (
    <div className="rounded-md border border-hairline bg-canvas p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Existencias actuales</p>
      <ul className="space-y-1">
        {data.map((item: ProductInventoryItem) => (
          <li
            key={item.warehouse_id}
            className={`flex justify-between text-sm ${item.warehouse_id === currentWarehouseId ? "font-semibold text-primary" : "text-ink"}`}
          >
            <span>{item.warehouse_name}</span>
            <span className="font-mono">{item.quantity}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WarehousesPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ code: "", name: "", address: "" });
  const [editing, setEditing] = useState<Warehouse | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assign, setAssign] = useState<{ open: boolean; warehouse: Warehouse | null; product: string; quantity: string }>({
    open: false,
    warehouse: null,
    product: "",
    quantity: "",
  });

  const { data: warehouses } = useQuery({ queryKey: ["warehouses"], queryFn: listWarehouses });
  const { data: products } = useQuery({ queryKey: ["all-products"], queryFn: () => searchProducts("") });

  const createMutation = useMutation({
    mutationFn: async () => {
      await createWarehouse(form);
    },
    onSuccess: () => {
      toast.success("Bodega creada");
      setForm({ code: "", name: "", address: "" });
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await updateWarehouse(editing.id, form);
    },
    onSuccess: () => {
      toast.success("Bodega actualizada");
      setEditing(null);
      setForm({ code: "", name: "", address: "" });
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deactivateMutation = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => deactivateWarehouse(id))),
    onSuccess: () => {
      toast.success("Bodegas eliminadas");
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const assignMutation = useMutation({
    mutationFn: () => {
      if (!assign.warehouse || !assign.product || !assign.quantity) return Promise.resolve();
      return adjustStock({
        product_id: assign.product,
        warehouse_id: assign.warehouse.id,
        quantity: assign.quantity,
        positive: true,
        notes: "Asignacion inicial desde bodega",
      });
    },
    onSuccess: () => {
      toast.success("Producto asignado");
      setAssign({ open: false, warehouse: null, product: "", quantity: "" });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.code || !form.name) {
      toast.error("Codigo y nombre son obligatorios");
      return;
    }
    if (editing) updateMutation.mutate();
    else createMutation.mutate();
  }

  function openEdit(warehouse: Warehouse) {
    setEditing(warehouse);
    setForm({ code: warehouse.code, name: warehouse.name, address: warehouse.address ?? "" });
  }

  function cancelEdit() {
    setEditing(null);
    setForm({ code: "", name: "", address: "" });
  }

  function openAssign(warehouse: Warehouse) {
    setAssign({ open: true, warehouse, product: "", quantity: "" });
  }

  const allSelected = warehouses && warehouses.length > 0 && selected.size === warehouses.length;

  function toggleSelect(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleSelectAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set((warehouses ?? []).map((w) => w.id)));
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconBox className="h-6 w-6 text-primary" />
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Bodegas</h1>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
          {selected.size > 0 && (
            <button
              onClick={() => deactivateMutation.mutate(Array.from(selected))}
              className="mb-3 rounded-md bg-danger px-3 py-1.5 text-sm font-semibold text-white hover:bg-danger/90"
            >
              Eliminar {selected.size}
            </button>
          )}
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
                <th className="pb-2">Codigo</th>
                <th className="pb-2">Nombre</th>
                <th className="pb-2">Direccion</th>
                <th className="pb-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {warehouses?.map((w) => (
                <tr key={w.id} className="border-b border-hairline/60 last:border-0">
                  <td className="py-2.5 pr-2">
                    <input
                      type="checkbox"
                      checked={selected.has(w.id)}
                      onChange={() => toggleSelect(w.id)}
                      className="h-4 w-4 accent-primary"
                    />
                  </td>
                  <td className="py-2.5 font-mono text-xs text-muted">{w.code}</td>
                  <td className="py-2.5 font-medium text-ink">{w.name}</td>
                  <td className="py-2.5 text-muted">{w.address ?? "-"}</td>
                  <td className="py-2.5 text-right">
                    <button onClick={() => openEdit(w)} className="mr-3 text-xs font-semibold text-primary hover:underline">
                      Editar
                    </button>
                    <button onClick={() => openAssign(w)} className="text-xs font-semibold text-primary hover:underline">
                      Asignar producto
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleSubmit} className="h-fit rounded-xl border border-hairline bg-surface p-4 sm:p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-ink">
            {editing ? "Editar bodega" : "Nueva bodega"}
          </h2>
          <div className="flex flex-col gap-3">
            <input
              placeholder="Codigo"
              disabled={!!editing}
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary disabled:bg-hairline/30"
            />
            <input
              placeholder="Nombre"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <input
              placeholder="Direccion (opcional)"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <button
              disabled={createMutation.isPending || updateMutation.isPending}
              className="mt-1 rounded-md bg-accent py-2.5 text-sm font-semibold text-primary hover:bg-accent-active disabled:opacity-60"
            >
              {editing ? "Guardar cambios" : "Crear bodega"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded-md border border-hairline py-2.5 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>

      {assign.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex w-full max-w-md max-h-[85vh] flex-col rounded-xl border border-hairline bg-surface shadow-xl">
            <div className="border-b border-hairline p-4">
              <h2 className="font-display text-xl font-bold text-ink">
                Asignar producto a {assign.warehouse?.name}
              </h2>
            </div>
            <div className="overflow-y-auto p-4 sm:p-6">
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Producto</label>
                <select
                  value={assign.product}
                  onChange={(e) => setAssign((a) => ({ ...a, product: e.target.value }))}
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
                >
                  <option value="">Selecciona un producto</option>
                  {products?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} - {p.name}
                    </option>
                  ))}
                </select>
                <div className="mt-2 flex gap-2">
                  <a href="/inventario" className="text-xs font-semibold text-primary hover:underline">
                    + Nuevo producto
                  </a>
                </div>
              </div>

              {assign.product && <ProductStockSummary productId={assign.product} currentWarehouseId={assign.warehouse?.id} />}

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Cantidad</label>
                  <input
                    type="number"
                    step="0.01"
                    value={assign.quantity}
                    onChange={(e) => setAssign((a) => ({ ...a, quantity: e.target.value }))}
                    className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-hairline p-4">
              <button
                onClick={() => setAssign({ open: false, warehouse: null, product: "", quantity: "" })}
                className="rounded-md border border-hairline px-4 py-2 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
              <button
                onClick={() => assignMutation.mutate()}
                disabled={!assign.product || !assign.quantity || assignMutation.isPending}
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-primary hover:bg-accent/90 disabled:opacity-50"
              >
                Asignar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
