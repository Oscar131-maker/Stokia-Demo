import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  createCustomer,
  listCustomers,
  updateCustomer,
  deactivateCustomer,
  getCustomerSales,
} from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { IconUsers } from "../components/icons";
import type { Customer, Transaction } from "../types";

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" });
}

function formatMoney(value: string) {
  return Number(value).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function Customers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ business_name: "", tax_id: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [viewing, setViewing] = useState<Customer | null>(null);

  const { data: customers, isLoading } = useQuery({
    queryKey: ["customers", search],
    queryFn: () => listCustomers(search || undefined),
  });

  const { data: sales, isLoading: loadingSales } = useQuery({
    queryKey: ["customer-sales", viewing?.id],
    queryFn: () => getCustomerSales(viewing!.id),
    enabled: !!viewing,
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await createCustomer(form);
    },
    onSuccess: () => {
      toast.success("Cliente registrado");
      setForm({ business_name: "", tax_id: "", phone: "", email: "" });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await updateCustomer(editing.id, form);
    },
    onSuccess: () => {
      toast.success("Cliente actualizado");
      setEditing(null);
      setForm({ business_name: "", tax_id: "", phone: "", email: "" });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deactivateMutation = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => deactivateCustomer(id))),
    onSuccess: () => {
      toast.success("Clientes eliminados");
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["customers"] });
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

  function openEdit(customer: Customer) {
    setEditing(customer);
    setForm({
      business_name: customer.business_name,
      tax_id: customer.tax_id,
      phone: customer.phone ?? "",
      email: customer.email ?? "",
    });
  }

  function cancelEdit() {
    setEditing(null);
    setForm({ business_name: "", tax_id: "", phone: "", email: "" });
  }

  const allSelected = customers && customers.length > 0 && selected.size === customers.length;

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
      setSelected(new Set((customers ?? []).map((c) => c.id)));
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconUsers className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Clientes</h1>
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
                  <th className="pb-2">Tipo</th>
                  <th className="pb-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {customers?.map((c) => (
                  <tr key={c.id} className="border-b border-hairline/60 last:border-0">
                    <td className="py-2.5 pr-2">
                      <input
                        type="checkbox"
                        checked={selected.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        className="h-4 w-4 accent-primary"
                      />
                    </td>
                    <td className="py-2.5">
                      <button
                        onClick={() => setViewing(c)}
                        className="font-medium text-ink hover:text-primary hover:underline"
                        title="Ver historial"
                      >
                        {c.business_name}
                      </button>
                    </td>
                    <td className="py-2.5 font-mono text-xs text-muted">{c.tax_id}</td>
                    <td className="py-2.5 text-muted">{c.phone ?? "-"}</td>
                    <td className="py-2.5 capitalize text-muted">{c.customer_type}</td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => setViewing(c)}
                        className="mr-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-ink"
                        title="Ver historial"
                      >
                        <EyeIcon className="h-4 w-4" /> Ver
                      </button>
                      <button
                        onClick={() => openEdit(c)}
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
        </div>

        <form onSubmit={handleSubmit} className="h-fit rounded-xl border border-hairline bg-surface p-4 sm:p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-ink">
            {editing ? "Editar cliente" : "Nuevo cliente"}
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
              {editing ? "Guardar cambios" : "Registrar cliente"}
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

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="flex h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-hairline bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-hairline p-4">
              <div>
                <h2 className="font-display text-xl font-bold text-ink">{viewing.business_name}</h2>
                <p className="text-sm text-muted">Historial de compras</p>
              </div>
              <button
                onClick={() => setViewing(null)}
                className="rounded-md border border-hairline px-3 py-1.5 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cerrar
              </button>
            </div>
            <div className="overflow-y-auto p-4 sm:p-6">
              {loadingSales ? (
                <p className="text-sm text-muted">Cargando historial...</p>
              ) : !sales || sales.length === 0 ? (
                <p className="text-sm text-muted">No hay compras registradas para este cliente.</p>
              ) : (
                <div className="space-y-6">
                  {sales.map((sale: Transaction) => (
                    <div key={sale.id} className="rounded-xl border border-hairline bg-canvas p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-ink">{formatDate(sale.created_at)}</span>
                        <span className="rounded-full bg-hairline px-2 py-0.5 text-xs text-muted">
                          {sale.warehouse?.name ?? "Bodega"}
                        </span>
                        <span className="font-mono font-semibold text-primary">${formatMoney(sale.total)}</span>
                      </div>
                      <table className="mb-3 w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-hairline text-muted">
                            <th className="pb-1.5">Producto</th>
                            <th className="pb-1.5 text-right">Cant.</th>
                            <th className="pb-1.5 text-right">P. unit.</th>
                            <th className="pb-1.5 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sale.items.map((item) => (
                            <tr key={item.id} className="border-b border-hairline/40 last:border-0">
                              <td className="py-1.5">{item.product?.name ?? item.product_id}</td>
                              <td className="py-1.5 text-right font-mono">{item.quantity}</td>
                              <td className="py-1.5 text-right font-mono">{formatMoney(item.unit_price)}</td>
                              <td className="py-1.5 text-right font-mono">{formatMoney(item.subtotal)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {sale.payments.length > 0 && (
                        <div className="flex flex-wrap gap-2 text-xs text-muted">
                          {sale.payments.map((payment) => (
                            <span key={payment.id} className="rounded-full bg-hairline px-2 py-0.5">
                              {payment.method}: ${formatMoney(payment.amount)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
