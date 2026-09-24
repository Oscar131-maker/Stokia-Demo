import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { createCustomer, listCustomers } from "../api/catalog";
import { getErrorMessage } from "../api/client";
import { IconUsers } from "../components/icons";

export function Customers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ business_name: "", tax_id: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);

  const { data: customers, isLoading } = useQuery({
    queryKey: ["customers", search],
    queryFn: () => listCustomers(search || undefined),
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!form.business_name || !form.tax_id) {
      toast.error("Nombre y RUC/cedula son obligatorios");
      return;
    }
    setBusy(true);
    try {
      await createCustomer(form);
      toast.success("Cliente registrado");
      setForm({ business_name: "", tax_id: "", phone: "", email: "" });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-8 py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconUsers className="h-6 w-6 text-accent" />
        <h1 className="font-display text-3xl font-bold text-ink">Clientes</h1>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border-2 border-hairline bg-surface p-6">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o RUC/cedula..."
            className="mb-4 w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
          />
          {isLoading ? (
            <p className="text-sm text-muted">Cargando...</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2">Razon social</th>
                  <th className="pb-2">RUC/Cedula</th>
                  <th className="pb-2">Telefono</th>
                  <th className="pb-2">Tipo</th>
                </tr>
              </thead>
              <tbody>
                {customers?.map((c) => (
                  <tr key={c.id} className="border-b border-hairline/60 last:border-0">
                    <td className="py-2.5 font-medium text-ink">{c.business_name}</td>
                    <td className="py-2.5 font-mono text-xs text-muted">{c.tax_id}</td>
                    <td className="py-2.5 text-muted">{c.phone ?? "-"}</td>
                    <td className="py-2.5 capitalize text-muted">{c.customer_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <form onSubmit={handleCreate} className="h-fit rounded-lg border-2 border-hairline bg-surface p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-ink">Nuevo cliente</h2>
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
              disabled={busy}
              className="mt-1 rounded-md bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-active disabled:opacity-60"
            >
              Registrar cliente
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
