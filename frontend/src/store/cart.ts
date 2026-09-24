import { create } from "zustand";
import type { Product } from "../types";

export interface CartLine {
  product: Product;
  quantity: number;
  unitPrice: number;
  discount: number;
}

interface CartState {
  lines: CartLine[];
  warehouseId: string | null;
  customerId: string | null;
  setWarehouse: (id: string | null) => void;
  setCustomer: (id: string | null) => void;
  addProduct: (product: Product, unitPrice: number) => void;
  updateLine: (productId: string, patch: Partial<Omit<CartLine, "product">>) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set) => ({
  lines: [],
  warehouseId: null,
  customerId: null,
  setWarehouse: (id) => set({ warehouseId: id }),
  setCustomer: (id) => set({ customerId: id }),
  addProduct: (product, unitPrice) =>
    set((state) => {
      const existing = state.lines.find((l) => l.product.id === product.id);
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l,
          ),
        };
      }
      return { lines: [...state.lines, { product, quantity: 1, unitPrice, discount: 0 }] };
    }),
  updateLine: (productId, patch) =>
    set((state) => ({
      lines: state.lines.map((l) => (l.product.id === productId ? { ...l, ...patch } : l)),
    })),
  removeLine: (productId) =>
    set((state) => ({ lines: state.lines.filter((l) => l.product.id !== productId) })),
  clear: () => set({ lines: [] }),
}));
