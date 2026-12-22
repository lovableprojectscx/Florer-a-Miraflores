import { useState, useEffect, useCallback, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import {
  Plus,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  X,
  ImageOff,
  Loader2,
  ToggleLeft,
  ToggleRight,
  Upload,
  Check,
  AlertCircle,
  FileImage,
  Search,
  Filter,
  ExternalLink,
  Eye,
  List,
  Bold,
  Download,
  Sparkles,
} from "lucide-react";
import {
  downloadCsv,
  mapProductosToCsvRows,
  PRODUCTOS_CON_IMAGENES_CSV_HEADERS,
  PRODUCTOS_CSV_HEADERS,
} from "@/lib/csv-export";
import { supabase } from "@/lib/supabase";
import { ensureAdminSession } from "@/lib/admin-auth";
import type {
  ProductoRow,
  ProductoTag,
  ProductoVariante,
  CategoriaRow,
  TagRow,
} from "@/types/database";
import { generarSkuSugerido, generarSkusFaltantes } from "@/lib/producto-pricing";
import { subirImagenConMiniaturas, eliminarImagenConMiniaturas } from "@/lib/image-optimizer";
import { imagenUrl, onImageThumbError } from "@/lib/image-utils";
import { findTagByClave, resolverClavesTag } from "@/lib/tag-utils";
import { armarOpcionesCategoriaSelect } from "@/lib/categorias-utils";
import { slugify, getProductoSlug, formatProductMarkdown } from "@/lib/utils";
import { fetchAllRows, invalidateProductCache, invalidateCategoryCache } from "@/lib/queries";

export const Route = createFileRoute("/admin/productos")({
  head: () => ({ meta: [{ title: "Productos | Admin Florería Miraflores" }] }),
  component: ProductosPage,
});

// --- Constantes ---

const MAX_IMAGENES = 2;
const ACCEPTED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const BUCKET = "productos";

// --- Tipos internos ---

type SortField = "nombre" | "precio" | "created_at" | "orden";
type SortDir = "asc" | "desc";

interface FormState {
  nombre: string;
  sku: string;
  precio: string;
  precio_oferta: string;
  delivery_gratis: boolean;
  stock_ilimitado: boolean;
  stock: string;
  variantes: ProductoVariante[];
  descripcion: string;
  categoria_id: string;
  tags: ProductoTag[];
  activo: boolean;
  imagenes: string[];
  orden: number;
}

const EMPTY_FORM: FormState = {
  nombre: "",
  sku: "",
  precio: "",
  precio_oferta: "",
  delivery_gratis: false,
  stock_ilimitado: true,
  stock: "",
  variantes: [],
  descripcion: "",
  categoria_id: "",
  tags: [],
  activo: true,
  imagenes: [],
  orden: 0,
};

// --- Helpers ---

function buildFormFromProducto(p: ProductoRow): FormState {
  const tieneStockLimitado = p.stock !== null && p.stock !== undefined;
  return {
    nombre: p.nombre,
    sku: p.sku ?? "",
    precio: String(p.precio),
    precio_oferta: p.precio_oferta != null ? String(p.precio_oferta) : "",
    delivery_gratis: Boolean(p.delivery_gratis),
    stock_ilimitado: !tieneStockLimitado,
    stock: tieneStockLimitado ? String(p.stock) : "",
    variantes: Array.isArray(p.variantes) ? p.variantes : [],
    descripcion: p.descripcion ?? "",
    categoria_id: p.categoria_id ?? "",
    tags: p.tags ?? [],
    activo: p.activo,
    imagenes: p.imagenes.slice(0, MAX_IMAGENES),
    orden: typeof p.orden === "number" ? p.orden : 0,
  };
}

async function subirImagen(file: File): Promise<string> {
  return subirImagenConMiniaturas(file, BUCKET, 2048);
}

async function eliminarImagenStorage(url: string) {
  return eliminarImagenConMiniaturas(url, BUCKET);
}

// --- Skeleton ---

function TableSkeleton() {
  return (
    <>
      {[1, 2, 3, 4, 5].map((n) => (
        <tr key={n} className="border-b border-[#E8DDD0] animate-pulse">
          <td className="px-4 py-3">
            <div className="w-12 h-12 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-40 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-20 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-32 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-5 w-16 bg-[#F5EFE6] rounded-full" />
          </td>
          <td className="px-4 py-3">
            <div className="h-6 w-10 bg-[#F5EFE6] rounded-full" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-20 bg-[#F5EFE6] rounded" />
          </td>
        </tr>
      ))}
    </>
  );
}

// --- Formulario ---

interface ProductoFormProps {
  initial: FormState;
  categorias: CategoriaRow[];
  tags: TagRow[];
  saving: boolean;
  onClose: () => void;
  onSave: (form: FormState) => Promise<void>;
  titulo: string;
  productoId?: string;
}

function ProductoForm({
  initial,
  categorias,
  tags,
  saving,
  onClose,
  onSave,
  titulo,
  productoId,
}: ProductoFormProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [borradorPendiente, setBorradorPendiente] = useState<FormState | null>(null);
  const fileRef0 = useRef<HTMLInputElement>(null);
  const fileRef1 = useRef<HTMLInputElement>(null);
  const fileRefs = [fileRef0, fileRef1];
  const [tabDescripcion, setTabDescripcion] = useState<"escribir" | "preview">("escribir");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function insertarViñeta() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = form.descripcion;
    const prefix = start === 0 || text[start - 1] === "\n" ? "- " : "\n- ";
    const newText = text.substring(0, start) + prefix + text.substring(end);
    setField("descripcion", newText);
    setTimeout(() => {
      textarea.focus();
      const nextPos = start + prefix.length;
      textarea.setSelectionRange(nextPos, nextPos);
    }, 0);
  }

  function insertarNegrita() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = form.descripcion;
    const selected = text.substring(start, end) || "texto";
    const newText = text.substring(0, start) + `**${selected}**` + text.substring(end);
    setField("descripcion", newText);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + 2, start + 2 + selected.length);
    }, 0);
  }

  const draftKey = productoId ? `admin_prod_draft_${productoId}` : undefined;

  // Comprobar si existe un borrador guardado en localStorage en este navegador
  useEffect(() => {
    if (!draftKey) return;
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed: FormState = JSON.parse(saved);
        if (
          parsed.descripcion !== initial.descripcion ||
          parsed.nombre !== initial.nombre ||
          parsed.precio !== initial.precio
        ) {
          setBorradorPendiente(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [draftKey, initial]);

  // Auto-guardado en localStorage en tiempo real mientras el usuario escribe
  useEffect(() => {
    if (!draftKey) return;
    try {
      if (
        form.descripcion !== initial.descripcion ||
        form.nombre !== initial.nombre ||
        form.precio !== initial.precio
      ) {
        localStorage.setItem(draftKey, JSON.stringify(form));
      }
    } catch {
      // ignore
    }
  }, [form, draftKey, initial]);

  function restaurarBorrador() {
    if (borradorPendiente) {
      setForm(borradorPendiente);
      setBorradorPendiente(null);
    }
  }

  function descartarBorrador() {
    if (draftKey) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
    }
    setBorradorPendiente(null);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function isTagSelected(clave: string): boolean {
    if (form.tags.includes(clave)) return true;
    const equivalentes = resolverClavesTag(clave);
    return form.tags.some((t) => equivalentes.includes(t));
  }

  function toggleTag(tag: ProductoTag) {
    const active = isTagSelected(tag);
    setForm((prev) => ({
      ...prev,
      tags: active ? [] : [tag],
    }));
  }

  async function handleFileChange(idx: number, file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadError("Solo se aceptan imagenes JPG, PNG o WebP.");
      return;
    }
    setUploading(idx);
    try {
      const url = await subirImagen(file);
      setForm((prev) => {
        const imgs = [...prev.imagenes];
        imgs[idx] = url;
        return { ...prev, imagenes: imgs.filter(Boolean) };
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Error al subir la imagen.");
    } finally {
      setUploading(null);
      const ref = fileRefs[idx];
      if (ref?.current) ref.current.value = "";
    }
  }

  async function handleRemoveImagen(idx: number) {
    const url = form.imagenes[idx];
    setForm((prev) => {
      const imgs = prev.imagenes.filter((_, i) => i !== idx);
      return { ...prev, imagenes: imgs };
    });
    if (url) void eliminarImagenStorage(url);
  }

  function validate(): boolean {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.nombre.trim()) errs.nombre = "El nombre es requerido.";
    const precioNum = parseFloat(form.precio);
    if (!form.precio || isNaN(precioNum) || precioNum <= 0)
      errs.precio = "Ingresa un precio valido mayor a 0.";
    if (form.precio_oferta.trim()) {
      const ofertaNum = parseFloat(form.precio_oferta);
      if (isNaN(ofertaNum) || ofertaNum <= 0) {
        errs.precio_oferta = "El precio oferta debe ser mayor a 0.";
      } else if (!isNaN(precioNum) && ofertaNum >= precioNum) {
        errs.precio_oferta = "El precio oferta debe ser menor al precio regular.";
      }
    }
    if (!form.stock_ilimitado) {
      const stockNum = Number(form.stock);
      if (
        form.stock.trim() === "" ||
        !Number.isInteger(stockNum) ||
        stockNum < 0 ||
        stockNum > 99999
      ) {
        errs.stock = "Ingresa una cantidad entera válida (0 o mayor).";
      }
    }
    if (!form.categoria_id) errs.categoria_id = "Selecciona una categoria.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: React.FormEvent | React.MouseEvent) {
    e.preventDefault();
    if (!validate()) return;
    try {
      await onSave(form);
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  const slots = Array.from({ length: MAX_IMAGENES }, (_, i) => form.imagenes[i] ?? "");
  const imagenesFull = form.imagenes.filter(Boolean).length >= MAX_IMAGENES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E8DDD0] flex-shrink-0">
          <h2 className="font-display text-2xl text-[#2C2420]">{titulo}</h2>
          <button
            onClick={onClose}
            className="text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
          {/* Alerta de borrador recuperable */}
          {borradorPendiente && (
            <div className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fade-in">
              <div>
                <p className="font-medium">Se encontró un borrador guardado en este navegador.</p>
                <p className="text-[11px] text-amber-700">
                  ¿Deseas restaurar el texto que estabas escribiendo previamente?
                </p>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                <button
                  type="button"
                  onClick={restaurarBorrador}
                  className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded text-xs transition-colors"
                >
                  Restaurar borrador
                </button>
                <button
                  type="button"
                  onClick={descartarBorrador}
                  className="px-2 py-1 text-amber-800 hover:text-amber-950 text-xs transition-colors"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          {/* Nombre */}
          <div>
            <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
              Nombre *
            </label>
            <input
              type="text"
              value={form.nombre}
              onChange={(e) => setField("nombre", e.target.value)}
              placeholder="Ej: Velvet Box Romantico"
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            />
            {errors.nombre && (
              <p className="mt-1 font-body text-xs text-red-500">{errors.nombre}</p>
            )}
          </div>

          {/* Precio, Precio Oferta y SKU */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Precio regular (S/) *
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.precio}
                onChange={(e) => setField("precio", e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
              />
              {errors.precio && (
                <p className="mt-1 font-body text-xs text-red-500">{errors.precio}</p>
              )}
            </div>

            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Precio oferta (S/)
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.precio_oferta}
                onChange={(e) => setField("precio_oferta", e.target.value)}
                placeholder="Opcional"
                className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
              />
              {errors.precio_oferta ? (
                <p className="mt-1 font-body text-xs text-red-500">{errors.precio_oferta}</p>
              ) : (
                form.precio_oferta &&
                Number(form.precio_oferta) > 0 &&
                Number(form.precio) > Number(form.precio_oferta) && (
                  <p className="mt-1 font-body text-[11px] text-emerald-700 font-medium">
                    -
                    {Math.round(
                      ((Number(form.precio) - Number(form.precio_oferta)) / Number(form.precio)) *
                        100,
                    )}
                    % de descuento
                  </p>
                )
              )}
            </div>

            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Código SKU
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setField("sku", e.target.value.toUpperCase())}
                  placeholder="FM-RAMO-101"
                  className="flex-1 min-w-0 h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-mono text-xs text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setField("sku", generarSkuSugerido(form.nombre))}
                  className="px-2.5 h-10 border border-[#E8DDD0] bg-white text-[10px] font-body uppercase tracking-wider text-[#5C4D42] hover:border-[#2C2420] cursor-pointer"
                  title="Generar SKU sugerido"
                >
                  Auto
                </button>
              </div>
            </div>
          </div>

          {/* Delivery gratis */}
          <label className="flex items-center gap-3 p-3 bg-[#FAF8F5] border border-[#E8DDD0] rounded cursor-pointer">
            <input
              type="checkbox"
              checked={form.delivery_gratis}
              onChange={(e) => setField("delivery_gratis", e.target.checked)}
              className="h-4 w-4 accent-[#2C2420] cursor-pointer"
            />
            <span className="font-body text-xs sm:text-sm text-[#2C2420]">
              <strong>Delivery gratis en este producto</strong>{" "}
              <span className="text-[#8A7A6E]">(envío S/ 0.00 en checkout)</span>
            </span>
          </label>

          {/* Control de stock / inventario */}
          <div className="p-3.5 bg-[#FAF8F5] border border-[#E8DDD0] rounded space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.stock_ilimitado}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setField("stock_ilimitado", checked);
                  if (!checked && form.stock.trim() === "") {
                    setField("stock", "10");
                  }
                }}
                className="h-4 w-4 accent-[#2C2420] cursor-pointer"
              />
              <span className="font-body text-xs sm:text-sm text-[#2C2420]">
                <strong>Stock ilimitado (bajo pedido)</strong>{" "}
                <span className="text-[#8A7A6E]">
                  — ideal para arreglos florales que siempre se arman al momento
                </span>
              </span>
            </label>

            {!form.stock_ilimitado && (
              <div className="pl-7 space-y-1.5">
                <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Cantidad disponible en stock *
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    step={1}
                    value={form.stock}
                    onChange={(e) => setField("stock", e.target.value)}
                    placeholder="Ej: 10"
                    className="w-36 h-10 px-3 bg-white border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
                  />
                  <span className="font-body text-[11px] text-[#8A7A6E]">
                    Se descuenta automáticamente con cada venta. En <strong>0</strong> se muestra
                    como <strong>Agotado</strong> en tienda.
                  </span>
                </div>
                {errors.stock && <p className="font-body text-xs text-red-600">{errors.stock}</p>}
              </div>
            )}
          </div>

          {/* Variantes editables */}
          <div className="p-3.5 bg-[#FAF8F5] border border-[#E8DDD0] rounded space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Variantes editables (opcional)
                </p>
                <p className="font-body text-[11px] text-[#8A7A6E]">
                  Ej. Estándar / Deluxe / Premium, color o cantidad de flores con su propio precio y
                  SKU.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setField("variantes", [
                    ...form.variantes,
                    {
                      id: `var-${Date.now()}-${form.variantes.length + 1}`,
                      nombre: "",
                      precio: Number(form.precio) || 0,
                      sku: "",
                      activo: true,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E8DDD0] text-[11px] font-body uppercase tracking-wider text-[#2C2420] hover:border-[#2C2420] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Añadir
              </button>
            </div>

            {form.variantes.map((v, idx) => (
              <div
                key={v.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 bg-white border border-[#E8DDD0] rounded items-center"
              >
                <input
                  type="text"
                  value={v.nombre}
                  onChange={(e) =>
                    setField(
                      "variantes",
                      form.variantes.map((item, i) =>
                        i === idx ? { ...item, nombre: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Ej. Deluxe (24 rosas)"
                  className="sm:col-span-5 h-9 px-2.5 border border-[#E8DDD0] font-body text-xs text-[#2C2420]"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={v.precio || ""}
                  onChange={(e) =>
                    setField(
                      "variantes",
                      form.variantes.map((item, i) =>
                        i === idx ? { ...item, precio: Number(e.target.value) || 0 } : item,
                      ),
                    )
                  }
                  placeholder="Precio S/"
                  className="sm:col-span-3 h-9 px-2.5 border border-[#E8DDD0] font-body text-xs text-[#2C2420]"
                />
                <input
                  type="text"
                  value={v.sku ?? ""}
                  onChange={(e) =>
                    setField(
                      "variantes",
                      form.variantes.map((item, i) =>
                        i === idx ? { ...item, sku: e.target.value.toUpperCase() } : item,
                      ),
                    )
                  }
                  placeholder="SKU var."
                  className="sm:col-span-3 h-9 px-2.5 border border-[#E8DDD0] font-mono text-[11px] text-[#2C2420]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setField(
                      "variantes",
                      form.variantes.filter((_, i) => i !== idx),
                    )
                  }
                  aria-label="Eliminar variante"
                  className="sm:col-span-1 p-1.5 text-[#8A7A6E] hover:text-red-600 cursor-pointer flex justify-center"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Descripcion con soporte Markdown y Vista Previa */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Descripción
              </label>

              {/* Selector de modo Escribir / Vista previa */}
              <div className="flex items-center gap-1 bg-[#F5EFEB] p-0.5 rounded text-xs">
                <button
                  type="button"
                  onClick={() => setTabDescripcion("escribir")}
                  className={`px-2.5 py-1 rounded text-xs font-body transition-colors cursor-pointer flex items-center gap-1 ${
                    tabDescripcion === "escribir"
                      ? "bg-white text-[#2C2420] font-medium shadow-xs"
                      : "text-[#8A7A6E] hover:text-[#2C2420]"
                  }`}
                >
                  <Pencil className="w-3 h-3" />
                  Escribir
                </button>
                <button
                  type="button"
                  onClick={() => setTabDescripcion("preview")}
                  className={`px-2.5 py-1 rounded text-xs font-body transition-colors cursor-pointer flex items-center gap-1 ${
                    tabDescripcion === "preview"
                      ? "bg-white text-[#2C2420] font-medium shadow-xs"
                      : "text-[#8A7A6E] hover:text-[#2C2420]"
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  Vista previa
                </button>
              </div>
            </div>

            {tabDescripcion === "escribir" ? (
              <div className="space-y-1.5">
                {/* Barra de herramientas rápida */}
                <div className="flex items-center gap-2 pb-1 text-xs">
                  <button
                    type="button"
                    onClick={insertarViñeta}
                    title="Insertar viñeta / item de lista"
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FAF8F5] border border-[#E8DDD0] hover:border-[#C4956A] text-[#2C2420] rounded text-xs transition-colors cursor-pointer"
                  >
                    <List className="w-3 h-3 text-[#C4956A]" />
                    <span>+ Viñeta</span>
                  </button>
                  <button
                    type="button"
                    onClick={insertarNegrita}
                    title="Texto en negrita"
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FAF8F5] border border-[#E8DDD0] hover:border-[#C4956A] text-[#2C2420] rounded text-xs transition-colors cursor-pointer"
                  >
                    <Bold className="w-3 h-3 text-[#C4956A]" />
                    <span>Negrita</span>
                  </button>
                  <span className="text-[11px] text-[#8A7A6E] hidden sm:inline ml-auto">
                    Tip: doble Enter = párrafo separado
                  </span>
                </div>

                <textarea
                  ref={textareaRef}
                  rows={6}
                  value={form.descripcion}
                  onChange={(e) => setField("descripcion", e.target.value)}
                  placeholder="Ejemplo:&#10;Hermoso arreglo de 24 rosas rojas seleccionadas.&#10;&#10;- 24 rosas rojas importadas&#10;- Peluche tierno de 20cm&#10;- Follaje y flores de complemento&#10;- Tarjeta para dedicatoria&#10;&#10;**Envíos:** Delivery en Lima Metropolitana."
                  className="w-full px-3 py-2 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors resize-y min-h-[140px] leading-relaxed"
                />
              </div>
            ) : (
              <div className="w-full min-h-[140px] p-3.5 bg-[#FAF8F5] border border-[#E8DDD0] rounded font-body text-sm text-[#2C2420]/85 leading-relaxed overflow-y-auto">
                {form.descripcion && form.descripcion.trim() ? (
                  <ReactMarkdown
                    components={{
                      p: ({ children }) => (
                        <p className="mb-2.5 last:mb-0 leading-relaxed">{children}</p>
                      ),
                      ul: ({ children }) => (
                        <ul className="list-disc pl-5 space-y-1 my-2 marker:text-[#C4956A]">
                          {children}
                        </ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="list-decimal pl-5 space-y-1 my-2 marker:text-[#C4956A]">
                          {children}
                        </ol>
                      ),
                      li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
                      strong: ({ children }) => (
                        <strong className="font-semibold text-[#2C2420]">{children}</strong>
                      ),
                      em: ({ children }) => <em className="italic text-[#5C5046]">{children}</em>,
                    }}
                  >
                    {formatProductMarkdown(form.descripcion)}
                  </ReactMarkdown>
                ) : (
                  <p className="text-xs text-[#8A7A6E] italic">
                    (No hay descripción escrita aún. Cambia a "Escribir" para redactarla).
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Categoria */}
          <div>
            <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
              Categoria *
            </label>
            <select
              value={form.categoria_id}
              onChange={(e) => setField("categoria_id", e.target.value)}
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            >
              <option value="">Seleccionar categoria...</option>
              {armarOpcionesCategoriaSelect(categorias).map((grupo) => (
                <optgroup key={grupo.groupLabel} label={grupo.groupLabel}>
                  {grupo.options.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {errors.categoria_id && (
              <p className="mt-1 font-body text-xs text-red-500">{errors.categoria_id}</p>
            )}
          </div>

          {/* Tags */}
          <div>
            <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2">
              Tags
            </label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const active = isTagSelected(tag.clave);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.clave)}
                    className={`px-3 py-1.5 text-[10px] tracking-widest uppercase font-body font-medium transition-colors border ${active ? "bg-[#2C2420] text-white border-[#2C2420]" : "bg-white text-[#8A7A6E] border-[#E8DDD0] hover:border-[#C4956A]"}`}
                  >
                    {tag.nombre}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 font-body text-[10px] text-[#8A7A6E]">
              Selecciona como máximo 1 tag para evitar que el producto se repita en varias secciones
              de la página de inicio.
            </p>
          </div>

          {/* Posición en catálogo / Orden */}
          <div className="bg-[#FAF8F5] border border-[#E8DDD0] p-3 rounded space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Posición en catálogo (Orden)
                </label>
                <p className="text-[11px] text-[#8A7A6E]/80">
                  Menor número = aparece primero en la tienda (0 = primera posición).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setField("orden", 0)}
                className="px-2.5 py-1 text-xs font-body font-medium bg-[#2C2420] text-white hover:bg-[#1A1A1A] rounded transition-colors flex items-center gap-1 shadow-xs"
                title="Pone el orden en 0 para que aparezca al inicio de la categoría"
              >
                ★ Destacar al inicio (#1)
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                value={form.orden}
                onChange={(e) => setField("orden", Math.max(0, parseInt(e.target.value) || 0))}
                className="w-24 h-9 px-3 bg-white border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
              />
              <span className="text-xs text-[#8A7A6E]">
                {form.orden === 0
                  ? "✓ Aparecerá en los primeros lugares de la categoría."
                  : `Posición actual asignada: ${form.orden}`}
              </span>
            </div>
          </div>

          {/* Activo */}
          <div className="flex items-center justify-between">
            <label className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
              Activo
            </label>
            <button
              type="button"
              onClick={() => setField("activo", !form.activo)}
              className="transition-colors"
            >
              {form.activo ? (
                <ToggleRight className="h-7 w-7 text-[#C4956A]" strokeWidth={1.5} />
              ) : (
                <ToggleLeft className="h-7 w-7 text-[#8A7A6E]" strokeWidth={1.5} />
              )}
            </button>
          </div>

          {/* Imagenes */}
          <div>
            <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2">
              Imagenes (maximo {MAX_IMAGENES})
            </label>
            <div className="grid grid-cols-2 gap-3">
              {slots.map((url, idx) => (
                <div key={idx}>
                  {url ? (
                    <div className="relative group aspect-square bg-[#F5EFE6] overflow-hidden">
                      <img
                        src={imagenUrl(url, 480)}
                        alt={`Imagen ${idx + 1}`}
                        onError={(e) => onImageThumbError(e, url)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveImagen(idx)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity bg-red-600 hover:bg-red-700 text-white p-1.5 rounded"
                          title="Eliminar imagen"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                      {idx === 0 && (
                        <span className="absolute bottom-1 left-1 bg-black/50 text-white font-body text-[9px] tracking-widest uppercase px-1.5 py-0.5">
                          Principal
                        </span>
                      )}
                    </div>
                  ) : (
                    <label
                      className={`flex flex-col items-center justify-center aspect-square border-2 border-dashed transition-colors ${imagenesFull ? "border-[#F0E8DE] bg-[#FDFAF6] opacity-40 cursor-not-allowed" : "border-[#E8DDD0] hover:border-[#C4956A] bg-[#FDFAF6] cursor-pointer"}`}
                    >
                      {uploading === idx ? (
                        <Loader2
                          className="h-6 w-6 text-[#C4956A] animate-spin"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <>
                          <Upload className="h-5 w-5 text-[#8A7A6E] mb-1.5" strokeWidth={1.5} />
                          <span className="font-body text-[10px] tracking-widest uppercase text-[#8A7A6E] text-center leading-tight px-2">
                            {idx === 0 ? "Imagen principal" : "Imagen 2"}
                          </span>
                          <span className="font-body text-[9px] text-[#C4956A]/70 mt-1">
                            JPG, PNG, WebP, 5MB
                          </span>
                        </>
                      )}
                      <input
                        ref={fileRefs[idx]}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        className="hidden"
                        disabled={imagenesFull || uploading !== null}
                        onChange={(e) => handleFileChange(idx, e.target.files?.[0])}
                      />
                    </label>
                  )}
                </div>
              ))}
            </div>
            {uploadError && (
              <p className="mt-2 font-body text-xs text-red-500 bg-red-50 border border-red-200 px-3 py-2">
                {uploadError}
              </p>
            )}
            <p className="mt-1.5 font-body text-[10px] text-[#8A7A6E]">
              La primera imagen es la principal. Haz hover sobre una imagen para eliminarla.
            </p>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E8DDD0] flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || uploading !== null}
            className="h-10 px-5 font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || uploading !== null}
            className="h-10 px-6 bg-[#2C2420] hover:bg-[#2C2420]/80 disabled:opacity-50 text-white text-[11px] tracking-widest uppercase font-body font-medium transition-colors flex items-center gap-2"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Modal de reautenticación para proteger el trabajo ante expiración de sesión ---

interface ReauthModalProps {
  onSuccess: () => void;
  onClose: () => void;
  defaultEmail?: string;
  itemNombre?: string;
}

function ReauthModal({ onSuccess, onClose, defaultEmail, itemNombre }: ReauthModalProps) {
  const [email, setEmail] = useState(defaultEmail || "pedidos@floreriamiraflores.com");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(
        ({ data: { session } }: { data: { session: { user?: { email?: string } } | null } }) => {
          if (session?.user?.email) {
            setEmail(session.user.email);
          }
        },
      );
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setError("Por favor, ingresa tu contraseña de administrador.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) throw authError;
      if (!data?.session) throw new Error("No se pudo iniciar sesión. Verifica tus credenciales.");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al iniciar sesión.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white border border-[#E8DDD0] w-full max-w-md p-6 sm:p-8 shadow-2xl relative">
        <button
          onClick={onClose}
          type="button"
          className="absolute top-4 right-4 text-[#8A7A6E] hover:text-[#2C2420] transition-colors p-1"
          aria-label="Cerrar modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-lg text-[#2C2420]">Sesión Expirada</h3>
            <p className="font-body text-xs text-[#8A7A6E]">
              {itemNombre
                ? `Tus cambios en "${itemNombre}" están protegidos.`
                : "Tus datos están protegidos."}
            </p>
          </div>
        </div>

        <p className="font-body text-xs text-[#2C2420]/80 mb-5 leading-relaxed bg-[#FDFAF6] p-3 border border-[#E8DDD0] rounded">
          Tu sesión cerró automáticamente por inactividad tras varios días. Ingresa tu contraseña
          para <strong>guardar tus cambios sin perder nada</strong>.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-body rounded flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block font-body text-[10px] tracking-widest uppercase text-[#8A7A6E] mb-1">
              Email Administrador
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
            />
          </div>

          <div>
            <label className="block font-body text-[10px] tracking-widest uppercase text-[#8A7A6E] mb-1">
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
              placeholder="••••••••"
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-10 px-4 font-body text-xs tracking-wider uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-10 px-5 bg-[#2C2420] hover:bg-[#2C2420]/80 disabled:opacity-50 text-white font-body text-xs tracking-widest uppercase transition-colors flex items-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Reconectar y Guardar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- Confirmacion de eliminacion ---

function ConfirmDelete({
  nombre,
  onConfirm,
  onCancel,
}: {
  nombre: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/40" onClick={onCancel} />
      <div className="relative bg-white w-full max-w-sm p-6 shadow-xl">
        <h3 className="font-display text-xl text-[#2C2420] mb-2">Eliminar producto?</h3>
        <p className="font-body text-sm text-[#8A7A6E] mb-6">
          Vas a eliminar <strong className="text-[#2C2420]">"{nombre}"</strong>. Esta accion no se
          puede deshacer.
        </p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            className="h-10 px-5 font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className="h-10 px-5 bg-red-600 hover:bg-red-700 text-white font-body text-xs tracking-widest uppercase transition-colors"
          >
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Cabecera de columna ordenable ---

function SortHeader({
  label,
  field,
  current,
  dir,
  onClick,
}: {
  label: string;
  field: SortField;
  current: SortField;
  dir: SortDir;
  onClick: (f: SortField) => void;
}) {
  const active = current === field;
  return (
    <button
      onClick={() => onClick(field)}
      className="flex items-center gap-1 font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors group"
    >
      {label}
      <span className="flex flex-col">
        <ChevronUp
          className={`h-2.5 w-2.5 -mb-0.5 ${active && dir === "asc" ? "text-[#C4956A]" : "text-[#E8DDD0] group-hover:text-[#8A7A6E]"}`}
        />
        <ChevronDown
          className={`h-2.5 w-2.5 ${active && dir === "desc" ? "text-[#C4956A]" : "text-[#E8DDD0] group-hover:text-[#8A7A6E]"}`}
        />
      </span>
    </button>
  );
}

// --- Importador en Lote ---

interface BulkImportModalProps {
  categorias: CategoriaRow[];
  onClose: () => void;
  onImportSuccess: () => Promise<void>;
}

interface BulkFileItem {
  id: string;
  file: File;
  status: "idle" | "optimizing" | "uploading" | "saving" | "completed" | "error";
  errorMsg?: string;
}

function BulkImportModal({ categorias, onClose, onImportSuccess }: BulkImportModalProps) {
  const [files, setFiles] = useState<BulkFileItem[]>([]);
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [categoriaDestinoId, setCategoriaDestinoId] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gruposCategoria = armarOpcionesCategoriaSelect(categorias);

  function addFiles(selectedFiles: FileList | null) {
    if (!selectedFiles) return;
    const newItems: BulkFileItem[] = [];
    for (let i = 0; i < selectedFiles.length; i++) {
      const f = selectedFiles[i];
      if (!ACCEPTED_TYPES.includes(f.type)) continue;

      const status: BulkFileItem["status"] = "idle";
      const errorMsg: string | undefined = undefined;

      newItems.push({
        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2)}`,
        file: f,
        status,
        errorMsg,
      });
    }
    setFiles((prev) => [...prev, ...newItems]);
  }

  async function startImport() {
    if (processing) return;
    setProcessing(true);

    const itemsToProcess = files.filter((f) => f.status === "idle");

    for (const item of itemsToProcess) {
      // 1 & 2. Optimizing & Uploading once cleanly to 2048px WebP + thumbs
      setFiles((prev) => prev.map((f) => (f.id === item.id ? { ...f, status: "uploading" } : f)));

      let publicUrl = "";
      try {
        publicUrl = await subirImagen(item.file);
      } catch (err) {
        console.error("Error al subir imagen:", err);
        const msg = err instanceof Error ? err.message : "Error al subir la imagen.";
        setFiles((prev) =>
          prev.map((f) => (f.id === item.id ? { ...f, status: "error", errorMsg: msg } : f)),
        );
        continue;
      }

      // 3. Saving
      setFiles((prev) => prev.map((f) => (f.id === item.id ? { ...f, status: "saving" } : f)));

      try {
        const cleanName =
          item.file.name.substring(0, item.file.name.lastIndexOf(".")) || item.file.name;

        const { error } = await supabase.from("productos").insert({
          nombre: `Borrador - ${cleanName}`,
          precio: 1.0,
          descripcion: null,
          categoria_id: categoriaDestinoId || null,
          tags: [],
          activo: false,
          imagenes: [publicUrl],
          orden: 0,
        });

        if (error) throw error;

        setFiles((prev) => prev.map((f) => (f.id === item.id ? { ...f, status: "completed" } : f)));
      } catch (err) {
        console.error("Error al guardar borrador:", err);
        const msg = err instanceof Error ? err.message : "Error de base de datos.";
        setFiles((prev) =>
          prev.map((f) => (f.id === item.id ? { ...f, status: "error", errorMsg: msg } : f)),
        );
      }
    }

    setProcessing(false);
    await onImportSuccess();
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (processing) return;
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (processing) return;
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files);
  };

  const removeFile = (id: string) => {
    if (processing) return;
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const clearQueue = () => {
    if (processing) return;
    setFiles([]);
  };

  const totalFiles = files.length;
  const completedCount = files.filter((f) => f.status === "completed").length;
  const errorCount = files.filter((f) => f.status === "error").length;
  const pendingCount = files.filter((f) => f.status === "idle").length;
  const processedCount = completedCount + errorCount;
  const progressPercent = totalFiles > 0 ? Math.round((processedCount / totalFiles) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={() => {
          if (!processing) onClose();
        }}
      />
      <div className="relative bg-white w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#E8DDD0] flex-shrink-0">
          <div>
            <h2 className="font-display text-2xl text-[#2C2420]">Importar imágenes en lote</h2>
            <p className="font-body text-xs text-[#8A7A6E] mt-1">
              Las imágenes se optimizarán a WebP y se crearán como borradores inactivos.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={processing}
            className="text-[#8A7A6E] hover:text-[#2C2420] transition-colors disabled:opacity-30"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 min-h-[300px] flex flex-col">
          <div className="bg-[#FDFAF6] border border-[#E8DDD0] p-3">
            <label className="block font-body text-[10px] tracking-widest uppercase text-[#8A7A6E] mb-1.5">
              Categoría destino (opcional — se guardan como borrador a S/ 1 para editar luego)
            </label>
            <select
              value={categoriaDestinoId}
              onChange={(e) => setCategoriaDestinoId(e.target.value)}
              disabled={processing}
              className="w-full h-9 px-3 bg-white border border-[#E8DDD0] font-body text-xs text-[#2C2420] outline-none focus:border-[#C4956A]"
            >
              <option value="">Sin categoría (asignar después)</option>
              {gruposCategoria.map((grupo) => (
                <optgroup key={grupo.groupLabel} label={grupo.groupLabel}>
                  {grupo.options.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          {totalFiles === 0 ? (
            /* Drag and Drop Zone */
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex-1 flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-10 cursor-pointer transition-all ${
                dragOver
                  ? "border-[#C4956A] bg-[#F5EFE6]"
                  : "border-[#E8DDD0] hover:border-[#C4956A] bg-[#FDFAF6]"
              }`}
            >
              <Upload
                className={`h-12 w-12 mb-4 transition-transform ${
                  dragOver ? "text-[#C4956A] scale-110" : "text-[#8A7A6E]"
                }`}
                strokeWidth={1}
              />
              <p className="font-display text-lg text-[#2C2420] text-center mb-1">
                Arrastra tus imágenes aquí
              </p>
              <p className="font-body text-sm text-[#8A7A6E] text-center mb-4">
                o haz clic para seleccionar desde tu computadora
              </p>
              <span className="font-body text-[10px] tracking-widest uppercase px-3 py-1 bg-[#F5EFE6] text-[#2C2420] rounded-full">
                JPG, PNG, WebP (Máx. 5MB cada una)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
          ) : (
            /* Files Queue */
            <div className="space-y-4 flex-1 flex flex-col">
              {/* Progress Summary */}
              {processing && (
                <div className="bg-[#FDFAF6] border border-[#E8DDD0] p-4 space-y-2">
                  <div className="flex justify-between items-center text-xs font-body tracking-wider uppercase text-[#8A7A6E]">
                    <span>Procesando cola...</span>
                    <span>
                      {processedCount} de {totalFiles} ({progressPercent}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#F5EFE6] overflow-hidden rounded-full">
                    <div
                      className="h-full bg-[#C4956A] transition-all duration-300 rounded-full"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Files list */}
              <div className="flex-1 overflow-y-auto max-h-[40vh] border border-[#E8DDD0] divide-y divide-[#E8DDD0] bg-[#FDFAF6]">
                {files.map((item) => {
                  const sizeMB = (item.file.size / (1024 * 1024)).toFixed(2);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-3 bg-white hover:bg-[#FDFAF6] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 bg-[#F5EFE6] overflow-hidden flex-shrink-0 flex items-center justify-center rounded">
                          {item.file.type.startsWith("image/") ? (
                            <img
                              src={URL.createObjectURL(item.file)}
                              alt={item.file.name}
                              className="w-full h-full object-cover"
                              onLoad={(e) => {
                                URL.revokeObjectURL((e.target as HTMLImageElement).src);
                              }}
                            />
                          ) : (
                            <FileImage className="h-5 w-5 text-[#8A7A6E]" strokeWidth={1.5} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className="font-body text-sm text-[#2C2420] font-medium truncate"
                            title={item.file.name}
                          >
                            {item.file.name}
                          </p>
                          <p className="font-body text-[11px] text-[#8A7A6E]">{sizeMB} MB</p>
                        </div>
                      </div>

                      {/* Status / Actions */}
                      <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                        {item.status === "idle" && (
                          <span className="font-body text-[10px] tracking-wider uppercase text-[#8A7A6E] px-2 py-0.5 bg-[#F5EFE6]">
                            Listo
                          </span>
                        )}
                        {item.status === "optimizing" && (
                          <span className="flex items-center gap-1.5 font-body text-[10px] tracking-wider uppercase text-[#C4956A] font-medium">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Optimizando
                          </span>
                        )}
                        {item.status === "uploading" && (
                          <span className="flex items-center gap-1.5 font-body text-[10px] tracking-wider uppercase text-[#C4956A] font-medium">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Subiendo
                          </span>
                        )}
                        {item.status === "saving" && (
                          <span className="flex items-center gap-1.5 font-body text-[10px] tracking-wider uppercase text-[#C4956A] font-medium">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Guardando
                          </span>
                        )}
                        {item.status === "completed" && (
                          <span className="flex items-center gap-1 font-body text-[10px] tracking-wider uppercase text-emerald-600 font-medium bg-emerald-50 px-2 py-0.5 border border-emerald-100 rounded-sm">
                            <Check className="h-3 w-3" />
                            Listo
                          </span>
                        )}
                        {item.status === "error" && (
                          <span
                            className="flex items-center gap-1 font-body text-[10px] tracking-wider uppercase text-red-600 font-medium bg-red-50 px-2 py-0.5 border border-red-100 rounded-sm"
                            title={item.errorMsg}
                          >
                            <AlertCircle className="h-3 w-3" />
                            Error
                          </span>
                        )}

                        {/* Delete button (only when idle or error and not processing) */}
                        {!processing && (item.status === "idle" || item.status === "error") && (
                          <button
                            type="button"
                            onClick={() => removeFile(item.id)}
                            className="p-1 text-[#8A7A6E] hover:text-red-500 transition-colors"
                            title="Eliminar de la cola"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Status footer inside body */}
              <div className="flex justify-between items-center text-xs font-body text-[#8A7A6E] bg-[#FDFAF6] p-3 border border-[#E8DDD0]">
                <div className="space-x-4">
                  <span>
                    Total: <strong>{totalFiles}</strong>
                  </span>
                  {completedCount > 0 && (
                    <span className="text-emerald-700">
                      Completados: <strong>{completedCount}</strong>
                    </span>
                  )}
                  {errorCount > 0 && (
                    <span className="text-red-600">
                      Errores: <strong>{errorCount}</strong>
                    </span>
                  )}
                </div>
                {!processing && pendingCount > 0 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="text-[#8A7A6E] hover:text-[#2C2420] transition-colors underline uppercase tracking-wider text-[10px] font-medium"
                  >
                    Vaciar cola
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E8DDD0] flex-shrink-0">
          {!processing ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-5 font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
              >
                {completedCount > 0 ? "Cerrar" : "Cancelar"}
              </button>
              {pendingCount > 0 && (
                <button
                  type="button"
                  onClick={startImport}
                  className="h-10 px-6 bg-[#2C2420] hover:bg-[#2C2420]/80 text-white text-[11px] tracking-widest uppercase font-body font-medium transition-colors flex items-center gap-2"
                >
                  <Upload className="h-4 w-4" strokeWidth={1.5} />
                  Comenzar importación ({pendingCount})
                </button>
              )}
            </>
          ) : (
            <div className="w-full text-center py-2">
              <p className="font-body text-xs tracking-wider uppercase text-[#C4956A] animate-pulse flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Importando imágenes... Por favor, no cierres esta ventana.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Pagina principal ---

interface ProductoConCategoria extends ProductoRow {
  categoria_nombre: string;
}

function ProductosPage() {
  const [productos, setProductos] = useState<ProductoConCategoria[]>([]);
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [tags, setTags] = useState<TagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortField, setSortField] = useState<SortField>("nombre");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [showCreate, setShowCreate] = useState(false);
  const [editando, setEditando] = useState<ProductoRow | null>(null);
  const [eliminando, setEliminando] = useState<ProductoRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [showBulkSku, setShowBulkSku] = useState(false);
  const [generatingSkus, setGeneratingSkus] = useState(false);
  const [bulkSkuProgress, setBulkSkuProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategoria, setFilterCategoria] = useState("todos");
  const [filterEstado, setFilterEstado] = useState("todos");
  const [filterTag, setFilterTag] = useState("todos");
  const [lastEditedId, setLastEditedId] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<React.ReactNode | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [showReauth, setShowReauth] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | { type: "edit"; form: FormState; productoId: string }
    | { type: "create"; form: FormState }
    | { type: "delete"; producto: ProductoRow }
    | { type: "toggle"; producto: ProductoConCategoria }
    | null
  >(null);

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    try {
      const { data: cats, error: catsError } = await supabase
        .from("categorias")
        .select("*")
        .order("nombre", { ascending: true });
      if (catsError) throw catsError;
      const todasCats = (cats ?? []) as CategoriaRow[];
      setCategorias(todasCats);

      const { data: dbTags, error: tagsError } = await supabase
        .from("tags")
        .select("*")
        .order("orden", { ascending: true });
      if (tagsError) throw tagsError;
      setTags((dbTags ?? []) as TagRow[]);

      const prods = await fetchAllRows<ProductoRow>(() =>
        supabase
          .from("productos")
          .select("*")
          .order("nombre", { ascending: true })
          .order("id", { ascending: true }),
      );

      // Auto-migración silenciosa de tags históricos en la base de datos
      const legacyTagProds = (prods ?? []).filter((p: ProductoRow) =>
        (p.tags as string[] | undefined)?.includes("flores_y_globos_para_sorprender"),
      );
      if (legacyTagProds.length > 0) {
        void Promise.all(
          legacyTagProds.map((p: ProductoRow) => {
            const nuevosTags = p.tags.map((t) =>
              t === "flores_y_globos_para_sorprender" ? "globos_para_enamorar" : t,
            );
            return supabase.from("productos").update({ tags: nuevosTags }).eq("id", p.id);
          }),
        );
      }

      const catById = new Map(todasCats.map((c) => [c.id, c]));
      const catMap = new Map(
        todasCats.map((c) => {
          const padre = c.parent_id ? catById.get(c.parent_id) : undefined;
          const base = padre ? `${padre.nombre} › ${c.nombre}` : c.nombre;
          const inactiva = !c.activo || (padre ? !padre.activo : false);
          return [c.id, `${base}${inactiva ? " (inactiva)" : ""}`];
        }),
      );
      const mapped: ProductoConCategoria[] = (prods ?? []).map((p: ProductoRow) => ({
        ...p,
        // Si el producto aún tiene el tag histórico en memoria, mostrarlo normalizado
        tags:
          p.tags?.map((t) =>
            t === "flores_y_globos_para_sorprender" ? "globos_para_enamorar" : t,
          ) ?? [],
        categoria_nombre: p.categoria_id
          ? (catMap.get(p.categoria_id) ?? "Sin categoria")
          : "Sin categoria",
      }));
      setProductos(mapped);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "created_at" ? "desc" : "asc");
    }
  }

  const filtered = productos.filter((producto) => {
    // 1. Buscador por nombre o código SKU (producto o variantes)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const nameClean = producto.nombre
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const qClean = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const skuMatch = (producto.sku ?? "").toLowerCase().includes(q);
      const slugMatch = (producto.slug ?? "").toLowerCase().includes(q);
      const varSkuMatch =
        Array.isArray(producto.variantes) &&
        producto.variantes.some((v) => (v.sku ?? "").toLowerCase().includes(q));
      if (!nameClean.includes(qClean) && !skuMatch && !slugMatch && !varSkuMatch) return false;
    }

    // 2. Filtro de Categoría
    if (filterCategoria !== "todos") {
      if (filterCategoria === "sin_categoria") {
        if (producto.categoria_id) return false;
      } else {
        if (producto.categoria_id !== filterCategoria) return false;
      }
    }

    // 3. Filtro de Estado
    if (filterEstado !== "todos") {
      if (filterEstado === "activos" && !producto.activo) return false;
      if (filterEstado === "inactivos" && producto.activo) return false;
      if (filterEstado === "precio_bajo" && Number(producto.precio) > 5) return false;
    }

    // 4. Filtro de Tags
    if (filterTag !== "todos") {
      if (filterTag === "sin_tags") {
        if (producto.tags && producto.tags.length > 0) return false;
      } else {
        const clavesEquivalentes = resolverClavesTag(filterTag);
        const hasMatch = producto.tags?.some((t) => clavesEquivalentes.includes(t));
        if (!hasMatch) return false;
      }
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortField === "nombre") cmp = a.nombre.localeCompare(b.nombre, "es");
    if (sortField === "precio") cmp = a.precio - b.precio;
    if (sortField === "orden") cmp = (a.orden ?? 0) - (b.orden ?? 0);
    if (sortField === "created_at") {
      const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
      cmp = dateA - dateB;
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  async function handleCreate(form: FormState) {
    setSaving(true);
    setErrorNotice(null);
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      setPendingAction({ type: "create", form });
      setShowReauth(true);
      setSaving(false);
      return;
    }
    const nombreProd = form.nombre.trim();
    try {
      const { data, error } = await supabase
        .from("productos")
        .insert({
          nombre: nombreProd,
          sku: form.sku.trim().toUpperCase() || null,
          precio: parseFloat(form.precio),
          precio_oferta:
            form.precio_oferta.trim() && Number(form.precio_oferta) > 0
              ? parseFloat(form.precio_oferta)
              : null,
          delivery_gratis: Boolean(form.delivery_gratis),
          stock: form.stock_ilimitado ? null : Math.max(0, Math.floor(Number(form.stock) || 0)),
          variantes:
            form.variantes.filter((v) => v.nombre.trim() && Number(v.precio) > 0).length > 0
              ? form.variantes
                  .filter((v) => v.nombre.trim() && Number(v.precio) > 0)
                  .map((v) => ({
                    ...v,
                    nombre: v.nombre.trim(),
                    precio: Number(v.precio),
                    sku: v.sku?.trim().toUpperCase() || null,
                  }))
              : null,
          descripcion: form.descripcion.trim() || null,
          categoria_id: form.categoria_id || null,
          tags: form.tags,
          activo: form.activo,
          imagenes: form.imagenes.filter(Boolean),
          orden: form.orden ?? 0,
        })
        .select()
        .single();
      if (error) throw error;
      if (!data) {
        throw new Error("No se pudo crear el producto en la base de datos.");
      }
      invalidateProductCache(data.id);
      invalidateCategoryCache();
      setShowCreate(false);
      const newId = data.id;
      if (newId) setLastEditedId(newId);
      setSuccessNotice(
        <span className="flex flex-wrap items-center gap-2">
          <span>Producto "{nombreProd}" creado exitosamente.</span>
          <a
            href={`/producto/${newId}?preview=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-emerald-900 hover:text-black inline-flex items-center gap-1 ml-1"
          >
            Ver en tienda en vivo →
          </a>
        </span>,
      );
      await cargarDatos();
      if (newId) {
        setTimeout(() => {
          const el = document.getElementById(`prod-row-${newId}`);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 200);
      }
      setTimeout(() => {
        setSuccessNotice(null);
        setLastEditedId(null);
      }, 6000);
    } catch (err) {
      console.error(err);
      const errCode = (err as { code?: string } | null)?.code;
      const errMsg = err instanceof Error ? err.message : "";
      const isSkuDup =
        errCode === "23505" &&
        /sku/i.test(errMsg + String((err as { details?: string } | null)?.details ?? ""));
      setErrorNotice(
        isSkuDup
          ? `El código SKU "${form.sku.trim().toUpperCase()}" ya está en uso por otro producto.`
          : err instanceof Error
            ? err.message
            : "Error al crear el producto. Verifica los permisos de administrador.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(form: FormState) {
    if (!editando) return;
    setSaving(true);
    setErrorNotice(null);
    const editedId = editando.id;
    const editedNombre = form.nombre.trim();

    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      setPendingAction({ type: "edit", form, productoId: editedId });
      setShowReauth(true);
      setSaving(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("productos")
        .update({
          nombre: editedNombre,
          sku: form.sku.trim().toUpperCase() || null,
          precio: parseFloat(form.precio),
          precio_oferta:
            form.precio_oferta.trim() && Number(form.precio_oferta) > 0
              ? parseFloat(form.precio_oferta)
              : null,
          delivery_gratis: Boolean(form.delivery_gratis),
          stock: form.stock_ilimitado ? null : Math.max(0, Math.floor(Number(form.stock) || 0)),
          variantes:
            form.variantes.filter((v) => v.nombre.trim() && Number(v.precio) > 0).length > 0
              ? form.variantes
                  .filter((v) => v.nombre.trim() && Number(v.precio) > 0)
                  .map((v) => ({
                    ...v,
                    nombre: v.nombre.trim(),
                    precio: Number(v.precio),
                    sku: v.sku?.trim().toUpperCase() || null,
                  }))
              : null,
          descripcion: form.descripcion.trim() || null,
          categoria_id: form.categoria_id || null,
          tags: form.tags,
          activo: form.activo,
          imagenes: form.imagenes.filter(Boolean),
          orden: form.orden ?? 0,
        })
        .eq("id", editedId)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          "La base de datos no modificó ninguna fila. Verifica que tu sesión siga activa y pertenezca a administradores autorizados.",
        );
      }
      invalidateProductCache(editedId, getProductoSlug(data[0] as ProductoRow));
      invalidateCategoryCache();
      setEditando(null);
      setLastEditedId(editedId);
      setSuccessNotice(
        <span className="flex flex-wrap items-center gap-2">
          <span>Producto "{editedNombre}" actualizado correctamente.</span>
          <a
            href={`/producto/${editedId}?preview=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-emerald-900 hover:text-black inline-flex items-center gap-1 ml-1"
          >
            Ver en tienda en vivo →
          </a>
        </span>,
      );
      await cargarDatos();
      setTimeout(() => {
        const el = document.getElementById(`prod-row-${editedId}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 200);
      setTimeout(() => {
        setSuccessNotice(null);
        setLastEditedId(null);
      }, 6000);
    } catch (err) {
      console.error(err);
      const errCode = (err as { code?: string } | null)?.code;
      const errMsg = err instanceof Error ? err.message : "";
      const isSkuDup =
        errCode === "23505" &&
        /sku/i.test(errMsg + String((err as { details?: string } | null)?.details ?? ""));
      setErrorNotice(
        isSkuDup
          ? `El código SKU "${form.sku.trim().toUpperCase()}" ya está en uso por otro producto.`
          : err instanceof Error
            ? err.message
            : "Error al actualizar el producto. Por favor, reintenta.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!eliminando) return;
    setErrorNotice(null);
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      setPendingAction({ type: "delete", producto: eliminando });
      setShowReauth(true);
      return;
    }
    try {
      const imgsProducto = Array.isArray(eliminando.imagenes) ? [...eliminando.imagenes] : [];
      const { error } = await supabase.from("productos").delete().eq("id", eliminando.id);
      if (error) throw error;
      // Limpiar archivos en Storage únicamente si ningún otro producto referencia esa URL
      for (const imgUrl of imgsProducto) {
        const compartida = productos.some(
          (p) => p.id !== eliminando.id && Array.isArray(p.imagenes) && p.imagenes.includes(imgUrl),
        );
        if (!compartida) {
          void eliminarImagenStorage(imgUrl);
        }
      }
      invalidateProductCache(eliminando.id);
      setEliminando(null);
      await cargarDatos();
    } catch (err) {
      console.error(err);
      setErrorNotice(
        err instanceof Error
          ? err.message
          : "Error al eliminar el producto. Verifica los permisos de administrador.",
      );
    }
  }

  async function handleToggleActivo(producto: ProductoConCategoria) {
    setTogglingId(producto.id);
    setErrorNotice(null);
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      setPendingAction({ type: "toggle", producto });
      setShowReauth(true);
      setTogglingId(null);
      return;
    }
    try {
      const { error } = await supabase
        .from("productos")
        .update({ activo: !producto.activo })
        .eq("id", producto.id);
      if (error) throw error;
      invalidateProductCache(producto.id);
      setProductos((prev) =>
        prev.map((p) => (p.id === producto.id ? { ...p, activo: !p.activo } : p)),
      );
    } catch (err) {
      console.error(err);
      setErrorNotice("Error al cambiar el estado del producto.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleReauthSuccess() {
    setShowReauth(false);
    setErrorNotice(null);
    if (!pendingAction) {
      await cargarDatos();
      return;
    }
    const action = pendingAction;
    setPendingAction(null);
    if (action.type === "edit") {
      await handleEdit(action.form);
    } else if (action.type === "create") {
      await handleCreate(action.form);
    } else if (action.type === "delete") {
      setEliminando(action.producto);
      await handleDelete();
    } else if (action.type === "toggle") {
      await handleToggleActivo(action.producto);
    }
  }

  const productosSinSkuCount = productos.filter((p) => !p.sku?.trim()).length;
  const productosConSkuCount = productos.length - productosSinSkuCount;

  async function handleBulkGenerateSkus() {
    const asignaciones = generarSkusFaltantes(productos);
    if (asignaciones.length === 0) {
      setShowBulkSku(false);
      return;
    }

    setGeneratingSkus(true);
    setErrorNotice(null);
    setBulkSkuProgress({ done: 0, total: asignaciones.length });

    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      setShowReauth(true);
      setGeneratingSkus(false);
      setBulkSkuProgress(null);
      return;
    }

    let exitosos = 0;
    let fallidos = 0;
    const CHUNK_SIZE = 20;

    try {
      for (let i = 0; i < asignaciones.length; i += CHUNK_SIZE) {
        const lote = asignaciones.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          lote.map(async (item) => {
            const { data: updated, error } = await supabase
              .from("productos")
              .update({ sku: item.sku })
              .eq("id", item.id)
              .or("sku.is.null,sku.eq.")
              .select("id");
            return !error && Array.isArray(updated) && updated.length > 0;
          }),
        );
        for (const ok of results) {
          if (ok) exitosos++;
          else fallidos++;
        }
        setBulkSkuProgress({
          done: Math.min(i + lote.length, asignaciones.length),
          total: asignaciones.length,
        });
      }

      setShowBulkSku(false);

      if (fallidos > 0) {
        setErrorNotice(
          `Se asignaron ${exitosos} códigos SKU, pero ${fallidos} productos no pudieron actualizarse (o ya tenían SKU).`,
        );
      } else {
        setSuccessNotice(
          `Se generaron ${exitosos} códigos SKU únicos automáticamente (los ${productosConSkuCount} productos que ya tenían SKU permanecieron intactos).`,
        );
        setTimeout(() => setSuccessNotice(null), 6000);
      }
    } catch (err) {
      console.error(err);
      setErrorNotice(
        err instanceof Error
          ? err.message
          : "Error al generar códigos SKU masivos. Verifica tu sesión de administrador.",
      );
    } finally {
      if (exitosos > 0) {
        invalidateProductCache();
        await cargarDatos();
      }
      setGeneratingSkus(false);
      setBulkSkuProgress(null);
    }
  }

  const categoriasParaForm = categorias;
  const gruposCategoriasFiltro = armarOpcionesCategoriaSelect(categorias);
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    filterCategoria !== "todos" ||
    filterEstado !== "todos" ||
    filterTag !== "todos";

  return (
    <div className="p-4 sm:p-8 md:p-10">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1">Admin</p>
          <h1 className="font-display text-3xl md:text-4xl text-[#2C2420]">Productos</h1>
        </div>
        <div className="flex flex-wrap gap-3 self-start sm:self-auto">
          <a
            href="/?fresh=1"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 h-10 px-4 border border-[#E8DDD0] bg-white hover:border-[#C4956A] text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
            Ver tienda
          </a>
          {!loading && productosSinSkuCount > 0 && (
            <button
              type="button"
              onClick={() => setShowBulkSku(true)}
              className="flex items-center gap-2 h-10 px-4 border border-[#C4956A] bg-[#FAF8F5] hover:bg-[#F5EFE6] text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors cursor-pointer"
              title="Generar SKU único solo para productos que todavía no tienen código"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
              Generar SKUs ({productosSinSkuCount})
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((prev) => !prev)}
              disabled={loading || productos.length === 0}
              className="flex items-center gap-2 h-10 px-4 border border-[#E8DDD0] bg-white hover:border-[#C4956A] text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
              Exportar CSV ({productos.length})
              <ChevronDown className="h-3.5 w-3.5 text-[#8A7A6E]" strokeWidth={1.5} />
            </button>
            {showExportMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowExportMenu(false)} />
                <div className="absolute right-0 mt-1 w-64 bg-white border border-[#E8DDD0] shadow-lg z-30 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      const catMap: Record<string, string> = {};
                      for (const c of categorias) catMap[c.id] = c.nombre;
                      downloadCsv(
                        "productos",
                        PRODUCTOS_CSV_HEADERS,
                        mapProductosToCsvRows(productos, catMap, { includeImages: false }),
                      );
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                  >
                    <p className="font-body text-xs font-medium text-[#2C2420]">
                      Sin imágenes (CSV ligero)
                    </p>
                    <p className="font-body text-[11px] text-[#8A7A6E]">
                      SKU, nombre, precios, stock y variantes
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      const catMap: Record<string, string> = {};
                      for (const c of categorias) catMap[c.id] = c.nombre;
                      downloadCsv(
                        "productos_con_imagenes",
                        PRODUCTOS_CON_IMAGENES_CSV_HEADERS,
                        mapProductosToCsvRows(productos, catMap, { includeImages: true }),
                      );
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#FAF8F5] border-t border-[#E8DDD0]/60 transition-colors cursor-pointer"
                  >
                    <p className="font-body text-xs font-medium text-[#2C2420]">
                      Con imágenes (CSV con URLs)
                    </p>
                    <p className="font-body text-[11px] text-[#8A7A6E]">
                      Incluye imagen principal y galería completa
                    </p>
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            onClick={() => setShowBulkImport(true)}
            className="flex items-center gap-2 h-10 px-5 border border-[#2C2420] hover:bg-[#2C2420]/5 text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors"
          >
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            Importar imágenes
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 h-10 px-5 bg-[#2C2420] hover:bg-[#2C2420]/80 text-white font-body text-[11px] tracking-widest uppercase transition-colors"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Nuevo producto
          </button>
        </div>
      </div>

      {/* Buscador y Filtros */}
      {!loading && (
        <div className="flex flex-col gap-3 mb-6 bg-white border border-[#E8DDD0] p-4">
          {/* Buscador a ancho completo (evita que los filtros lo compriman) */}
          <div className="relative w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8A7A6E] pointer-events-none" />
            <input
              type="text"
              aria-label="Buscar producto por nombre, SKU o slug"
              placeholder="Buscar producto por nombre, código SKU (ej. FM-1ROS-558) o slug..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-10 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
                title="Limpiar búsqueda"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Categoría */}
            <div className="flex items-center bg-[#FDFAF6] border border-[#E8DDD0] h-10 px-2.5">
              <span className="font-body text-[10px] text-[#8A7A6E] mr-2 uppercase tracking-wider hidden sm:inline">
                Cat:
              </span>
              <select
                value={filterCategoria}
                onChange={(e) => setFilterCategoria(e.target.value)}
                className="bg-transparent font-body text-xs text-[#2C2420] outline-none cursor-pointer pr-4"
              >
                <option value="todos">Categorías (Todas)</option>
                <option value="sin_categoria">Sin Categoría</option>
                {gruposCategoriasFiltro.map((grupo) => (
                  <optgroup key={grupo.groupLabel} label={grupo.groupLabel}>
                    {grupo.options.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Estado */}
            <div className="flex items-center bg-[#FDFAF6] border border-[#E8DDD0] h-10 px-2.5">
              <span className="font-body text-[10px] text-[#8A7A6E] mr-2 uppercase tracking-wider hidden sm:inline">
                Estado:
              </span>
              <select
                value={filterEstado}
                onChange={(e) => setFilterEstado(e.target.value)}
                className="bg-transparent font-body text-xs text-[#2C2420] outline-none cursor-pointer pr-4"
              >
                <option value="todos">Estado (Todos)</option>
                <option value="activos">Publicados</option>
                <option value="inactivos">Borradores</option>
                <option value="precio_bajo">Precio &lt;= S/ 5 (por revisar)</option>
              </select>
            </div>

            {/* Tag */}
            <div className="flex items-center bg-[#FDFAF6] border border-[#E8DDD0] h-10 px-2.5">
              <span className="font-body text-[10px] text-[#8A7A6E] mr-2 uppercase tracking-wider hidden sm:inline">
                Tag:
              </span>
              <select
                value={filterTag}
                onChange={(e) => setFilterTag(e.target.value)}
                className="bg-transparent font-body text-xs text-[#2C2420] outline-none cursor-pointer pr-4"
              >
                <option value="todos">Tags (Todos)</option>
                <option value="sin_tags">Sin Tags</option>
                {tags.map((t) => (
                  <option key={t.clave} value={t.clave}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            </div>

            {/* Orden */}
            <div className="flex items-center bg-[#FDFAF6] border border-[#E8DDD0] h-10 px-2.5">
              <span className="font-body text-[10px] text-[#8A7A6E] mr-2 uppercase tracking-wider hidden sm:inline">
                Orden:
              </span>
              <select
                value={`${sortField}-${sortDir}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split("-") as [SortField, SortDir];
                  setSortField(f);
                  setSortDir(d);
                }}
                className="bg-transparent font-body text-xs text-[#2C2420] outline-none cursor-pointer pr-4"
              >
                <option value="created_at-desc">Más recientes primero</option>
                <option value="orden-asc">Orden en tienda (Como lo ve el cliente)</option>
                <option value="nombre-asc">Nombre (A - Z)</option>
                <option value="nombre-desc">Nombre (Z - A)</option>
                <option value="precio-asc">Precio (Menor a Mayor)</option>
                <option value="precio-desc">Precio (Mayor a Menor)</option>
              </select>
            </div>

            {/* Reset button */}
            {hasActiveFilters && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setFilterCategoria("todos");
                  setFilterEstado("todos");
                  setFilterTag("todos");
                }}
                className="h-10 px-3 bg-[#F5EFE6] text-[#2C2420] hover:bg-[#E8DDD0] font-body text-xs tracking-wider uppercase transition-colors"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      )}

      {/* Banner de confirmación visual al editar o crear */}
      {successNotice && (
        <div className="mb-6 p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-body flex items-center justify-between rounded-md shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-full bg-emerald-200 text-emerald-800 flex items-center justify-center flex-shrink-0">
              <Check className="w-4 h-4" strokeWidth={2.5} />
            </div>
            <span className="font-medium">{successNotice}</span>
          </div>
          <button
            onClick={() => setSuccessNotice(null)}
            className="p-1 text-emerald-700 hover:text-emerald-950 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Banner de error visual al fallar operaciones */}
      {errorNotice && (
        <div className="mb-6 p-4 bg-red-50 border border-red-300 text-red-900 text-xs sm:text-sm font-body flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-full bg-red-200 text-red-800 flex items-center justify-center flex-shrink-0">
              <AlertCircle className="w-4 h-4" strokeWidth={2} />
            </div>
            <span className="font-medium">{errorNotice}</span>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-auto flex-shrink-0">
            {(errorNotice.includes("sesión") ||
              errorNotice.includes("administrador") ||
              errorNotice.includes("fila")) && (
              <button
                type="button"
                onClick={() => setShowReauth(true)}
                className="px-3 py-1.5 bg-red-800 hover:bg-red-900 text-white font-body text-xs font-medium rounded transition-colors"
              >
                Reconectar sesión
              </button>
            )}
            <button
              onClick={() => setErrorNotice(null)}
              className="p-1 text-red-700 hover:text-red-950 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {!loading && (
        <p className="font-body text-xs text-[#8A7A6E] mb-4">
          {hasActiveFilters ? (
            <span>
              Encontrados <strong>{sorted.length}</strong> de <strong>{productos.length}</strong>{" "}
              productos
            </span>
          ) : (
            <span>
              {productos.length} {productos.length === 1 ? "producto" : "productos"} en total
            </span>
          )}
        </p>
      )}

      {/* Tabla (Escritorio) */}
      <div className="hidden md:block bg-white border border-[#E8DDD0] overflow-x-auto">
        <table className="w-full min-w-[820px]">
          <thead>
            <tr className="border-b border-[#E8DDD0] bg-[#FDFAF6]">
              <th className="px-4 py-3 text-left w-32">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  SKU
                </span>
              </th>
              <th className="px-4 py-3 text-left w-16" />
              <th className="px-4 py-3 text-left">
                <SortHeader
                  label="Nombre"
                  field="nombre"
                  current={sortField}
                  dir={sortDir}
                  onClick={handleSort}
                />
              </th>
              <th className="px-4 py-3 text-left">
                <SortHeader
                  label="Precio"
                  field="precio"
                  current={sortField}
                  dir={sortDir}
                  onClick={handleSort}
                />
              </th>
              <th className="px-4 py-3 text-left">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Stock
                </span>
              </th>
              <th className="px-4 py-3 text-left">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Categoria
                </span>
              </th>
              <th className="px-4 py-3 text-left">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Tags
                </span>
              </th>
              <th className="px-4 py-3 text-center">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Activo
                </span>
              </th>
              <th className="px-4 py-3 text-right">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Acciones
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton />
            ) : sorted.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center font-body text-sm text-[#8A7A6E]">
                  {productos.length === 0
                    ? "No hay productos aun. Crea el primero con el boton de arriba."
                    : "No se encontraron productos que coincidan con los filtros aplicados."}
                </td>
              </tr>
            ) : (
              sorted.map((producto) => (
                <tr
                  key={producto.id}
                  id={`prod-row-${producto.id}`}
                  className={`border-b border-[#E8DDD0] transition-all duration-500 ${
                    producto.id === lastEditedId
                      ? "bg-amber-50/90 ring-2 ring-amber-400 font-medium"
                      : "hover:bg-[#FDFAF6]"
                  }`}
                >
                  {/* SKU (columna independiente) */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    {producto.sku ? (
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E8DDD0] text-[#2C2420]">
                        {producto.sku}
                      </span>
                    ) : (
                      <span className="font-body text-xs text-[#C4956A]/50">—</span>
                    )}
                  </td>

                  {/* Imagen */}
                  <td className="px-4 py-3">
                    <div className="w-12 h-12 bg-[#F5EFE6] overflow-hidden flex-shrink-0">
                      {producto.imagenes[0] ? (
                        <img
                          src={imagenUrl(producto.imagenes[0], 480)}
                          alt={producto.nombre}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          onError={(e) => {
                            if (e.currentTarget.dataset.fallbackTried === "true") {
                              e.currentTarget.style.display = "none";
                              return;
                            }
                            onImageThumbError(e, producto.imagenes[0]);
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <ImageOff className="h-4 w-4 text-[#E8DDD0]" strokeWidth={1.5} />
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Nombre y Descripción */}
                  <td className="px-4 py-3 max-w-xs md:max-w-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-body text-sm text-[#2C2420] font-medium leading-snug">
                        {producto.nombre}
                      </p>
                      {producto.delivery_gratis && (
                        <span className="font-body text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          Envío gratis
                        </span>
                      )}
                      {Array.isArray(producto.variantes) && producto.variantes.length > 0 && (
                        <span className="font-body text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          {producto.variantes.length} var.
                        </span>
                      )}
                    </div>
                    {producto.descripcion ? (
                      <p
                        className="font-body text-xs text-[#8A7A6E] line-clamp-2 mt-1 leading-relaxed"
                        title={producto.descripcion}
                      >
                        {producto.descripcion}
                      </p>
                    ) : (
                      <p className="font-body text-[11px] text-[#C4956A]/70 italic mt-0.5">
                        (Sin descripción)
                      </p>
                    )}
                  </td>

                  {/* Precio */}
                  <td className="px-4 py-3">
                    {producto.precio_oferta != null &&
                    Number(producto.precio_oferta) > 0 &&
                    Number(producto.precio_oferta) < Number(producto.precio) ? (
                      <div>
                        <p className="font-body text-sm font-semibold text-[#9B4850]">
                          S/ {Number(producto.precio_oferta).toFixed(2)}
                        </p>
                        <p className="font-body text-[11px] text-[#8A7A6E] line-through">
                          S/ {Number(producto.precio).toFixed(2)}
                        </p>
                      </div>
                    ) : (
                      <p className="font-body text-sm text-[#2C2420]">
                        S/ {Number(producto.precio).toFixed(2)}
                      </p>
                    )}
                    {Number(producto.precio) <= 5 && (
                      <span
                        className={`inline-block mt-1 px-1.5 py-0.5 text-[10px] font-body rounded-sm ${
                          producto.activo
                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                            : "bg-neutral-100 text-neutral-600"
                        }`}
                      >
                        {producto.activo ? "⚠ Revisar precio publicado" : "Precio borrador"}
                      </span>
                    )}
                  </td>

                  {/* Stock */}
                  <td className="px-4 py-3 whitespace-nowrap">
                    {producto.stock === null || producto.stock === undefined ? (
                      <span
                        className="font-body text-xs text-[#8A7A6E]"
                        title="Stock ilimitado (bajo pedido)"
                      >
                        ∞ Ilimitado
                      </span>
                    ) : producto.stock <= 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-body font-semibold uppercase tracking-wider rounded bg-red-50 text-red-700 border border-red-200">
                        Agotado (0)
                      </span>
                    ) : producto.stock <= 3 ? (
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-body font-medium rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {producto.stock} disp.
                      </span>
                    ) : (
                      <span className="font-body text-sm text-[#2C2420] font-medium">
                        {producto.stock}
                      </span>
                    )}
                  </td>

                  {/* Categoria */}
                  <td className="px-4 py-3">
                    <p className="font-body text-sm text-[#8A7A6E]">{producto.categoria_nombre}</p>
                  </td>

                  {/* Tags */}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {producto.tags.length === 0 ? (
                        <span className="font-body text-xs text-[#C4956A]/30">sin tags</span>
                      ) : (
                        producto.tags.map((tag) => {
                          const tagObj = findTagByClave(tags, tag);
                          const label = tagObj ? tagObj.nombre : tag.replace(/_/g, " ");
                          const color = tagObj ? tagObj.color_badge : "#2C2420";
                          return (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 text-[9px] tracking-widest uppercase font-body font-medium rounded-sm text-white"
                              style={{ backgroundColor: color }}
                            >
                              {label}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </td>

                  {/* Toggle activo */}
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => handleToggleActivo(producto)}
                      disabled={togglingId === producto.id}
                      className="transition-colors disabled:opacity-50"
                      title={producto.activo ? "Desactivar" : "Activar"}
                    >
                      {togglingId === producto.id ? (
                        <Loader2
                          className="h-6 w-6 text-[#C4956A] animate-spin mx-auto"
                          strokeWidth={1.5}
                        />
                      ) : producto.activo ? (
                        <ToggleRight className="h-6 w-6 text-[#C4956A]" strokeWidth={1.5} />
                      ) : (
                        <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                      )}
                    </button>
                  </td>

                  {/* Acciones */}
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <a
                        href={`/producto/${getProductoSlug(producto)}?preview=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-[#8A7A6E] hover:text-[#2C2420] transition-colors"
                        title="Ver en la tienda (enlace directo sin caché)"
                      >
                        <ExternalLink className="h-4 w-4" strokeWidth={1.5} />
                      </a>
                      <button
                        onClick={() => setEditando(producto)}
                        className="p-1.5 text-[#8A7A6E] hover:text-[#C4956A] transition-colors"
                        title="Editar"
                      >
                        <Pencil className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                      <button
                        onClick={() => setEliminando(producto)}
                        className="p-1.5 text-[#8A7A6E] hover:text-red-500 transition-colors"
                        title="Eliminar"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Vista Móvil (Tarjetas) */}
      <div className="md:hidden space-y-4">
        {loading ? (
          [1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E8DDD0] p-4 rounded-lg animate-pulse flex gap-3"
            >
              <div className="w-20 h-20 bg-[#F5EFE6] rounded-md flex-shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 bg-[#F5EFE6] rounded w-3/4" />
                <div className="h-3 bg-[#F5EFE6] rounded w-1/4" />
                <div className="h-3 bg-[#F5EFE6] rounded w-1/2" />
              </div>
            </div>
          ))
        ) : sorted.length === 0 ? (
          <div className="bg-white border border-[#E8DDD0] p-8 text-center font-body text-sm text-[#8A7A6E] rounded-lg">
            {productos.length === 0
              ? "No hay productos aun. Crea el primero con el boton de arriba."
              : "No se encontraron productos que coincidan con los filtros aplicados."}
          </div>
        ) : (
          sorted.map((producto) => (
            <div
              key={producto.id}
              id={`prod-row-mobile-${producto.id}`}
              className={`border border-[#E8DDD0] p-4 rounded-lg flex flex-col gap-3 transition-all duration-500 ${
                producto.id === lastEditedId
                  ? "bg-amber-50/90 ring-2 ring-amber-400 font-medium"
                  : "bg-white"
              }`}
            >
              <div className="flex gap-3">
                {/* Imagen */}
                <div className="w-20 h-20 bg-[#F5EFE6] overflow-hidden flex-shrink-0 rounded-md">
                  {producto.imagenes[0] ? (
                    <img
                      src={imagenUrl(producto.imagenes[0], 480)}
                      alt={producto.nombre}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fallbackTried === "true") {
                          e.currentTarget.style.display = "none";
                          return;
                        }
                        onImageThumbError(e, producto.imagenes[0]);
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ImageOff className="h-5 w-5 text-[#E8DDD0]" strokeWidth={1.5} />
                    </div>
                  )}
                </div>
                {/* Detalles */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <h3 className="font-body text-sm text-[#2C2420] font-semibold truncate">
                      {producto.nombre}
                    </h3>
                    <p className="font-body text-xs text-[#8A7A6E] mt-0.5">
                      {producto.categoria_nombre}
                    </p>
                    {producto.descripcion ? (
                      <p
                        className="font-body text-xs text-[#8A7A6E] line-clamp-2 mt-1 leading-relaxed"
                        title={producto.descripcion}
                      >
                        {producto.descripcion}
                      </p>
                    ) : (
                      <p className="font-body text-[11px] text-[#C4956A]/70 italic mt-0.5">
                        (Sin descripción)
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <p className="font-body text-sm text-[#2C2420] font-bold">
                      S/ {Number(producto.precio).toFixed(2)}
                    </p>
                    {producto.tags.map((tag) => {
                      const tagObj = findTagByClave(tags, tag);
                      const label = tagObj ? tagObj.nombre : tag.replace(/_/g, " ");
                      const color = tagObj ? tagObj.color_badge : "#2C2420";
                      return (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 text-[9px] tracking-widest uppercase font-body font-medium rounded-sm text-white"
                          style={{ backgroundColor: color }}
                        >
                          {label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Controles de estado y acciones */}
              <div className="flex items-center justify-between border-t border-[#F5EFE6] pt-3 mt-1">
                <div className="flex items-center gap-2">
                  <span className="font-body text-xs text-[#8A7A6E]">Activo:</span>
                  <button
                    onClick={() => handleToggleActivo(producto)}
                    disabled={togglingId === producto.id}
                    className="transition-colors disabled:opacity-50"
                  >
                    {togglingId === producto.id ? (
                      <Loader2 className="h-5 w-5 text-[#C4956A] animate-spin" strokeWidth={1.5} />
                    ) : producto.activo ? (
                      <ToggleRight className="h-6 w-6 text-[#C4956A]" strokeWidth={1.5} />
                    ) : (
                      <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={`/producto/${getProductoSlug(producto)}?preview=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 border border-[#E8DDD0] hover:border-[#2C2420] font-body text-xs text-[#8A7A6E] hover:text-[#2C2420] transition-colors rounded"
                    title="Ver en la tienda (enlace directo)"
                  >
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Ver</span>
                  </a>
                  <button
                    onClick={() => setEditando(producto)}
                    className="flex items-center gap-1 px-3 py-1.5 border border-[#E8DDD0] hover:border-[#C4956A] font-body text-xs text-[#8A7A6E] hover:text-[#C4956A] transition-colors rounded"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Editar
                  </button>
                  <button
                    onClick={() => setEliminando(producto)}
                    className="flex items-center gap-1 px-3 py-1.5 border border-red-100 hover:border-red-500 font-body text-xs text-red-400 hover:text-red-500 transition-colors rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modales */}
      {showCreate && (
        <ProductoForm
          titulo="Nuevo producto"
          initial={EMPTY_FORM}
          categorias={categoriasParaForm}
          tags={tags}
          saving={saving}
          onClose={() => setShowCreate(false)}
          onSave={handleCreate}
          productoId="nuevo"
        />
      )}
      {showBulkSku && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/40"
          onClick={() => {
            if (!generatingSkus) setShowBulkSku(false);
          }}
        >
          <div
            className="bg-white w-full max-w-md border border-[#E8DDD0] shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8DDD0] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#C4956A]" strokeWidth={1.5} />
                <h2 className="font-display text-xl text-[#2C2420]">Generar códigos SKU masivos</h2>
              </div>
              {!generatingSkus && (
                <button
                  type="button"
                  onClick={() => setShowBulkSku(false)}
                  className="text-[#8A7A6E] hover:text-[#2C2420] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="space-y-2 font-body text-sm text-[#5C4D42]">
              <p>
                Se generará automáticamente un código SKU único (formato{" "}
                <span className="font-mono text-xs bg-[#FAF8F5] px-1.5 py-0.5 border border-[#E8DDD0] text-[#2C2420]">
                  FM-XXXX-NNN
                </span>
                ) para <strong>{productosSinSkuCount}</strong>{" "}
                {productosSinSkuCount === 1 ? "producto" : "productos"} que aún no tienen código.
              </p>
              <p className="text-xs text-[#8A7A6E]">
                Los <strong>{productosConSkuCount}</strong> productos que ya tienen SKU asignado no
                se modificarán.
              </p>
            </div>

            {bulkSkuProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-body text-xs text-[#5C4D42]">
                  <span>Asignando SKUs únicos...</span>
                  <span>
                    {bulkSkuProgress.done} / {bulkSkuProgress.total}
                  </span>
                </div>
                <div className="w-full h-2 bg-[#F5EFE6] overflow-hidden rounded-full">
                  <div
                    className="h-full bg-[#C4956A] transition-all duration-200"
                    style={{
                      width: `${Math.round((bulkSkuProgress.done / Math.max(1, bulkSkuProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E8DDD0]">
              <button
                type="button"
                disabled={generatingSkus}
                onClick={() => setShowBulkSku(false)}
                className="h-10 px-4 border border-[#E8DDD0] font-body text-xs uppercase tracking-wider text-[#5C4D42] disabled:opacity-40 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={generatingSkus}
                onClick={handleBulkGenerateSkus}
                className="h-10 px-5 bg-[#2C2420] hover:bg-[#2C2420]/85 disabled:opacity-50 text-white font-body text-xs uppercase tracking-widest flex items-center gap-2 cursor-pointer"
              >
                {generatingSkus ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generando...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generar ahora
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {showBulkImport && (
        <BulkImportModal
          categorias={categoriasParaForm}
          onClose={() => setShowBulkImport(false)}
          onImportSuccess={cargarDatos}
        />
      )}
      {editando && (
        <ProductoForm
          titulo="Editar producto"
          initial={buildFormFromProducto(editando)}
          categorias={categoriasParaForm}
          tags={tags}
          saving={saving}
          onClose={() => setEditando(null)}
          onSave={handleEdit}
          productoId={editando.id}
        />
      )}
      {eliminando && (
        <ConfirmDelete
          nombre={eliminando.nombre}
          onConfirm={handleDelete}
          onCancel={() => setEliminando(null)}
        />
      )}
      {showReauth && (
        <ReauthModal
          onSuccess={handleReauthSuccess}
          onClose={() => {
            setShowReauth(false);
            setSaving(false);
          }}
          itemNombre={
            pendingAction?.type === "edit"
              ? pendingAction.form.nombre
              : pendingAction?.type === "create"
                ? pendingAction.form.nombre
                : undefined
          }
        />
      )}
    </div>
  );
}
