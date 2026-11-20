import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { listAuditLog, type AuditFilters } from "../api/audit";
import { listUsers } from "../api/catalog";
import { IconShield } from "../components/icons";

const ACTION_STYLES: Record<string, string> = {
  crear: "bg-success-soft text-success",
  actualizar: "bg-accent-soft text-primary",
  eliminar: "bg-danger-soft text-danger",
  anular: "bg-danger-soft text-danger",
  abrir: "bg-success-soft text-success",
  cerrar: "bg-primary/10 text-primary",
};

const ENTITY_LABELS: Record<string, string> = {
  product: "Producto",
  product_price: "Precio",
  special_price: "Precio especial",
  sale: "Venta",
  purchase: "Compra",
  customer: "Cliente",
  supplier: "Proveedor",
  warehouse: "Bodega",
  category: "Categoria",
  user: "Usuario",
  price_list: "Lista de precios",
  cash_register: "Caja",
  cash_movement: "Movimiento caja",
  stock_adjustment: "Ajuste stock",
};

export function AuditPage() {
  const [userId, setUserId] = useState("");
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: users } = useQuery({ queryKey: ["users"], queryFn: listUsers });

  const filters: AuditFilters = useMemo(
    () => ({
      user_id: userId || undefined,
      entity: entity || undefined,
      action: action || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    }),
    [userId, entity, action, dateFrom, dateTo],
  );

  const { data: entries, isLoading } = useQuery({
    queryKey: ["audit-log", filters],
    queryFn: () => listAuditLog(filters),
  });

  const entities = useMemo(() => Object.keys(ENTITY_LABELS), []);
  const actions = useMemo(() => Object.keys(ACTION_STYLES), []);

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6 flex items-center gap-2">
        <IconShield className="h-6 w-6 text-primary" />
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Auditoria</h1>
          <p className="text-sm text-muted">Bitacora de acciones del sistema: quien hizo que y cuando</p>
        </div>
      </header>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-hairline bg-surface p-4">
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Todos los usuarios</option>
          {users?.map((u) => (
            <option key={u.id} value={u.id}>{u.full_name}</option>
          ))}
        </select>
        <select
          value={entity}
          onChange={(e) => setEntity(e.target.value)}
          className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Todas las entidades</option>
          {entities.map((e) => (
            <option key={e} value={e}>{ENTITY_LABELS[e]}</option>
          ))}
        </select>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Todas las acciones</option>
          {actions.map((a) => (
            <option key={a} value={a} className="capitalize">{a}</option>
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

      <div className="rounded-xl border border-hairline bg-surface p-4 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando bitacora...</p>
        ) : !entries || entries.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">Sin registros de auditoria con estos filtros.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b-2 border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Fecha</th>
                <th className="pb-2">Usuario</th>
                <th className="pb-2">Accion</th>
                <th className="pb-2">Entidad</th>
                <th className="pb-2">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-hairline/50 last:border-0">
                  <td className="py-2.5 pr-3 font-mono text-xs text-muted">
                    {new Date(e.created_at).toLocaleString("es-EC", {
                      day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
                    })}
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="text-xs font-semibold text-ink">{e.user?.full_name ?? "Sistema"}</p>
                    <p className="text-[11px] capitalize text-muted">{e.user?.role.name ?? ""}</p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={clsx(
                        "rounded-full px-2 py-0.5 text-[11px] font-bold uppercase",
                        ACTION_STYLES[e.action] ?? "bg-hairline/70 text-body",
                      )}
                    >
                      {e.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-body">{ENTITY_LABELS[e.entity] ?? e.entity}</td>
                  <td className="py-2.5 text-xs text-muted">{e.detail ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
