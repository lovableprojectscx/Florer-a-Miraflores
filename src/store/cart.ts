import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { trackMetaAddToCart } from "@/lib/meta-pixel";

export const CART_STORAGE_KEY = "fm_cart_v1";

const noopStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function getSafeCartStorage(): StateStorage {
  if (typeof window === "undefined") return noopStorage;
  try {
    return window.localStorage;
  } catch {
    return noopStorage;
  }
}

export interface CartItem {
  id: string;
  nombre: string;
  precio: number;
  imagen: string;
  cantidad: number;
  sku?: string | null;
  varianteId?: string | null;
  varianteNombre?: string | null;
  deliveryGratis?: boolean;
  /** NULL/undefined = ilimitado; >= 1 = tope máximo permitido en carrito */
  stock?: number | null;
}

export function getCartItemKey(id: string, varianteId?: string | null): string {
  return `${id}::${varianteId ?? ""}`;
}

interface CartStore {
  items: CartItem[];
  isOpen: boolean;

  // Acciones
  agregarItem: (producto: Omit<CartItem, "cantidad"> & { cantidad?: number }) => void;
  quitarItem: (id: string, varianteId?: string | null) => void;
  actualizarCantidad: (id: string, cantidad: number, varianteId?: string | null) => void;
  vaciarCarrito: () => void;
  abrirCarrito: () => void;
  cerrarCarrito: () => void;

  // Derivados
  total: () => number;
  totalItems: () => number;
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      isOpen: false,

      agregarItem: (producto) => {
        const maxStock =
          producto.stock !== null && producto.stock !== undefined
            ? Math.max(0, Math.floor(Number(producto.stock)))
            : null;
        if (maxStock !== null && maxStock <= 0) return;

        const qty = Math.max(1, producto.cantidad ?? 1);
        const varKey = producto.varianteId ?? null;
        set((state) => {
          const existente = state.items.find(
            (i) => i.id === producto.id && (i.varianteId ?? null) === varKey,
          );
          if (existente) {
            const limite = maxStock ?? existente.stock ?? null;
            const nuevaCantidad =
              limite !== null
                ? Math.min(existente.cantidad + qty, limite)
                : existente.cantidad + qty;
            return {
              items: state.items.map((i) =>
                i.id === producto.id && (i.varianteId ?? null) === varKey
                  ? { ...i, cantidad: nuevaCantidad, stock: limite }
                  : i,
              ),
            };
          }
          const cantidadInicial = maxStock !== null ? Math.min(qty, maxStock) : qty;
          return {
            items: [
              ...state.items,
              maxStock !== null
                ? { ...producto, cantidad: cantidadInicial, stock: maxStock }
                : { ...producto, cantidad: cantidadInicial },
            ],
          };
        });
        trackMetaAddToCart({
          id: producto.id,
          name: producto.nombre,
          price: Number(producto.precio),
          quantity: qty,
        });
      },

      quitarItem: (id, varianteId) => {
        set((state) => {
          const targetKey = getCartItemKey(id, varianteId);
          return {
            items: state.items.filter((i) =>
              varianteId === undefined
                ? i.id !== id
                : getCartItemKey(i.id, i.varianteId) !== targetKey,
            ),
          };
        });
      },

      actualizarCantidad: (id, cantidad, varianteId) => {
        if (cantidad < 1) return;
        set((state) => {
          const targetKey = getCartItemKey(id, varianteId);
          return {
            items: state.items.map((i) => {
              const match =
                varianteId === undefined
                  ? i.id === id
                  : getCartItemKey(i.id, i.varianteId) === targetKey;
              if (!match) return i;
              const clamped =
                i.stock !== null && i.stock !== undefined && i.stock > 0
                  ? Math.min(cantidad, i.stock)
                  : cantidad;
              return { ...i, cantidad: clamped };
            }),
          };
        });
      },

      vaciarCarrito: () => set({ items: [] }),

      abrirCarrito: () => set({ isOpen: true }),

      cerrarCarrito: () => set({ isOpen: false }),

      total: () => {
        const { items } = get();
        return items.reduce((sum, i) => sum + i.precio * i.cantidad, 0);
      },

      totalItems: () => {
        const { items } = get();
        return items.reduce((sum, i) => sum + i.cantidad, 0);
      },
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => getSafeCartStorage()),
      partialize: (state) => ({ items: state.items }),
    },
  ),
);
