import type { ReactNode } from "react";

export function SkuTag({ children }: { children: ReactNode }) {
  return <span className="sku-tag">{children}</span>;
}
