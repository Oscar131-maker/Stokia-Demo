import { create } from "zustand";
import type { Product } from "../types";

export type PriceSource = "auto" | "special" | "manual";

export interface CartLine {
  product: Product;
  quantity: number;
  unitPrice: number;
  discount: number;
  // Origen del precio unitario: "auto" (lista/costo), "special" (precio
  // especial por cliente) o "manual" (editado por el cajero). Solo las lineas
  // "auto"/"special" se re-tasaran cuando cambie el cliente seleccionado.
  priceSource: PriceSource;
}

interface CartState {
  lines: CartLine[];
  warehouseId: string | null;
  customerId: string | null;
  setWarehouse: (id: string | null) => void;
  setCustomer: (id: string | null) => void;
  addProduct: (product: Product, unitPrice: number, source?: PriceSource) => void;
  updateLine: (productId: string, patch: Partial<Omit<CartLine, "product" | "priceSource">>) => void;
  applyAutoPrice: (productId: string, unitPrice: number, source: PriceSource) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set) => ({
  lines: [],
  warehouseId: null,
  customerId: null,
  setWarehouse: (id) => set({ warehouseId: id }),
  setCustomer: (id) => set({ customerId: id }),
  addProduct: (product, unitPrice, source = "auto") =>
    set((state) => {
      const existing = state.lines.find((l) => l.product.id === product.id);
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l,
          ),
        };
      }
      return { lines: [...state.lines, { product, quantity: 1, unitPrice, discount: 0, priceSource: source }] };
    }),
  updateLine: (productId, patch) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.product.id === productId
          ? { ...l, ...patch, ...(patch.unitPrice !== undefined ? { priceSource: "manual" as const } : {}) }
          : l,
      ),
    })),
  applyAutoPrice: (productId, unitPrice, source) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.product.id === productId && l.priceSource !== "manual"
          ? { ...l, unitPrice, priceSource: source }
          : l,
      ),
    })),
  removeLine: (productId) =>
    set((state) => ({ lines: state.lines.filter((l) => l.product.id !== productId) })),
  clear: () => set({ lines: [] }),
}));
