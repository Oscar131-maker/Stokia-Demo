import { useQuery } from "@tanstack/react-query";
import { getDashboard } from "../api/reports";
import { StatCard } from "../components/StatCard";
import { SkuTag } from "../components/SkuTag";
import { formatMoney, formatQuantity } from "../lib/format";
import { IconAlert, IconBox, IconCart, IconGrid } from "../components/icons";

export function Dashboard() {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: getDashboard, refetchInterval: 60000 });

  return (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <header className="mb-8">
        <span className="text-xs font-semibold uppercase tracking-widest text-accent">Tablero gerencial</span>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink">Como va el negocio hoy</h1>
      </header>

      {isLoading || !data ? (
        <p className="text-sm text-muted">Cargando informacion...</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Ventas de hoy" value={formatMoney(data.ventas_hoy)} icon={<IconCart className="h-4 w-4 text-muted" />} accent="accent" />
            <StatCard label="Ventas del mes" value={formatMoney(data.ventas_mes)} icon={<IconGrid className="h-4 w-4 text-muted" />} />
            <StatCard label="Inventario valorizado" value={formatMoney(data.inventario_valorizado)} icon={<IconBox className="h-4 w-4 text-muted" />} />
            <StatCard
              label="Alertas de stock"
              value={String(data.productos_bajo_stock.length)}
              hint="productos en o bajo el minimo"
              icon={<IconAlert className="h-4 w-4 text-warning" />}
              accent={data.productos_bajo_stock.length > 0 ? "warning" : "default"}
            />
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3 rounded-lg border-2 border-hairline bg-surface p-6">
              <h2 className="mb-4 font-display text-lg font-semibold text-ink">Productos mas vendidos (mes)</h2>
              {data.top_productos.length === 0 ? (
                <p className="text-sm text-muted">Aun no hay ventas registradas este mes.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.top_productos.map((p, idx) => {
                    const max = Number(data.top_productos[0].total_quantity) || 1;
                    const pct = Math.max(6, (Number(p.total_quantity) / max) * 100);
                    return (
                      <li key={p.product_id} className="flex items-center gap-3">
                        <span className="w-5 text-right font-mono text-xs text-muted">{idx + 1}</span>
                        <div className="flex-1">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-ink">{p.name}</span>
                            <SkuTag>{p.code}</SkuTag>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="w-24 text-right">
                          <p className="text-sm font-semibold text-ink">{formatQuantity(p.total_quantity)} und</p>
                          <p className="text-xs text-muted">{formatMoney(p.total_amount)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="lg:col-span-2 rounded-lg border-2 border-warning/30 bg-warning-soft/40 p-6">
              <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <IconAlert className="h-5 w-5 text-warning" /> Stock bajo o agotado
              </h2>
              {data.productos_bajo_stock.length === 0 ? (
                <p className="text-sm text-muted">Todo el inventario esta por encima del minimo. Buen trabajo.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.productos_bajo_stock.map((item) => (
                    <li key={`${item.product_id}-${item.warehouse_id}`} className="flex items-center justify-between gap-3 border-b border-warning/20 pb-3 last:border-0 last:pb-0">
                      <div>
                        <p className="text-sm font-medium text-ink">{item.product_name}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <SkuTag>{item.product_code}</SkuTag>
                          <span className="text-xs text-muted">{item.warehouse_name}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-bold ${Number(item.quantity) <= 0 ? "text-danger" : "text-warning"}`}>
                          {formatQuantity(item.quantity)}
                        </p>
                        <p className="text-xs text-muted">min. {formatQuantity(item.min_stock)}</p>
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
