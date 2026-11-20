import { useQuery } from "@tanstack/react-query";
import { getDashboard } from "../api/reports";
import { StatCard } from "../components/StatCard";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import { IconAlert, IconBox, IconCart, IconReceipt } from "../components/icons";

export function Dashboard() {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: getDashboard, refetchInterval: 60000 });

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8">
      {/* Encabezado de bienvenida con barra de acento (estilo mockup) */}
      <header className="mb-8 flex items-center gap-4">
        <span className="h-12 w-1.5 rounded-full bg-accent" aria-hidden />
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-ink">¡Bienvenido a Stokia!</h1>
          <p className="mt-0.5 text-sm text-muted">
            Gestiona tus ventas, inventario, compras y más, de forma fácil y eficiente.
          </p>
        </div>
      </header>

      {isLoading || !data ? (
        <p className="text-sm text-muted">Cargando información...</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Ventas del mes"
              value={formatMoney(data.ventas_mes)}
              hint={`Hoy: ${formatMoney(data.ventas_hoy)}`}
              filled
              icon={<IconCart className="h-6 w-6" />}
            />
            <StatCard
              label="Ventas de hoy"
              value={formatMoney(data.ventas_hoy)}
              icon={<IconReceipt className="h-6 w-6" />}
              accent="accent"
            />
            <StatCard
              label="Inventario valorizado"
              value={formatMoney(data.inventario_valorizado)}
              icon={<IconBox className="h-6 w-6" />}
            />
            <StatCard
              label="Productos con bajo stock"
              value={String(data.productos_bajo_stock.length)}
              hint={data.productos_bajo_stock.length > 0 ? "requieren reabastecimiento" : "todo en orden"}
              hintTone={data.productos_bajo_stock.length > 0 ? "danger" : "success"}
              icon={<IconAlert className="h-6 w-6" />}
              accent={data.productos_bajo_stock.length > 0 ? "danger" : "default"}
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
            <div className="card p-6 lg:col-span-3">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                  <IconChart2 /> Productos más vendidos del mes
                </h2>
                <a href="/reportes" className="text-xs font-semibold text-primary hover:underline">
                  Ver todos →
                </a>
              </div>
              {data.top_productos.length === 0 ? (
                <p className="text-sm text-muted">Aún no hay ventas registradas este mes.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {data.top_productos.map((p, idx) => {
                    const max = Number(data.top_productos[0].total_quantity) || 1;
                    const pct = Math.max(6, (Number(p.total_quantity) / max) * 100);
                    return (
                      <li key={p.product_id} className="flex items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft font-display text-xs font-bold text-primary">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-ink">{p.name}</span>
                            <SkuTag>{p.code}</SkuTag>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-primary to-accent"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="w-28 shrink-0 text-right">
                          <span className="mr-2 inline-flex rounded-md bg-primary-soft px-1.5 py-0.5 text-xs font-semibold text-primary">
                            {formatQuantity(p.total_quantity)} und
                          </span>
                          <p className="mt-0.5 text-xs font-semibold text-ink">{formatMoney(p.total_amount)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="card p-6 lg:col-span-2">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-danger-soft">
                    <IconAlert className="h-4 w-4 text-danger" />
                  </span>
                  Alertas de inventario
                </h2>
                <a href="/inventario" className="text-xs font-semibold text-primary hover:underline">
                  Ver todas →
                </a>
              </div>
              {data.productos_bajo_stock.length === 0 ? (
                <p className="text-sm text-muted">
                  Todo el inventario está por encima del mínimo. ¡Buen trabajo!
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.productos_bajo_stock.map((item) => (
                    <li
                      key={`${item.product_id}-${item.warehouse_id}`}
                      className="flex items-center justify-between gap-3 border-b border-hairline pb-3 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{item.product_name}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <SkuTag>{item.product_code}</SkuTag>
                          <span className="truncate text-xs text-muted">{item.warehouse_name}</span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold ${
                            Number(item.quantity) <= 0
                              ? "bg-danger-soft text-danger"
                              : "bg-warning-soft text-warning"
                          }`}
                        >
                          {formatQuantity(item.quantity)} und
                        </span>
                        <p className="mt-0.5 text-[11px] text-muted">mín. {formatQuantity(item.min_stock)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function IconChart2() {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft">
      <svg
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
        className="h-4 w-4 text-primary"
      >
        <path d="M3.5 20.5h17" />
        <rect x="5" y="11" width="3.6" height="9.5" rx="0.8" />
        <rect x="10.2" y="6.5" width="3.6" height="14" rx="0.8" />
        <rect x="15.4" y="9" width="3.6" height="11.5" rx="0.8" />
      </svg>
    </span>
  );
}
