import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Download,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  TicketPercent,
  Trash2,
  X,
} from "lucide-react";
import { es } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { createCupon, deleteCupon, getAdminCupones, updateCupon } from "@/lib/queries";
import { supabase } from "@/lib/supabase";
import { CUPONES_CSV_HEADERS, downloadCsv, mapCuponesToCsvRows } from "@/lib/csv-export";
import type { CategoriaRow, CuponInsert, CuponRow, CuponTipo } from "@/types/database";

export const Route = createFileRoute("/admin/cupones")({
  head: () => ({ meta: [{ title: "Cupones | Admin Florería Miraflores" }] }),
  component: CuponesAdminPage,
});

type FiltroCupon = "todos" | "activos" | "inactivos" | "vencidos" | "agotados";

interface FormState {
  codigo: string;
  descripcion: string;
  tipo: CuponTipo;
  valor: string;
  monto_minimo: string;
  descuento_maximo: string;
  usos_maximos: string;
  usos_por_cliente: string;
  fecha_inicio: string;
  fecha_fin: string;
  categoria_ids: string[];
  producto_ids: string[] | null;
  activo: boolean;
}

const EMPTY_FORM: FormState = {
  codigo: "",
  descripcion: "",
  tipo: "porcentaje",
  valor: "10",
  monto_minimo: "0",
  descuento_maximo: "",
  usos_maximos: "",
  usos_por_cliente: "",
  fecha_inicio: "",
  fecha_fin: "",
  categoria_ids: [],
  producto_ids: null,
  activo: true,
};

function rowToForm(c: CuponRow): FormState {
  return {
    codigo: c.codigo,
    descripcion: c.descripcion ?? "",
    tipo: c.tipo,
    valor: String(c.valor ?? 0),
    monto_minimo: String(c.monto_minimo ?? 0),
    descuento_maximo: c.descuento_maximo != null ? String(c.descuento_maximo) : "",
    usos_maximos: c.usos_maximos != null ? String(c.usos_maximos) : "",
    usos_por_cliente: c.usos_por_cliente != null ? String(c.usos_por_cliente) : "",
    fecha_inicio: c.fecha_inicio ?? "",
    fecha_fin: c.fecha_fin ?? "",
    categoria_ids: Array.isArray(c.categoria_ids) ? c.categoria_ids : [],
    producto_ids:
      Array.isArray(c.producto_ids) && c.producto_ids.length > 0 ? c.producto_ids : null,
    activo: c.activo,
  };
}

const TIPO_LABEL: Record<CuponTipo, string> = {
  porcentaje: "Porcentaje (%)",
  monto_fijo: "Monto fijo (S/)",
  delivery_gratis: "Delivery gratis",
};

function hoyLimaISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
}

function formatFechaEs(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function getEstadoCupon(
  c: CuponRow,
  hoyLima: string,
): { key: FiltroCupon; label: string; badgeClass: string } {
  if (!c.activo) {
    return {
      key: "inactivos",
      label: "Inactivo",
      badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-300",
    };
  }
  if (c.usos_maximos != null && c.usos_actuales >= c.usos_maximos) {
    return {
      key: "agotados",
      label: "Agotado",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (c.fecha_fin && hoyLima > c.fecha_fin) {
    return {
      key: "vencidos",
      label: "Vencido",
      badgeClass: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (c.fecha_inicio && hoyLima < c.fecha_inicio) {
    return {
      key: "activos",
      label: "Programado",
      badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  return {
    key: "activos",
    label: "Activo",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  };
}

function formatCuponError(err: unknown, code: string): string {
  const codeErr = (err as { code?: string } | null)?.code;
  if (codeErr === "23505") return `Ya existe un cupón con el código "${code}".`;
  if (codeErr === "23514") return "Uno de los valores ingresados está fuera del rango permitido.";
  if (codeErr === "22P02") return "Verifica que todos los campos numéricos tengan formato válido.";
  if (codeErr === "42501") return "No tienes permisos para modificar cupones.";
  return err instanceof Error ? err.message : "Error al guardar el cupón.";
}

function isoToLocalDate(iso: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function localDateToIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateDisplay(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d} / ${m} / ${y}`;
}

function CuponDatePicker({
  id,
  label,
  value,
  minIso,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  minIso?: string;
  onChange: (iso: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedDate = isoToLocalDate(value);
  const minDate = minIso ? isoToLocalDate(minIso) : undefined;

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label
          htmlFor={id}
          className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E]"
        >
          {label}
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="font-body text-[10px] uppercase tracking-wider text-[#9B4850] hover:underline cursor-pointer"
          >
            Limpiar
          </button>
        )}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            className="w-full h-10 px-3 border border-[#E8DDD0] bg-white hover:border-[#C4956A] font-body text-sm text-left flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className={value ? "text-[#2C2420]" : "text-[#8A7A6E]"}>
              {value ? formatDateDisplay(value) : "Sin fecha (opcional)"}
            </span>
            <CalendarIcon className="h-4 w-4 text-[#8A7A6E] shrink-0" strokeWidth={1.5} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          onClick={(e) => e.stopPropagation()}
          className="w-auto p-0 bg-white border border-[#E8DDD0] shadow-lg z-[70]"
        >
          <Calendar
            mode="single"
            locale={es}
            selected={selectedDate}
            defaultMonth={selectedDate ?? minDate ?? new Date()}
            disabled={minDate ? { before: minDate } : undefined}
            onSelect={(day) => {
              onChange(day ? localDateToIso(day) : "");
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function CuponesAdminPage() {
  const [cupones, setCupones] = useState<CuponRow[]>([]);
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroCupon>("todos");
  const [confirmDelete, setConfirmDelete] = useState<CuponRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);

  const hoyLima = useMemo(() => hoyLimaISO(), []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!modalOpen && !confirmDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDelete) setConfirmDelete(null);
        else if (modalOpen) setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, confirmDelete]);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, catsRes] = await Promise.all([
        getAdminCupones(),
        supabase.from("categorias").select("*").order("orden", { ascending: true }),
      ]);
      setCupones(rows);
      setCategorias((catsRes.data as CategoriaRow[] | null) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar cupones");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cuponesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return cupones.filter((c) => {
      if (filtro !== "todos" && getEstadoCupon(c, hoyLima).key !== filtro) return false;
      if (!q) return true;
      return c.codigo.toLowerCase().includes(q) || (c.descripcion ?? "").toLowerCase().includes(q);
    });
  }, [cupones, filtro, busqueda, hoyLima]);

  function openCreate() {
    setEditId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(c: CuponRow) {
    setEditId(c.id);
    setForm(rowToForm(c));
    setError(null);
    setModalOpen(true);
  }

  function toggleCategoria(id: string) {
    setForm((prev) => ({
      ...prev,
      categoria_ids: prev.categoria_ids.includes(id)
        ? prev.categoria_ids.filter((item) => item !== id)
        : [...prev.categoria_ids, id],
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const code = form.codigo.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
      setError(
        "El código debe tener entre 3 y 32 caracteres sin espacios (solo letras, números, - o _).",
      );
      return;
    }

    const valorNum = form.tipo === "delivery_gratis" ? 0 : Number(form.valor);
    if (
      form.tipo === "porcentaje" &&
      (!Number.isFinite(valorNum) || valorNum <= 0 || valorNum > 100)
    ) {
      setError("El porcentaje de descuento debe estar entre 0.01 y 100.");
      return;
    }
    if (form.tipo === "monto_fijo" && (!Number.isFinite(valorNum) || valorNum <= 0)) {
      setError("El monto fijo debe ser mayor a 0.");
      return;
    }

    const montoMin = Number(form.monto_minimo || 0);
    if (!Number.isFinite(montoMin) || montoMin < 0) {
      setError("El monto mínimo no puede ser negativo.");
      return;
    }

    let descMax: number | null = null;
    if (form.tipo === "porcentaje" && form.descuento_maximo.trim()) {
      descMax = Number(form.descuento_maximo);
      if (!Number.isFinite(descMax) || descMax <= 0) {
        setError("El tope máximo de descuento debe ser mayor a 0.");
        return;
      }
    }

    let usosMax: number | null = null;
    if (form.usos_maximos.trim()) {
      usosMax = Number(form.usos_maximos);
      if (!Number.isInteger(usosMax) || usosMax < 1) {
        setError("Los usos máximos totales deben ser un número entero mayor o igual a 1.");
        return;
      }
    }

    let usosCliente: number | null = null;
    if (form.usos_por_cliente.trim()) {
      usosCliente = Number(form.usos_por_cliente);
      if (!Number.isInteger(usosCliente) || usosCliente < 1) {
        setError("Los usos por cliente deben ser un número entero mayor o igual a 1.");
        return;
      }
    }

    if (form.fecha_inicio && form.fecha_fin && form.fecha_fin < form.fecha_inicio) {
      setError("La fecha fin no puede ser anterior a la fecha de inicio.");
      return;
    }

    const payload: CuponInsert = {
      codigo: code,
      descripcion: form.descripcion.trim() || null,
      tipo: form.tipo,
      valor: valorNum,
      monto_minimo: montoMin,
      descuento_maximo: descMax,
      usos_maximos: usosMax,
      usos_por_cliente: usosCliente,
      fecha_inicio: form.fecha_inicio || null,
      fecha_fin: form.fecha_fin || null,
      categoria_ids: form.categoria_ids.length > 0 ? form.categoria_ids : null,
      producto_ids: form.producto_ids,
      activo: form.activo,
    };

    setSaving(true);
    try {
      if (editId) {
        await updateCupon(editId, payload);
        showNotice(`Cupón ${code} actualizado.`);
      } else {
        await createCupon(payload);
        showNotice(`Cupón ${code} creado.`);
      }
      setModalOpen(false);
      await cargar();
    } catch (err) {
      setError(formatCuponError(err, code));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActivo(c: CuponRow) {
    setError(null);
    try {
      await updateCupon(c.id, { activo: !c.activo });
      await cargar();
    } catch (e) {
      setError(formatCuponError(e, c.codigo));
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteCupon(confirmDelete.id);
      showNotice(`Cupón ${confirmDelete.codigo} eliminado.`);
      setConfirmDelete(null);
      await cargar();
    } catch (e) {
      setError(formatCuponError(e, confirmDelete.codigo));
    } finally {
      setDeleting(false);
    }
  }

  const FILTROS: { value: FiltroCupon; label: string }[] = [
    { value: "todos", label: "Todos" },
    { value: "activos", label: "Activos" },
    { value: "inactivos", label: "Inactivos" },
    { value: "vencidos", label: "Vencidos" },
    { value: "agotados", label: "Agotados" },
  ];

  return (
    <div className="min-h-screen bg-[#FDFAF6]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8DDD0] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <TicketPercent className="h-6 w-6 text-[#2C2420]" strokeWidth={1.5} />
              <h1 className="font-display text-3xl text-[#2C2420]">Cupones de Descuento</h1>
            </div>
            <p className="font-body text-sm text-[#8A7A6E] mt-1">
              Crea cupones por porcentaje, monto fijo o delivery gratis con límites de uso, vigencia
              en hora Lima y restricciones por categoría (incluye sus subcategorías).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const ok = downloadCsv(
                  "cupones",
                  CUPONES_CSV_HEADERS,
                  mapCuponesToCsvRows(cuponesFiltrados),
                );
                if (ok) showNotice(`Exportados ${cuponesFiltrados.length} cupón(es) a CSV.`);
              }}
              disabled={loading || cuponesFiltrados.length === 0}
              className="h-10 px-4 border border-[#E8DDD0] bg-white hover:border-[#C4956A] text-[#2C2420] font-body text-xs uppercase tracking-widest flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#C4956A]" /> Exportar CSV
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-5 bg-[#2C2420] text-white font-body text-xs uppercase tracking-widest hover:bg-[#2C2420]/85 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Nuevo cupón
            </button>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 bg-green-50 border border-green-200 font-body text-sm text-green-800">
            {notice}
          </div>
        )}
        {error && !modalOpen && !confirmDelete && (
          <div className="p-3.5 bg-red-50 border border-red-200 font-body text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Buscador y filtros */}
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="relative w-full lg:max-w-[260px]">
            <Search className="h-4 w-4 text-[#8A7A6E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por código o descripción..."
              className="w-full h-10 pl-9 pr-3 bg-white border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
            />
          </div>
          <div className="flex flex-wrap lg:flex-nowrap gap-1.5 shrink-0">
            {FILTROS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFiltro(f.value)}
                className={`px-3 py-1.5 text-xs font-body border rounded cursor-pointer transition-colors whitespace-nowrap ${
                  filtro === f.value
                    ? "bg-[#2C2420] text-white border-[#2C2420]"
                    : "bg-white text-[#5C4D42] border-[#E8DDD0] hover:border-[#C4956A]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Vista Escritorio (Tabla) */}
        <div className="hidden md:block bg-white border border-[#E8DDD0] overflow-x-auto">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8F5] border-b border-[#E8DDD0] font-body text-[11px] uppercase tracking-wider text-[#8A7A6E]">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Beneficio</th>
                <th className="px-4 py-3">Mínimo</th>
                <th className="px-4 py-3">Usos</th>
                <th className="px-4 py-3">Vigencia (Lima)</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDD0] font-body text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#8A7A6E]">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-[#C4956A]" />
                    Cargando cupones...
                  </td>
                </tr>
              ) : cuponesFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#8A7A6E]">
                    {cupones.length === 0
                      ? 'Aún no hay cupones creados. Haz clic en "Nuevo cupón" para crear el primero.'
                      : "No se encontraron cupones con ese filtro o búsqueda."}
                  </td>
                </tr>
              ) : (
                cuponesFiltrados.map((c) => {
                  const estado = getEstadoCupon(c, hoyLima);
                  return (
                    <tr key={c.id} className="hover:bg-[#FDFAF6]">
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-[#2C2420] bg-[#FAF8F5] border border-[#E8DDD0] px-2 py-0.5 rounded">
                          {c.codigo}
                        </span>
                        {c.descripcion && (
                          <p className="text-xs text-[#8A7A6E] mt-1">{c.descripcion}</p>
                        )}
                        {Array.isArray(c.producto_ids) && c.producto_ids.length > 0 && (
                          <p className="text-[11px] text-[#5C4D42] mt-0.5">
                            Restringido a {c.producto_ids.length} producto(s)
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#2C2420]">
                        {c.tipo === "porcentaje" && `${Number(c.valor)}% OFF`}
                        {c.tipo === "monto_fijo" && `S/ ${Number(c.valor).toFixed(2)} OFF`}
                        {c.tipo === "delivery_gratis" && "Delivery gratis"}
                        {c.descuento_maximo != null && (
                          <span className="block text-[11px] text-[#8A7A6E]">
                            Tope: S/ {Number(c.descuento_maximo).toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#5C4D42]">
                        S/ {Number(c.monto_minimo || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-[#5C4D42]">
                        {c.usos_actuales} / {c.usos_maximos ?? "∞"}
                        {c.usos_por_cliente != null && (
                          <span className="block text-[11px] text-[#8A7A6E]">
                            Máx. {c.usos_por_cliente}/cliente
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5C4D42]">
                        {c.fecha_inicio || c.fecha_fin
                          ? `${formatFechaEs(c.fecha_inicio)} → ${formatFechaEs(c.fecha_fin)}`
                          : "Sin límite"}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggleActivo(c)}
                          title="Clic para activar o desactivar"
                          className={`px-2.5 py-0.5 rounded-full text-xs font-medium border cursor-pointer ${estado.badgeClass}`}
                        >
                          {estado.label}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={`Editar ${c.codigo}`}
                            className="p-1.5 text-[#5C4D42] hover:text-[#C4956A] cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(c)}
                            aria-label={`Eliminar ${c.codigo}`}
                            className="p-1.5 text-[#5C4D42] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Vista Móvil (Tarjetas) */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="bg-white border border-[#E8DDD0] py-10 text-center text-[#8A7A6E]">
              <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-[#C4956A]" />
              Cargando cupones...
            </div>
          ) : cuponesFiltrados.length === 0 ? (
            <div className="bg-white border border-[#E8DDD0] p-6 text-center font-body text-sm text-[#8A7A6E]">
              {cupones.length === 0
                ? 'Aún no hay cupones creados. Toca "Nuevo cupón" para crear el primero.'
                : "No se encontraron cupones con ese filtro o búsqueda."}
            </div>
          ) : (
            cuponesFiltrados.map((c) => {
              const estado = getEstadoCupon(c, hoyLima);
              return (
                <div key={c.id} className="bg-white border border-[#E8DDD0] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-sm text-[#2C2420] bg-[#FAF8F5] border border-[#E8DDD0] px-2 py-0.5 rounded">
                        {c.codigo}
                      </span>
                      {c.descripcion && (
                        <p className="font-body text-xs text-[#8A7A6E] mt-1">{c.descripcion}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleActivo(c)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium border cursor-pointer shrink-0 ${estado.badgeClass}`}
                    >
                      {estado.label}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-body border-t border-[#F5EFE6] pt-2.5">
                    <div>
                      <span className="text-[#8A7A6E] block">Beneficio</span>
                      <span className="text-[#2C2420] font-medium">
                        {c.tipo === "porcentaje" && `${Number(c.valor)}% OFF`}
                        {c.tipo === "monto_fijo" && `S/ ${Number(c.valor).toFixed(2)} OFF`}
                        {c.tipo === "delivery_gratis" && "Delivery gratis"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A7A6E] block">Usos</span>
                      <span className="text-[#2C2420]">
                        {c.usos_actuales} / {c.usos_maximos ?? "∞"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A7A6E] block">Mínimo</span>
                      <span className="text-[#2C2420]">
                        S/ {Number(c.monto_minimo || 0).toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A7A6E] block">Vigencia</span>
                      <span className="text-[#2C2420]">
                        {c.fecha_inicio || c.fecha_fin
                          ? `${formatFechaEs(c.fecha_inicio)} → ${formatFechaEs(c.fecha_fin)}`
                          : "Sin límite"}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-2 border-t border-[#F5EFE6] pt-2.5">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="flex-1 h-9 border border-[#E8DDD0] font-body text-xs text-[#5C4D42] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(c)}
                      className="h-9 px-3 border border-[#E8DDD0] font-body text-xs text-red-600 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Crear / Editar */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white border border-[#E8DDD0] w-full max-w-xl my-auto p-6 space-y-5 shadow-xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8DDD0] pb-3">
              <h2 className="font-display text-2xl text-[#2C2420]">
                {editId ? "Editar cupón" : "Nuevo cupón"}
              </h2>
              <button
                type="button"
                aria-label="Cerrar modal"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#8A7A6E] hover:text-[#2C2420] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 font-body text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="cupon_form_codigo"
                    className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                  >
                    Código *
                  </label>
                  <input
                    id="cupon_form_codigo"
                    type="text"
                    value={form.codigo}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, codigo: e.target.value.toUpperCase() }))
                    }
                    placeholder="FLORES15"
                    className="w-full h-10 px-3 border border-[#E8DDD0] font-mono text-sm text-[#2C2420]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cupon_form_tipo"
                    className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                  >
                    Tipo de beneficio *
                  </label>
                  <select
                    id="cupon_form_tipo"
                    value={form.tipo}
                    onChange={(e) => {
                      const nextTipo = e.target.value as CuponTipo;
                      setForm((p) => ({
                        ...p,
                        tipo: nextTipo,
                        descuento_maximo: nextTipo === "porcentaje" ? p.descuento_maximo : "",
                        valor:
                          nextTipo === "delivery_gratis" ? "0" : p.valor === "0" ? "10" : p.valor,
                      }));
                    }}
                    className="w-full h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420]"
                  >
                    {(Object.keys(TIPO_LABEL) as CuponTipo[]).map((t) => (
                      <option key={t} value={t}>
                        {TIPO_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="cupon_form_descripcion"
                  className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                >
                  Descripción interna (opcional)
                </label>
                <input
                  id="cupon_form_descripcion"
                  type="text"
                  value={form.descripcion}
                  onChange={(e) => setForm((p) => ({ ...p, descripcion: e.target.value }))}
                  placeholder="Ej. Campaña San Valentín 15% OFF"
                  className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {form.tipo !== "delivery_gratis" && (
                  <div>
                    <label
                      htmlFor="cupon_form_valor"
                      className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                    >
                      {form.tipo === "porcentaje" ? "Porcentaje (%) *" : "Descuento (S/) *"}
                    </label>
                    <input
                      id="cupon_form_valor"
                      type="number"
                      min="0.01"
                      max={form.tipo === "porcentaje" ? "100" : undefined}
                      step="0.01"
                      value={form.valor}
                      onChange={(e) => setForm((p) => ({ ...p, valor: e.target.value }))}
                      className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                    />
                  </div>
                )}
                <div>
                  <label
                    htmlFor="cupon_form_monto_minimo"
                    className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                  >
                    Compra mínima (S/)
                  </label>
                  <input
                    id="cupon_form_monto_minimo"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.monto_minimo}
                    onChange={(e) => setForm((p) => ({ ...p, monto_minimo: e.target.value }))}
                    className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                  />
                  <p className="text-[10px] font-body text-[#8A7A6E] mt-1">
                    Se evalúa sobre el subtotal total del carrito.
                  </p>
                </div>
                {form.tipo === "porcentaje" && (
                  <div>
                    <label
                      htmlFor="cupon_form_tope"
                      className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                    >
                      Tope máx. (S/)
                    </label>
                    <input
                      id="cupon_form_tope"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={form.descuento_maximo}
                      onChange={(e) => setForm((p) => ({ ...p, descuento_maximo: e.target.value }))}
                      placeholder="Opcional"
                      className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="cupon_form_usos_maximos"
                    className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                  >
                    Usos máximos totales
                  </label>
                  <input
                    id="cupon_form_usos_maximos"
                    type="number"
                    min="1"
                    step="1"
                    value={form.usos_maximos}
                    onChange={(e) => setForm((p) => ({ ...p, usos_maximos: e.target.value }))}
                    placeholder="Ilimitado"
                    className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cupon_form_usos_cliente"
                    className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1"
                  >
                    Usos por cliente (email)
                  </label>
                  <input
                    id="cupon_form_usos_cliente"
                    type="number"
                    min="1"
                    step="1"
                    value={form.usos_por_cliente}
                    onChange={(e) => setForm((p) => ({ ...p, usos_por_cliente: e.target.value }))}
                    placeholder="Ilimitado"
                    className="w-full h-10 px-3 border border-[#E8DDD0] font-body text-sm text-[#2C2420]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <CuponDatePicker
                  id="cupon_form_fecha_inicio"
                  label="Válido desde (Lima)"
                  value={form.fecha_inicio}
                  onChange={(iso) => setForm((p) => ({ ...p, fecha_inicio: iso }))}
                />
                <CuponDatePicker
                  id="cupon_form_fecha_fin"
                  label="Válido hasta (inclusive)"
                  value={form.fecha_fin}
                  minIso={form.fecha_inicio || undefined}
                  onChange={(iso) => setForm((p) => ({ ...p, fecha_fin: iso }))}
                />
              </div>

              {form.producto_ids && form.producto_ids.length > 0 && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 font-body text-xs text-amber-900">
                  Este cupón tiene restricción específica por{" "}
                  <strong>{form.producto_ids.length} producto(s)</strong> (se preservará al
                  guardar).
                </div>
              )}

              {categorias.length > 0 && (
                <div>
                  <p className="font-body text-xs uppercase tracking-widest text-[#8A7A6E] mb-1.5">
                    Restringir a categorías (vacío = todo el catálogo; incluye subcategorías)
                  </p>
                  <div className="max-h-32 overflow-y-auto border border-[#E8DDD0] p-2.5 flex flex-wrap gap-1.5 bg-[#FDFAF6]">
                    {categorias
                      .filter((cat) => !cat.parent_id)
                      .map((cat) => {
                        const selected = form.categoria_ids.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleCategoria(cat.id)}
                            className={`px-2.5 py-1 text-xs font-body border rounded cursor-pointer ${
                              selected
                                ? "bg-[#2C2420] text-white border-[#2C2420]"
                                : "bg-white text-[#5C4D42] border-[#E8DDD0]"
                            }`}
                          >
                            {cat.nombre}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.activo}
                  onChange={(e) => setForm((p) => ({ ...p, activo: e.target.checked }))}
                  className="h-4 w-4 accent-[#2C2420]"
                />
                <span className="font-body text-sm text-[#2C2420]">Cupón activo</span>
              </label>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#E8DDD0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 px-5 border border-[#E8DDD0] font-body text-xs uppercase tracking-wider text-[#5C4D42] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-6 bg-[#2C2420] text-white font-body text-xs uppercase tracking-widest flex items-center gap-2 hover:bg-[#2C2420]/85 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Guardar cupón
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmación Eliminar */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="bg-white border border-[#E8DDD0] w-full max-w-sm p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-xl text-[#2C2420]">Eliminar cupón</h3>
                <p className="font-body text-sm text-[#5C4D42] mt-1">
                  ¿Eliminar definitivamente el cupón{" "}
                  <span className="font-mono font-semibold text-[#2C2420]">
                    {confirmDelete.codigo}
                  </span>
                  ? Los pedidos ya registrados conservarán su histórico.
                </p>
              </div>
            </div>
            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 font-body text-xs text-red-700">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
                className="h-9 px-4 border border-[#E8DDD0] font-body text-xs text-[#5C4D42] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="h-9 px-4 bg-red-600 text-white font-body text-xs flex items-center gap-1.5 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
