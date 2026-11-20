import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  createSupplier,
  getSupplierCosts,
  getSupplierPurchases,
  listSuppliers,
  updateSupplier,
  deactivateSupplier,
} from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { formatMoney, formatQuantity } from "../lib/format";
import { SkuTag } from "../components/SkuTag";
import { IconClose, IconHistory, IconTruck } from "../components/icons";
import type { Supplier } from "../types";

export function Suppliers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ business_name: "", tax_id: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [detailSupplier, setDetailSupplier] = useState<Supplier | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data: suppliers, isLoading } = useQuery({
    queryKey: ["suppliers", search],
    queryFn: () => listSuppliers(search || undefined),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await createSupplier(form);
    },
    onSuccess: () => {
      toast.success("Proveedor registrado");
      setForm({ business_name: "", tax_id: "", phone: "", email: "" });
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await updateSupplier(editing.id, form);
    },
    onSuccess: () => {
      toast.success("Proveedor actualizado");
      setEditing(null);
      setForm({ business_name: "", tax_id: "", phone: "", email: "" });
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deactivateMutation = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => deactivateSupplier(id))),
    onSuccess: () => {
      toast.success("Proveedores eliminados");
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.business_name || !form.tax_id) {
      toast.error("Nombre y RUC/cedula son obligatorios");
      return;
    }
    if (editing) {
      updateMutation.mutate();
    } else {
      setBusy(true);
      createMutation.mutate();
      setBusy(false);
    }
  }

  function openEdit(supplier: Supplier) {
    setEditing(supplier);
    setForm({
      business_name: supplier.business_name,
      tax_id: supplier.tax_id,
      phone: supplier.phone ?? "",
      email: supplier.email ?? "",
    });
  }

  function cancelEdit() {
    setEditing(null);
    setForm({ business_name: "", tax_id: "", phone: "", email: "" });
  }

  const allSelected = suppliers && suppliers.length > 0 && selected.size === suppliers.length;

  function toggleSelect(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set((suppliers ?? []).map((s) => s.id)));
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconTruck className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Proveedores</h1>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o RUC/cedula..."
            className="mb-4 w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
          />
          {selected.size > 0 && (
            <button
              onClick={() => deactivateMutation.mutate(Array.from(selected))}
              className="mb-3 rounded-md bg-danger px-3 py-1.5 text-sm font-semibold text-white hover:bg-danger/90"
            >
              Eliminar {selected.size}
            </button>
          )}
          {isLoading ? (
            <p className="text-sm text-muted">Cargando...</p>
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
                  <th className="pb-2">Razon social</th>
                  <th className="pb-2">RUC/Cedula</th>
                  <th className="pb-2">Telefono</th>
                  <th className="pb-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {suppliers?.map((s) => (
                  <tr key={s.id} className="border-b border-hairline/60 last:border-0">
                    <td className="py-2.5 pr-2">
                      <input
                        type="checkbox"
                        checked={selected.has(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="py-2.5 font-medium text-ink">{s.business_name}</td>
                    <td className="py-2.5 font-mono text-xs text-muted">{s.tax_id}</td>
                    <td className="py-2.5 text-muted">{s.phone ?? "-"}</td>
                    <td className="py-2.5 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => setDetailSupplier(s)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-primary hover:underline"
                        >
                          <IconHistory className="h-3.5 w-3.5" /> Historial
                        </button>
                        <button
                          onClick={() => openEdit(s)}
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

        <form onSubmit={handleSubmit} className="h-fit rounded-xl border border-hairline bg-surface p-4 sm:p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-ink">
            {editing ? "Editar proveedor" : "Nuevo proveedor"}
          </h2>
          <div className="flex flex-col gap-3">
            <input
              placeholder="Razon social"
              value={form.business_name}
              onChange={(e) => setForm((f) => ({ ...f, business_name: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <input
              placeholder="RUC / cedula"
              value={form.tax_id}
              onChange={(e) => setForm((f) => ({ ...f, tax_id: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-sm outline-none focus:border-primary"
            />
            <input
              placeholder="Telefono"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <input
              placeholder="Correo (opcional)"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <button
              disabled={busy || updateMutation.isPending}
              className="mt-1 rounded-md bg-accent py-2.5 text-sm font-semibold text-primary hover:bg-accent-active disabled:opacity-60"
            >
              {editing ? "Guardar cambios" : "Registrar proveedor"}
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

      {detailSupplier && (
        <SupplierDetailModal supplier={detailSupplier} onClose={() => setDetailSupplier(null)} />
      )}
    </div>
  );
}

// Modal de historial del proveedor (requisito 3.4): compras registradas y
// costos negociados por producto, para comparar precios entre proveedores.
function SupplierDetailModal({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const [tab, setTab] = useState<"compras" | "costos">("compras");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data: purchases, isLoading: loadingPurchases } = useQuery({
    queryKey: ["supplier-purchases", supplier.id, from, to],
    queryFn: () => getSupplierPurchases(supplier.id, { date_from: from || undefined, date_to: to || undefined }),
    enabled: tab === "compras",
  });
  const { data: costs, isLoading: loadingCosts } = useQuery({
    queryKey: ["supplier-costs", supplier.id],
    queryFn: () => getSupplierCosts(supplier.id),
    enabled: tab === "costos",
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-5">
          <div>
            <h2 className="font-display text-xl font-bold text-ink">{supplier.business_name}</h2>
            <p className="mt-0.5 font-mono text-xs text-muted">{supplier.tax_id}</p>
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-4 border-b border-hairline bg-canvas/30 px-5">
          {(["compras", "costos"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`border-b-2 px-2 py-3 text-xs font-semibold uppercase tracking-wide transition-colors ${
                tab === t ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t === "compras" ? "Historial de compras" : "Costos por producto"}
            </button>
          ))}
        </div>

        {tab === "compras" ? (
          <>
            <div className="flex items-center gap-2 border-b border-hairline/60 px-5 py-3">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-primary" />
              <span className="text-xs text-muted">a</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
                className="rounded-md border border-hairline bg-surface px-2 py-1.5 text-xs outline-none focus:border-primary" />
            </div>
            <div className="overflow-y-auto p-5">
              {loadingPurchases ? (
                <p className="text-sm text-muted">Cargando compras...</p>
              ) : !purchases || purchases.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">Sin compras registradas de este proveedor.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {purchases.map((tx) => (
                    <div key={tx.id} className="rounded-md border border-hairline/70 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">
                          {new Date(tx.created_at).toLocaleString("es-EC", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                          {" · "}{tx.warehouse?.name ?? ""} · {tx.user?.full_name ?? ""}
                        </span>
                        <span className="font-mono text-sm font-bold text-ink">{formatMoney(tx.total)}</span>
                      </div>
                      <ul className="flex flex-col gap-1 text-xs text-muted">
                        {tx.items.map((item) => (
                          <li key={item.id} className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              {item.product?.code && <SkuTag>{item.product.code}</SkuTag>}
                              {item.product?.name ?? item.product_id}
                            </span>
                            <span className="font-mono">
                              {formatQuantity(item.quantity)} x {formatMoney(item.unit_cost)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="overflow-y-auto p-5">
            {loadingCosts ? (
              <p className="text-sm text-muted">Cargando costos...</p>
            ) : !costs || costs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">Sin historial de costos con este proveedor.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                    <th className="pb-2">Producto</th>
                    <th className="pb-2 text-right">Ultimo costo</th>
                    <th className="pb-2 text-right">Costo promedio</th>
                    <th className="pb-2 text-right">Cant. total</th>
                    <th className="pb-2 text-right">Ultima compra</th>
                  </tr>
                </thead>
                <tbody>
                  {costs.map((c) => (
                    <tr key={c.product_id} className="border-b border-hairline/50 last:border-0">
                      <td className="py-2.5 pr-2">
                        <div className="flex items-center gap-1.5">
                          <SkuTag>{c.product_code}</SkuTag>
                          <span className="text-ink">{c.product_name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-ink">
                        {c.last_cost != null ? formatMoney(c.last_cost) : "-"}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs text-body">
                        {c.avg_cost != null ? formatMoney(c.avg_cost) : "-"}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs text-body">{formatQuantity(c.total_quantity)}</td>
                      <td className="py-2.5 text-right text-xs text-muted">
                        {c.last_purchase_at
                          ? new Date(c.last_purchase_at).toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric" })
                          : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
