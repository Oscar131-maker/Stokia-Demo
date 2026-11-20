import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  closeRegister,
  createCashMovement,
  getCurrentRegister,
  getRegisterMovements,
  listRegisters,
  openRegister,
} from "../api/cash";
import { getErrorMessage } from "../api/client";
import { formatMoney } from "../lib/format";
import { IconCash, IconClose, IconHistory } from "../components/icons";
import type { CashMovement, CashMovementType, CashRegister, CashRegisterHistory } from "../types";

export function Cash() {
  const queryClient = useQueryClient();
  const { data: register, isLoading } = useQuery({ queryKey: ["current-register"], queryFn: getCurrentRegister });

  const [openingAmount, setOpeningAmount] = useState("0");
  const [movementType, setMovementType] = useState<CashMovementType>("ingreso");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementConcept, setMovementConcept] = useState("");
  const [sessionMovements, setSessionMovements] = useState<CashMovement[]>([]);
  const [countedAmount, setCountedAmount] = useState("");
  const [closedResult, setClosedResult] = useState<CashRegister | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleOpen(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await openRegister(Number(openingAmount));
      toast.success("Caja abierta");
      setSessionMovements([]);
      setClosedResult(null);
      queryClient.invalidateQueries({ queryKey: ["current-register"] });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleMovement(e: FormEvent) {
    e.preventDefault();
    if (!register) return;
    if (!movementAmount || !movementConcept) {
      toast.error("Completa el monto y el concepto");
      return;
    }
    setBusy(true);
    try {
      const movement = await createCashMovement(register.id, movementType, Number(movementAmount), movementConcept);
      setSessionMovements((prev) => [movement, ...prev]);
      setMovementAmount("");
      setMovementConcept("");
      toast.success(movementType === "ingreso" ? "Ingreso registrado" : "Egreso registrado");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleClose(e: FormEvent) {
    e.preventDefault();
    if (!register || !countedAmount) return;
    setBusy(true);
    try {
      const closed = await closeRegister(register.id, Number(countedAmount));
      setClosedResult(closed);
      toast.success("Caja cerrada");
      queryClient.invalidateQueries({ queryKey: ["current-register"] });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) {
    return <div className="p-10 text-sm text-muted">Cargando caja...</div>;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconCash className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold sm:text-3xl text-ink">Caja</h1>
      </header>

      {closedResult && (
        <div className="mb-6 rounded-xl border border-hairline bg-surface p-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-ink">Resultado del cierre</h2>
          <div className="grid grid-cols-1 gap-4 text-center sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Esperado</p>
              <p className="font-mono text-lg font-semibold text-ink">{formatMoney(closedResult.expected_amount ?? "0")}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Contado</p>
              <p className="font-mono text-lg font-semibold text-ink">{formatMoney(closedResult.counted_amount ?? "0")}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Diferencia</p>
              <p
                className={`font-mono text-lg font-bold ${
                  Number(closedResult.difference) === 0
                    ? "text-success"
                    : Number(closedResult.difference) > 0
                      ? "text-primary"
                      : "text-danger"
                }`}
              >
                {formatMoney(closedResult.difference ?? "0")}
              </p>
            </div>
          </div>
        </div>
      )}

      {!register ? (
        <form onSubmit={handleOpen} className="rounded-xl border border-hairline bg-surface p-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-ink">Abrir caja</h2>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
            Monto inicial de efectivo
          </label>
          <input
            type="number"
            min={0}
            step="0.01"
            value={openingAmount}
            onChange={(e) => setOpeningAmount(e.target.value)}
            className="mb-4 w-full rounded-md border border-hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none focus:border-primary"
          />
          <button
            disabled={busy}
            className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-primary hover:bg-accent-active disabled:opacity-60"
          >
            Abrir caja
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between rounded-xl border border-success/30 bg-success-soft/40 px-6 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-success">Caja abierta</p>
              <p className="text-sm text-body">
                Apertura: {formatMoney(register.opening_amount)} — {new Date(register.opened_at).toLocaleString("es-EC")}
              </p>
            </div>
            <span className="h-3 w-3 animate-pulse rounded-full bg-success" />
          </div>

          <form onSubmit={handleMovement} className="rounded-xl border border-hairline bg-surface p-6">
            <h2 className="mb-4 font-display text-lg font-semibold text-ink">Ingreso / egreso manual</h2>
            <div className="mb-3 flex overflow-hidden rounded-md border border-hairline">
              {(["ingreso", "egreso"] as CashMovementType[]).map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setMovementType(type)}
                  className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wide ${
                    movementType === type ? "bg-primary text-white" : "bg-surface text-muted hover:bg-canvas"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]">
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Monto"
                value={movementAmount}
                onChange={(e) => setMovementAmount(e.target.value)}
                className="rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-sm outline-none focus:border-primary"
              />
              <input
                placeholder="Concepto (ej. pago de flete)"
                value={movementConcept}
                onChange={(e) => setMovementConcept(e.target.value)}
                className="rounded-md border border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <button
              disabled={busy}
              className="w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60"
            >
              Registrar movimiento
            </button>

            {sessionMovements.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2 border-t border-hairline pt-4">
                {sessionMovements.map((m) => (
                  <li key={m.id} className="flex items-center justify-between text-sm">
                    <span className="text-body">{m.concept}</span>
                    <span className={`font-mono font-semibold ${m.movement_type === "ingreso" ? "text-success" : "text-danger"}`}>
                      {m.movement_type === "ingreso" ? "+" : "-"}
                      {formatMoney(m.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <form onSubmit={handleClose} className="rounded-xl border border-hairline bg-surface p-6">
            <h2 className="mb-4 font-display text-lg font-semibold text-ink">Cierre y arqueo de caja</h2>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
              Efectivo contado fisicamente
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={countedAmount}
              onChange={(e) => setCountedAmount(e.target.value)}
              className="mb-4 w-full rounded-md border border-hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none focus:border-primary"
            />
            <button
              disabled={busy}
              className="w-full rounded-md bg-danger py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              Cerrar caja
            </button>
          </form>
        </div>
      )}

      {/* Historial de turnos (requisito 3.7: cierres diarios + conciliacion) */}
      <RegisterHistory />
    </div>
  );
}

function RegisterHistory() {
  const [detail, setDetail] = useState<CashRegisterHistory | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | "abierta" | "cerrada">("");

  const { data: history, isLoading } = useQuery({
    queryKey: ["cash-register-history", statusFilter],
    queryFn: () => listRegisters(statusFilter ? { status: statusFilter } : {}),
  });

  return (
    <div className="mt-10">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <IconHistory className="h-5 w-5 text-primary" />
          <h2 className="font-display text-lg font-semibold text-ink">Historial de turnos</h2>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium outline-none focus:border-primary"
        >
          <option value="">Todos</option>
          <option value="abierta">Abiertas</option>
          <option value="cerrada">Cerradas</option>
        </select>
      </div>

      <div className="rounded-xl border border-hairline bg-surface p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando historial...</p>
        ) : !history || history.length === 0 ? (
          <p className="text-sm text-muted">Todavia no hay turnos de caja registrados.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Apertura</th>
                <th className="pb-2">Abrio</th>
                <th className="pb-2">Cierre</th>
                <th className="pb-2">Cerro</th>
                <th className="pb-2 text-right">Inicial</th>
                <th className="pb-2 text-right">Esperado</th>
                <th className="pb-2 text-right">Contado</th>
                <th className="pb-2 text-right">Diferencia</th>
                <th className="pb-2">Estado</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id} className="border-b border-hairline/60 last:border-0">
                  <td className="py-2.5 pr-2 text-xs text-body">
                    {new Date(r.opened_at).toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="py-2.5 pr-2 text-xs text-muted">{r.opened_by?.full_name ?? "-"}</td>
                  <td className="py-2.5 pr-2 text-xs text-body">
                    {r.closed_at
                      ? new Date(r.closed_at).toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
                      : "-"}
                  </td>
                  <td className="py-2.5 pr-2 text-xs text-muted">{r.closed_by?.full_name ?? "-"}</td>
                  <td className="py-2.5 text-right font-mono text-xs">{formatMoney(r.opening_amount)}</td>
                  <td className="py-2.5 text-right font-mono text-xs">{r.expected_amount != null ? formatMoney(r.expected_amount) : "-"}</td>
                  <td className="py-2.5 text-right font-mono text-xs">{r.counted_amount != null ? formatMoney(r.counted_amount) : "-"}</td>
                  <td
                    className={`py-2.5 text-right font-mono text-xs font-semibold ${
                      r.difference == null
                        ? "text-muted"
                        : Number(r.difference) === 0
                          ? "text-success"
                          : "text-danger"
                    }`}
                  >
                    {r.difference != null ? formatMoney(r.difference) : "-"}
                  </td>
                  <td className="py-2.5 pl-2">
                    {r.status === "abierta" ? (
                      <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase text-success">Abierta</span>
                    ) : (
                      <span className="rounded-full bg-hairline/70 px-2 py-0.5 text-[10px] font-bold uppercase text-muted">Cerrada</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={() => setDetail(r)}
                      className="text-xs font-semibold text-primary hover:text-primary hover:underline"
                    >
                      Movimientos
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {detail && <MovementsModal register={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function MovementsModal({ register, onClose }: { register: CashRegisterHistory; onClose: () => void }) {
  const { data: movements, isLoading } = useQuery({
    queryKey: ["register-movements", register.id],
    queryFn: () => getRegisterMovements(register.id),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-hairline bg-canvas/50 p-4">
          <div>
            <h3 className="font-display text-base font-bold text-ink">Movimientos del turno</h3>
            <p className="text-xs text-muted">
              {new Date(register.opened_at).toLocaleString("es-EC")} · {register.opened_by?.full_name ?? ""}
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-hairline hover:text-ink">
            <IconClose className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          {isLoading ? (
            <p className="text-sm text-muted">Cargando...</p>
          ) : !movements || movements.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Sin movimientos manuales en este turno.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between rounded-md border border-hairline/70 px-3 py-2 text-sm">
                  <div>
                    <p className="text-body">{m.concept}</p>
                    <p className="text-[11px] text-muted">
                      {new Date(m.created_at).toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <span className={`font-mono text-sm font-semibold ${m.movement_type === "ingreso" ? "text-success" : "text-danger"}`}>
                    {m.movement_type === "ingreso" ? "+" : "-"}{formatMoney(m.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
