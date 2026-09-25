import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { createSupplier, listSuppliers, updateSupplier, deactivateSupplier } from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { IconTruck } from "../components/icons";
import type { Supplier } from "../types";

export function Suppliers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ business_name: "", tax_id: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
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
    <div className="mx-auto max-w-5xl px-8 py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconTruck className="h-6 w-6 text-accent" />
        <h1 className="font-display text-3xl font-bold text-ink">Proveedores</h1>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border-2 border-hairline bg-surface p-6">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o RUC/cedula..."
            className="mb-4 w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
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
                      className="h-4 w-4 accent-accent"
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
                        className="h-4 w-4 accent-accent"
                      />
                    </td>
                    <td className="py-2.5 font-medium text-ink">{s.business_name}</td>
                    <td className="py-2.5 font-mono text-xs text-muted">{s.tax_id}</td>
                    <td className="py-2.5 text-muted">{s.phone ?? "-"}</td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => openEdit(s)}
                        className="text-xs font-semibold text-accent hover:underline"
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

        <form onSubmit={handleSubmit} className="h-fit rounded-lg border-2 border-hairline bg-surface p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-ink">
            {editing ? "Editar proveedor" : "Nuevo proveedor"}
          </h2>
          <div className="flex flex-col gap-3">
            <input
              placeholder="Razon social"
              value={form.business_name}
              onChange={(e) => setForm((f) => ({ ...f, business_name: e.target.value }))}
              className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <input
              placeholder="RUC / cedula"
              value={form.tax_id}
              onChange={(e) => setForm((f) => ({ ...f, tax_id: e.target.value }))}
              className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 font-mono text-sm outline-none focus:border-accent"
            />
            <input
              placeholder="Telefono"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <input
              placeholder="Correo (opcional)"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <button
              disabled={busy || updateMutation.isPending}
              className="mt-1 rounded-md bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-active disabled:opacity-60"
            >
              {editing ? "Guardar cambios" : "Registrar proveedor"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded-md border-2 border-hairline py-2.5 text-sm font-semibold text-ink hover:bg-hairline"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
