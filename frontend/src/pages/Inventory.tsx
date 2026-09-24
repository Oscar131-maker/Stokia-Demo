import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listWarehouses, searchProducts } from "../api/catalog";
import { getWarehouseInventory } from "../api/inventory";
import { SkuTag } from "../components/SkuTag";
import { formatQuantity } from "../lib/format";
import { IconBox } from "../components/icons";

export function InventoryPage() {
  const [warehouseId, setWarehouseId] = useState<string>("");
  const { data: warehouses } = useQuery({ queryKey: ["warehouses"], queryFn: listWarehouses });
  const { data: products } = useQuery({ queryKey: ["all-products"], queryFn: () => searchProducts("") });

  useEffect(() => {
    if (!warehouseId && warehouses && warehouses.length > 0) setWarehouseId(warehouses[0].id);
  }, [warehouses, warehouseId]);

  const { data: inventory, isLoading } = useQuery({
    queryKey: ["inventory", warehouseId],
    queryFn: () => getWarehouseInventory(warehouseId),
    enabled: !!warehouseId,
  });

  const productMap = new Map((products ?? []).map((p) => [p.id, p]));

  return (
    <div className="mx-auto max-w-4xl px-8 py-10">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <IconBox className="h-6 w-6 text-accent" />
          <h1 className="font-display text-3xl font-bold text-ink">Inventario</h1>
        </div>
        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="rounded-md border-2 border-hairline bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
        >
          {warehouses?.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </header>

      <div className="rounded-lg border-2 border-hairline bg-surface p-6">
        {isLoading ? (
          <p className="text-sm text-muted">Cargando existencias...</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs uppercase tracking-wide text-muted">
                <th className="pb-2">Producto</th>
                <th className="pb-2 text-right">Existencia</th>
                <th className="pb-2 text-right">Minimo</th>
                <th className="pb-2 text-right">Estado</th>
              </tr>
            </thead>
            <tbody>
              {inventory?.map((item) => {
                const product = productMap.get(item.product_id);
                return (
                  <tr key={item.id} className="border-b border-hairline/60 last:border-0">
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <SkuTag>{product?.code ?? "?"}</SkuTag>
                        <span className="font-medium text-ink">{product?.name ?? item.product_id}</span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono">{formatQuantity(item.quantity)}</td>
                    <td className="py-2.5 text-right font-mono text-muted">{formatQuantity(item.min_stock)}</td>
                    <td className="py-2.5 text-right">
                      {item.is_low_stock ? (
                        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                          Stock bajo
                        </span>
                      ) : (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                          OK
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
