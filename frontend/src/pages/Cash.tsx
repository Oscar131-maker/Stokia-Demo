import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { closeRegister, createCashMovement, getCurrentRegister, openRegister } from "../api/cash";
import { getErrorMessage } from "../api/client";
import { formatMoney } from "../lib/format";
import { IconCash } from "../components/icons";
import type { CashMovement, CashMovementType, CashRegister } from "../types";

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
    <div className="mx-auto max-w-3xl px-8 py-10">
      <header className="mb-8 flex items-center gap-2">
        <IconCash className="h-6 w-6 text-accent" />
        <h1 className="font-display text-3xl font-bold text-ink">Caja</h1>
      </header>

      {closedResult && (
        <div className="mb-6 rounded-lg border-2 border-hairline bg-surface p-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-ink">Resultado del cierre</h2>
          <div className="grid grid-cols-3 gap-4 text-center">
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
                      ? "text-accent"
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
        <form onSubmit={handleOpen} className="rounded-lg border-2 border-hairline bg-surface p-6">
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
            className="mb-4 w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none focus:border-accent"
          />
          <button
            disabled={busy}
            className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-active disabled:opacity-60"
          >
            Abrir caja
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between rounded-lg border-2 border-success/30 bg-success-soft/40 px-6 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-success">Caja abierta</p>
              <p className="text-sm text-body">
                Apertura: {formatMoney(register.opening_amount)} — {new Date(register.opened_at).toLocaleString("es-EC")}
              </p>
            </div>
            <span className="h-3 w-3 animate-pulse rounded-full bg-success" />
          </div>

          <form onSubmit={handleMovement} className="rounded-lg border-2 border-hairline bg-surface p-6">
            <h2 className="mb-4 font-display text-lg font-semibold text-ink">Ingreso / egreso manual</h2>
            <div className="mb-3 flex overflow-hidden rounded-md border-2 border-hairline">
              {(["ingreso", "egreso"] as CashMovementType[]).map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setMovementType(type)}
                  className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wide ${
                    movementType === type ? "bg-steel text-white" : "bg-surface text-muted hover:bg-canvas"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
            <div className="mb-3 grid grid-cols-[120px_1fr] gap-3">
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Monto"
                value={movementAmount}
                onChange={(e) => setMovementAmount(e.target.value)}
                className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 font-mono text-sm outline-none focus:border-accent"
              />
              <input
                placeholder="Concepto (ej. pago de flete)"
                value={movementConcept}
                onChange={(e) => setMovementConcept(e.target.value)}
                className="rounded-md border-2 border-hairline bg-canvas px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
            <button
              disabled={busy}
              className="w-full rounded-md bg-steel py-2.5 text-sm font-semibold text-white hover:bg-steel-dark disabled:opacity-60"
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

          <form onSubmit={handleClose} className="rounded-lg border-2 border-hairline bg-surface p-6">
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
              className="mb-4 w-full rounded-md border-2 border-hairline bg-canvas px-3 py-2.5 font-mono text-sm outline-none focus:border-accent"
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
    </div>
  );
}
