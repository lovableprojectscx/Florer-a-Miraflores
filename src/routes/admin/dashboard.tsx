import { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Package,
  ShoppingBag,
  FolderTree,
  TrendingUp,
  Clock,
  ArrowRight,
  Download,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import {
  CATEGORIAS_CSV_HEADERS,
  CUPONES_CSV_HEADERS,
  DISTRITOS_CSV_HEADERS,
  downloadCsv,
  mapCategoriasToCsvRows,
  mapCuponesToCsvRows,
  mapDistritosToCsvRows,
  mapPedidosToCsvRows,
  mapProductosToCsvRows,
  mapReclamacionesToCsvRows,
  mapSuscriptoresToCsvRows,
  mapTestimoniosToCsvRows,
  PEDIDOS_CSV_HEADERS,
  PRODUCTOS_CSV_HEADERS,
  RECLAMACIONES_CSV_HEADERS,
  SUSCRIPTORES_CSV_HEADERS,
  TESTIMONIOS_CSV_HEADERS,
  type ReclamacionExportRow,
} from "@/lib/csv-export";
import type {
  CategoriaRow,
  CuponRow,
  DistritoRow,
  PedidoRow,
  ProductoRow,
  SuscriptorRow,
  TestimonioRow,
} from "@/types/database";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({
    meta: [{ title: "Dashboard | Admin Floreria Miraflores" }],
  }),
  component: DashboardPage,
});

// --- Tipos ---

interface Stats {
  totalProductos: number;
  pedidosPendientes: number;
  totalCategorias: number;
}

interface PedidoReciente {
  id: string;
  numero: string | null;
  nombre_cliente: string | null;
  total: number | null;
  estado: string;
  created_at: string;
}

// --- Helpers ---

const ESTADO_BADGE: Record<string, string> = {
  pendiente: "bg-amber-100 text-amber-700",
  pagado: "bg-blue-100 text-blue-700",
  en_preparacion: "bg-purple-100 text-purple-700",
  en_camino: "bg-indigo-100 text-indigo-700",
  entregado: "bg-green-100 text-green-700",
  cancelado: "bg-red-100 text-red-700",
};

const ESTADO_LABEL: Record<string, string> = {
  pendiente: "Recibido",
  pagado: "Pagado",
  en_preparacion: "En preparación",
  en_camino: "En camino",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

function formatFecha(iso: string) {
  return new Date(iso).toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// --- Skeleton ---

function StatSkeleton() {
  return (
    <div className="bg-white border border-[#E8DDD0] p-6 animate-pulse">
      <div className="w-10 h-10 rounded-lg bg-[#F5EFE6] mb-4" />
      <div className="h-8 w-16 bg-[#F5EFE6] rounded mb-2" />
      <div className="h-3 w-28 bg-[#F5EFE6] rounded" />
    </div>
  );
}

// --- Pagina ---

function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recientes, setRecientes] = useState<PedidoReciente[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportando, setExportando] = useState<string | null>(null);

  async function exportarModulo(
    modulo:
      | "pedidos"
      | "productos"
      | "cupones"
      | "suscriptores"
      | "reclamaciones"
      | "distritos"
      | "categorias"
      | "testimonios",
  ) {
    setExportando(modulo);
    try {
      let exported = false;
      if (modulo === "pedidos") {
        const [{ data, error }, { data: dists }] = await Promise.all([
          supabase.from("pedidos").select("*").order("created_at", { ascending: false }),
          supabase.from("distritos").select("id, nombre"),
        ]);
        if (error) throw new Error(error.message);
        const distMap: Record<string, string> = {};
        for (const d of (dists ?? []) as Array<{ id: string; nombre: string }>)
          distMap[d.id] = d.nombre;
        exported = downloadCsv(
          "pedidos",
          PEDIDOS_CSV_HEADERS,
          mapPedidosToCsvRows((data ?? []) as PedidoRow[], distMap),
        );
      } else if (modulo === "productos") {
        const [{ data, error }, { data: cats }] = await Promise.all([
          supabase.from("productos").select("*").order("orden", { ascending: true }),
          supabase.from("categorias").select("id, nombre"),
        ]);
        if (error) throw new Error(error.message);
        const catMap: Record<string, string> = {};
        for (const c of (cats ?? []) as Array<{ id: string; nombre: string }>)
          catMap[c.id] = c.nombre;
        exported = downloadCsv(
          "productos",
          PRODUCTOS_CSV_HEADERS,
          mapProductosToCsvRows((data ?? []) as ProductoRow[], catMap),
        );
      } else if (modulo === "cupones") {
        const { data, error } = await supabase
          .from("cupones")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "cupones",
          CUPONES_CSV_HEADERS,
          mapCuponesToCsvRows((data ?? []) as CuponRow[]),
        );
      } else if (modulo === "suscriptores") {
        const { data, error } = await supabase
          .from("suscriptores")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "suscriptores",
          SUSCRIPTORES_CSV_HEADERS,
          mapSuscriptoresToCsvRows((data ?? []) as SuscriptorRow[]),
        );
      } else if (modulo === "reclamaciones") {
        const { data, error } = await supabase
          .from("reclamaciones")
          .select("*")
          .order("fecha", { ascending: false });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "reclamaciones",
          RECLAMACIONES_CSV_HEADERS,
          mapReclamacionesToCsvRows((data ?? []) as ReclamacionExportRow[]),
        );
      } else if (modulo === "distritos") {
        const { data, error } = await supabase
          .from("distritos")
          .select("*")
          .order("nombre", { ascending: true });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "distritos",
          DISTRITOS_CSV_HEADERS,
          mapDistritosToCsvRows((data ?? []) as DistritoRow[]),
        );
      } else if (modulo === "categorias") {
        const { data, error } = await supabase
          .from("categorias")
          .select("*")
          .order("orden", { ascending: true });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "categorias",
          CATEGORIAS_CSV_HEADERS,
          mapCategoriasToCsvRows((data ?? []) as CategoriaRow[]),
        );
      } else if (modulo === "testimonios") {
        const { data, error } = await supabase
          .from("testimonios")
          .select("*")
          .order("orden", { ascending: true });
        if (error) throw new Error(error.message);
        exported = downloadCsv(
          "testimonios",
          TESTIMONIOS_CSV_HEADERS,
          mapTestimoniosToCsvRows((data ?? []) as TestimonioRow[]),
        );
      }

      if (!exported) {
        toast.info(`No hay registros en ${modulo} para exportar.`);
      } else {
        toast.success(`Archivo CSV de ${modulo} descargado.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Error al exportar ${modulo}`);
    } finally {
      setExportando(null);
    }
  }

  useEffect(() => {
    async function load() {
      const [productosRes, pedidosRes, categoriasRes, recientesRes] = await Promise.all([
        supabase.from("productos").select("id", { count: "exact", head: true }).eq("activo", true),
        supabase
          .from("pedidos")
          .select("id", { count: "exact", head: true })
          .eq("estado", "pendiente"),
        supabase.from("categorias").select("id", { count: "exact", head: true }).eq("activo", true),
        supabase
          .from("pedidos")
          .select("id, numero, nombre_cliente, total, estado, created_at")
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

      setStats({
        totalProductos: productosRes.count ?? 0,
        pedidosPendientes: pedidosRes.count ?? 0,
        totalCategorias: categoriasRes.count ?? 0,
      });
      setRecientes((recientesRes.data ?? []) as PedidoReciente[]);
      setLoading(false);
    }

    load();
  }, []);

  const statCards = stats
    ? [
        {
          label: "Productos activos",
          value: stats.totalProductos,
          icon: Package,
          color: "bg-[#F5EFE6] text-[#C4956A]",
          link: "/admin/productos",
        },
        {
          label: "Pedidos recibidos (por atender)",
          value: stats.pedidosPendientes,
          icon: ShoppingBag,
          color:
            stats.pedidosPendientes > 0
              ? "bg-amber-50 text-amber-600"
              : "bg-[#F5EFE6] text-[#8A7A6E]",
          link: "/admin/pedidos",
        },
        {
          label: "Categorias activas",
          value: stats.totalCategorias,
          icon: FolderTree,
          color: "bg-[#F5EFE6] text-[#8A7A6E]",
          link: "/admin/categorias",
        },
      ]
    : [];

  return (
    <div className="p-4 sm:p-8 md:p-10">
      {/* Encabezado */}
      <div className="mb-10">
        <p className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1">Panel</p>
        <h1 className="font-display text-3xl md:text-4xl text-[#2C2420]">Dashboard</h1>
      </div>

      {/* Cards de metricas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-12">
        {loading
          ? [1, 2, 3].map((n) => <StatSkeleton key={n} />)
          : statCards.map(({ label, value, icon: Icon, color, link }) => (
              <Link
                key={label}
                to={link}
                className="bg-white border border-[#E8DDD0] p-6 hover:border-[#C4956A] transition-colors group"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-[#E8DDD0] group-hover:text-[#C4956A] transition-colors"
                    strokeWidth={1.5}
                  />
                </div>
                <p className="font-display text-4xl text-[#2C2420] mb-1">{value}</p>
                <p className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  {label}
                </p>
              </Link>
            ))}
      </div>

      {/* Pedidos recientes */}
      <div className="bg-white border border-[#E8DDD0]">
        <div className="px-6 py-5 border-b border-[#E8DDD0] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#C4956A]" strokeWidth={1.5} />
            <h2 className="font-display text-xl text-[#2C2420]">Pedidos recientes</h2>
          </div>
          <Link
            to="/admin/pedidos"
            className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#C4956A] transition-colors flex items-center gap-1"
          >
            Ver todos <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
          </Link>
        </div>

        {loading ? (
          <div className="divide-y divide-[#E8DDD0]">
            {[1, 2, 3].map((n) => (
              <div key={n} className="px-6 py-4 flex items-center gap-4 animate-pulse">
                <div className="w-24 h-4 bg-[#F5EFE6] rounded" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-36 bg-[#F5EFE6] rounded" />
                  <div className="h-3 w-24 bg-[#F5EFE6] rounded" />
                </div>
                <div className="w-16 h-4 bg-[#F5EFE6] rounded" />
                <div className="w-20 h-6 bg-[#F5EFE6] rounded-full" />
              </div>
            ))}
          </div>
        ) : recientes.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Clock className="h-8 w-8 text-[#E8DDD0] mx-auto mb-3" strokeWidth={1.5} />
            <p className="font-body text-sm text-[#8A7A6E]">Aun no hay pedidos.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8DDD0]">
            {recientes.map((p) => (
              <div
                key={p.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
              >
                <div className="flex items-center justify-between sm:justify-start gap-4 sm:w-28 sm:flex-shrink-0">
                  <p className="font-body text-sm text-[#2C2420] font-medium">
                    {p.numero ?? `#${p.id.slice(0, 8)}`}
                  </p>
                  <span
                    className={`inline-flex sm:hidden px-2 py-0.5 text-[9px] tracking-widest uppercase font-body font-medium rounded-full ${ESTADO_BADGE[p.estado] ?? "bg-gray-100 text-gray-600"}`}
                  >
                    {ESTADO_LABEL[p.estado] ?? p.estado}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-body text-sm text-[#2C2420] truncate">
                    {p.nombre_cliente ?? "-"}
                  </p>
                  <p className="font-body text-xs text-[#8A7A6E] mt-0.5 sm:mt-0">
                    {formatFecha(p.created_at)}
                  </p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 sm:flex-shrink-0">
                  <p className="font-body text-sm text-[#2C2420] font-medium">
                    {p.total != null ? `S/ ${Number(p.total).toFixed(2)}` : "-"}
                  </p>
                  <span
                    className={`hidden sm:inline-flex px-2.5 py-1 text-[10px] tracking-widest uppercase font-body font-medium rounded-full ${ESTADO_BADGE[p.estado] ?? "bg-gray-100 text-gray-600"}`}
                  >
                    {ESTADO_LABEL[p.estado] ?? p.estado}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Centro de Exportación CSV / Excel */}
      <div className="mt-8 bg-white border border-[#E8DDD0] p-6">
        <div className="mb-4">
          <h2 className="font-display text-xl text-[#2C2420]">
            Centro de Exportación (CSV / Excel)
          </h2>
          <p className="font-body text-xs text-[#8A7A6E] mt-1">
            Descarga cualquier base de datos en formato CSV UTF-8 compatible con Microsoft Excel.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              { key: "pedidos", label: "Pedidos" },
              { key: "productos", label: "Productos (SKU)" },
              { key: "cupones", label: "Cupones" },
              { key: "suscriptores", label: "Suscriptores" },
              { key: "reclamaciones", label: "Reclamaciones" },
              { key: "distritos", label: "Distritos" },
              { key: "categorias", label: "Categorías" },
              { key: "testimonios", label: "Testimonios" },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              disabled={exportando !== null}
              onClick={() => void exportarModulo(key)}
              className="flex items-center justify-center gap-2 h-10 px-3 border border-[#E8DDD0] bg-[#FDFAF6] hover:border-[#C4956A] hover:bg-white text-[#2C2420] font-body text-[11px] tracking-wider uppercase transition-colors disabled:opacity-50 cursor-pointer"
            >
              {exportando === key ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C4956A]" />
              ) : (
                <Download className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
              )}
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
