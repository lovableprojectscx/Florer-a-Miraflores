import { useState, useEffect, useCallback, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Plus,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  X,
  ImageOff,
  Loader2,
  ToggleLeft,
  ToggleRight,
  Upload,
  Download,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CATEGORIAS_CSV_HEADERS, downloadCsv, mapCategoriasToCsvRows } from "@/lib/csv-export";
import type { CategoriaRow } from "@/types/database";
import {
  convertToWebP,
  subirImagenConMiniaturas,
  eliminarImagenConMiniaturas,
} from "@/lib/image-optimizer";
import { imagenUrl, onImageThumbError } from "@/lib/image-utils";
import { toast } from "sonner";
import { ensureAdminSession } from "@/lib/admin-auth";
import { fetchAllRows, invalidateCategoryCache } from "@/lib/queries";
import {
  buscarConflictoSlugCategoria,
  calcularConteoProductosPorCategoria,
  formatearErrorGuardadoCategoria,
} from "@/lib/categorias-utils";

export const Route = createFileRoute("/admin/categorias")({
  head: () => ({ meta: [{ title: "Categorías | Admin Florería Miraflores" }] }),
  component: CategoriasPage,
});

// --- Constantes ---

const ACCEPTED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const BUCKET = "categorias";

interface FormState {
  nombre: string;
  slug: string;
  descripcion: string;
  imagen_url: string;
  parent_id: string;
  activo: boolean;
  mostrar_en_menu: boolean;
}

const EMPTY_FORM: FormState = {
  nombre: "",
  slug: "",
  descripcion: "",
  imagen_url: "",
  parent_id: "",
  activo: true,
  mostrar_en_menu: true,
};

function isMissingMenuColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const msg = (e.message ?? "").toLowerCase();
  return e.code === "42703" || msg.includes("mostrar_en_menu");
}

function isMissingDescripcionColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  const msg = (e.message ?? "").toLowerCase();
  return e.code === "42703" || e.code === "PGRST204" || msg.includes("descripcion");
}

// --- Helpers ---

function generateSlug(val: string): string {
  return val
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remover tildes
    .replace(/[^a-z0-9\s-]/g, "") // remover caracteres raros
    .trim()
    .replace(/\s+/g, "-") // espacios a guiones
    .replace(/-+/g, "-"); // colapsar guiones duplicados
}

async function subirImagen(file: File): Promise<string> {
  return subirImagenConMiniaturas(file, BUCKET);
}

async function eliminarImagenStorage(url: string) {
  return eliminarImagenConMiniaturas(url, BUCKET);
}

// --- Skeleton ---

function TableSkeleton() {
  return (
    <>
      {[1, 2, 3, 4].map((n) => (
        <tr key={n} className="border-b border-[#E8DDD0] animate-pulse">
          <td className="px-4 py-3">
            <div className="w-12 h-12 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-44 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-32 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-28 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-28 bg-[#F5EFE6] rounded" />
          </td>
          <td className="px-4 py-3">
            <div className="h-4 w-16 bg-[#F5EFE6] rounded" />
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

// --- Formulario Modal ---

interface CategoriaFormProps {
  initial: FormState;
  parents: CategoriaRow[];
  saving: boolean;
  onClose: () => void;
  onSave: (form: FormState) => Promise<void>;
  titulo: string;
}

function CategoriaForm({ initial, parents, saving, onClose, onSave, titulo }: CategoriaFormProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "nombre" && !initial.slug) {
        next.slug = generateSlug(value as string);
      }
      return next;
    });
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadError("Solo se aceptan imágenes JPG, PNG o WebP.");
      return;
    }
    setUploading(true);
    try {
      const url = await subirImagen(file);
      setForm((prev) => ({ ...prev, imagen_url: url }));
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Error al subir la imagen. Verifica que exista el bucket 'categorias'.",
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemoveImagen() {
    const url = form.imagen_url;
    setForm((prev) => ({ ...prev, imagen_url: "" }));
    if (url) void eliminarImagenStorage(url);
  }

  function validate(): boolean {
    const errs: Partial<Record<keyof FormState, string>> = {};
    if (!form.nombre.trim()) errs.nombre = "El nombre es requerido.";
    if (!form.slug.trim()) errs.slug = "El slug es requerido.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    void onSave(form);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white w-full max-w-lg max-h-[90vh] flex flex-col shadow-xl">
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
          {/* Nombre */}
          <div>
            <label
              htmlFor="nombre"
              className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5"
            >
              Nombre *
            </label>
            <input
              id="nombre"
              type="text"
              required
              value={form.nombre}
              onChange={(e) => setField("nombre", e.target.value)}
              placeholder="Ej: Cumpleaños"
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            />
            {errors.nombre && (
              <p className="mt-1 font-body text-xs text-red-500">{errors.nombre}</p>
            )}
          </div>

          {/* Slug */}
          <div>
            <label
              htmlFor="slug"
              className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5"
            >
              Slug (URL) *
            </label>
            <input
              id="slug"
              type="text"
              required
              value={form.slug}
              onChange={(e) => setField("slug", generateSlug(e.target.value))}
              placeholder="ej-cumpleanos"
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            />
            {errors.slug && <p className="mt-1 font-body text-xs text-red-500">{errors.slug}</p>}
          </div>

          {/* Descripción SEO (opcional) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="descripcion"
                className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E]"
              >
                Descripción SEO (opcional)
              </label>
              <span className="font-body text-[10px] text-[#8A7A6E]">
                {form.descripcion.length} / 1200
              </span>
            </div>
            <textarea
              id="descripcion"
              rows={3}
              maxLength={1200}
              value={form.descripcion}
              onChange={(e) => setField("descripcion", e.target.value)}
              placeholder="Ej: Coronas fúnebres elegantes con flores frescas del día. Entrega rápida en velatorios de Miraflores, Surco, San Borja y todo Lima."
              className="w-full px-3 py-2 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors resize-y"
            />
            <p className="mt-1 font-body text-[10px] text-[#8A7A6E] leading-relaxed">
              Aparece en la parte superior de la categoría/subcategoría y alimenta la meta
              descripción de Google. Si supera 2 líneas en celular, se muestra con «Ver más».
            </p>
          </div>

          {/* Relación Padre (Ubicación en menú) */}
          <div>
            <label
              htmlFor="parent_id"
              className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5"
            >
              Ubicación en la barra superior (Tira)
            </label>
            <select
              id="parent_id"
              value={form.parent_id}
              onChange={(e) => setField("parent_id", e.target.value)}
              className="w-full h-10 px-3 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
            >
              <option value="">Categoría Principal (Sale directo en la tira de arriba)</option>
              {parents.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  Dentro de "{cat.nombre}" (Submenú desplegable)
                </option>
              ))}
            </select>
            <p className="mt-1.5 font-body text-[10px] text-[#8A7A6E] leading-relaxed">
              Elige "Categoría Principal" para que salga directo en la barra de arriba, o anídala
              dentro de otra categoría (ej. Ocasión).
            </p>
          </div>

          {/* Activo */}
          <div className="flex items-center justify-between">
            <label className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
              Activo en tienda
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

          {/* Mostrar en barra superior de PC */}
          <div className="flex items-start justify-between gap-4 bg-[#FAF8F5] border border-[#E8DDD0] p-3">
            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#2C2420]">
                Mostrar en tira superior (PC)
              </label>
              <p className="font-body text-[10px] text-[#685E57] mt-0.5 leading-relaxed">
                Si lo apagas, no aparece en la barra superior de PC pero su enlace, colecciones y
                menú celular siguen activos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setField("mostrar_en_menu", !form.mostrar_en_menu)}
              className="transition-colors flex-shrink-0"
            >
              {form.mostrar_en_menu ? (
                <ToggleRight className="h-7 w-7 text-[#C4956A]" strokeWidth={1.5} />
              ) : (
                <ToggleLeft className="h-7 w-7 text-[#8A7A6E]" strokeWidth={1.5} />
              )}
            </button>
          </div>

          {/* Imagen */}
          <div>
            <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2">
              Imagen de portada
            </label>
            {form.imagen_url ? (
              <div className="relative group w-full aspect-video bg-[#F5EFE6] overflow-hidden border border-[#E8DDD0]">
                <img
                  src={imagenUrl(form.imagen_url, 480)}
                  alt="Portada"
                  onError={(e) => onImageThumbError(e, form.imagen_url)}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleRemoveImagen}
                    className="opacity-0 group-hover:opacity-100 transition-opacity bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 font-body text-xs tracking-widest uppercase"
                  >
                    Eliminar imagen
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center w-full aspect-video border-2 border-dashed border-[#E8DDD0] hover:border-[#C4956A] bg-[#FDFAF6] cursor-pointer transition-colors">
                {uploading ? (
                  <Loader2 className="h-6 w-6 text-[#C4956A] animate-spin" strokeWidth={1.5} />
                ) : (
                  <>
                    <Upload className="h-5 w-5 text-[#8A7A6E] mb-1.5" strokeWidth={1.5} />
                    <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                      Subir foto
                    </span>
                    <span className="font-body text-[9px] text-[#C4956A] mt-1">
                      JPG, PNG, WebP (máx. 5MB)
                    </span>
                    <span className="font-body text-[9px] text-[#8A7A6E] mt-0.5 text-center px-4">
                      Medida recomendada: 800x1000 px (proporción 4:5)
                    </span>
                  </>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
              </label>
            )}
            {uploadError && (
              <p className="mt-2 font-body text-xs text-red-500 bg-red-50 border border-red-200 px-3 py-2">
                {uploadError}
              </p>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E8DDD0] flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving || uploading}
            className="h-10 px-5 font-body text-xs tracking-widest uppercase text-[#8A7A6E] hover:text-[#2C2420] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || uploading}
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

// --- Confirmación de eliminación ---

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
        <h3 className="font-display text-xl text-[#2C2420] mb-2">¿Eliminar categoría?</h3>
        <p className="font-body text-sm text-[#8A7A6E] mb-6">
          Vas a eliminar <strong className="text-[#2C2420]">"{nombre}"</strong>. Esto puede
          desasociar productos que pertenezcan a esta categoría. Esta acción no se puede deshacer.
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

// --- Página principal ---

function CategoriasPage() {
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [conteosProductos, setConteosProductos] = useState<
    Record<string, { directos: number; hijas: number; total: number }>
  >({});
  const [conteosInactivos, setConteosInactivos] = useState<
    Record<string, { directos: number; hijas: number; total: number }>
  >({});
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editando, setEditando] = useState<CategoriaRow | null>(null);
  const [eliminando, setEliminando] = useState<CategoriaRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    try {
      const [catsRes, allProdMeta] = await Promise.all([
        supabase
          .from("categorias")
          .select("*")
          .order("orden", { ascending: true })
          .order("nombre", { ascending: true }),
        fetchAllRows<{ categoria_id: string | null; activo: boolean }>(() =>
          supabase
            .from("productos")
            .select("categoria_id, activo")
            .order("id", { ascending: true }),
        ),
      ]);

      if (catsRes.error) throw catsRes.error;

      const cats = (catsRes.data ?? []) as CategoriaRow[];
      const activeCatIds = allProdMeta.filter((p) => p.activo).map((p) => p.categoria_id);
      const inactiveCatIds = allProdMeta.filter((p) => !p.activo).map((p) => p.categoria_id);
      setCategorias(cats);
      setConteosProductos(calcularConteoProductosPorCategoria(cats, activeCatIds));
      setConteosInactivos(calcularConteoProductosPorCategoria(cats, inactiveCatIds));
    } catch (err) {
      console.error("Error al cargar categorías:", err);
      toast.error("Error al cargar las categorías.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  // Lista de categorías que son padres (principales)
  const parentCategories = categorias.filter((c) => !c.parent_id);

  // Mapear categorías jerárquicamente
  const buildTree = (): CategoriaRow[] => {
    const tree: CategoriaRow[] = [];
    const parents = categorias.filter((c) => !c.parent_id);
    const children = categorias.filter((c) => c.parent_id);

    parents.forEach((parent) => {
      tree.push(parent);
      const subcats = children.filter((child) => child.parent_id === parent.id);
      tree.push(...subcats);
    });

    // Agregar huérfanas en caso de que alguna subcategoría tenga un parent_id inválido
    const huerfanas = children.filter((child) => !parents.some((p) => p.id === child.parent_id));
    tree.push(...huerfanas);

    return tree;
  };

  const treeData = buildTree();

  async function handleCreate(form: FormState) {
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      toast.error("Tu sesión ha expirado o no tienes permisos de administrador.");
      return;
    }

    const conflicto = buscarConflictoSlugCategoria(form.slug, categorias);
    if (conflicto) {
      toast.error(conflicto);
      return;
    }

    setSaving(true);
    try {
      // Obtener el máximo orden de las categorías en el mismo nivel
      const sameLevel = categorias.filter((c) => c.parent_id === (form.parent_id || null));
      const maxOrden = sameLevel.reduce((max, c) => Math.max(max, c.orden), 0);

      const payloadBase = {
        nombre: form.nombre.trim(),
        slug: form.slug.trim(),
        imagen_url: form.imagen_url || null,
        parent_id: form.parent_id || null,
        activo: form.activo,
        orden: maxOrden + 1,
      };
      const descripcionVal = form.descripcion.trim() || null;

      let { error } = await supabase.from("categorias").insert({
        ...payloadBase,
        descripcion: descripcionVal,
        mostrar_en_menu: form.mostrar_en_menu,
      });

      let pendingSql017 = false;
      let pendingSql030 = false;
      if (error && (isMissingMenuColumnError(error) || isMissingDescripcionColumnError(error))) {
        pendingSql017 = isMissingMenuColumnError(error);
        pendingSql030 = isMissingDescripcionColumnError(error);
        ({ error } = await supabase.from("categorias").insert({
          ...payloadBase,
          ...(pendingSql030 ? {} : { descripcion: descripcionVal }),
          ...(pendingSql017 ? {} : { mostrar_en_menu: form.mostrar_en_menu }),
        }));
      }

      if (error) throw error;
      invalidateCategoryCache(form.slug);
      setShowCreate(false);
      toast.success(
        pendingSql030
          ? "Categoría creada (ejecuta la migración SQL 030 para activar la descripción SEO)."
          : pendingSql017
            ? "Categoría creada (ejecuta la migración SQL 017 para activar el switch de barra PC)."
            : "Categoría creada correctamente.",
      );
      await cargarDatos();
    } catch (err) {
      console.error(err);
      toast.error(
        formatearErrorGuardadoCategoria(
          err as { code?: string; message?: string },
          form.slug,
          categorias,
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(form: FormState) {
    if (!editando) return;

    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      toast.error("Tu sesión ha expirado o no tienes permisos de administrador.");
      return;
    }

    const conflicto = buscarConflictoSlugCategoria(form.slug, categorias, editando.id);
    if (conflicto) {
      toast.error(conflicto);
      return;
    }

    setSaving(true);
    try {
      const payloadBase = {
        nombre: form.nombre.trim(),
        slug: form.slug.trim(),
        imagen_url: form.imagen_url || null,
        parent_id: form.parent_id || null,
        activo: form.activo,
      };
      const descripcionVal = form.descripcion.trim() || null;

      let { error } = await supabase
        .from("categorias")
        .update({
          ...payloadBase,
          descripcion: descripcionVal,
          mostrar_en_menu: form.mostrar_en_menu,
        })
        .eq("id", editando.id);

      let pendingSql017 = false;
      let pendingSql030 = false;
      if (error && (isMissingMenuColumnError(error) || isMissingDescripcionColumnError(error))) {
        pendingSql017 = isMissingMenuColumnError(error);
        pendingSql030 = isMissingDescripcionColumnError(error);
        ({ error } = await supabase
          .from("categorias")
          .update({
            ...payloadBase,
            ...(pendingSql030 ? {} : { descripcion: descripcionVal }),
            ...(pendingSql017 ? {} : { mostrar_en_menu: form.mostrar_en_menu }),
          })
          .eq("id", editando.id));
      }

      if (error) throw error;
      invalidateCategoryCache(form.slug);
      if (editando.slug !== form.slug) {
        invalidateCategoryCache(editando.slug);
      }
      setEditando(null);
      toast.success(
        pendingSql030
          ? "Categoría actualizada (ejecuta la migración SQL 030 para activar la descripción SEO)."
          : pendingSql017
            ? "Categoría actualizada (ejecuta la migración SQL 017 para activar el switch de barra PC)."
            : "Categoría actualizada correctamente.",
      );
      await cargarDatos();
    } catch (err) {
      console.error(err);
      toast.error(
        formatearErrorGuardadoCategoria(
          err as { code?: string; message?: string },
          form.slug,
          categorias,
          editando.id,
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!eliminando) return;

    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      toast.error("Tu sesión ha expirado o no tienes permisos de administrador.");
      return;
    }

    try {
      const { error } = await supabase.from("categorias").delete().eq("id", eliminando.id);
      if (error) throw error;

      // Si tenía una portada subida, intentamos borrarla
      if (eliminando.imagen_url) {
        void eliminarImagenStorage(eliminando.imagen_url);
      }

      invalidateCategoryCache(eliminando.slug);
      setEliminando(null);
      toast.success("Categoría eliminada correctamente.");
      await cargarDatos();
    } catch (err) {
      console.error(err);
      toast.error(
        "No se pudo eliminar la categoría. Asegúrate de que no tenga subcategorías o dependencias activas.",
      );
    }
  }

  async function handleToggleActivo(cat: CategoriaRow) {
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      toast.error("Tu sesión ha expirado.");
      return;
    }

    setTogglingId(cat.id);
    try {
      const { error } = await supabase
        .from("categorias")
        .update({ activo: !cat.activo })
        .eq("id", cat.id);

      if (error) throw error;
      invalidateCategoryCache(cat.slug);
      setCategorias((prev) => prev.map((c) => (c.id === cat.id ? { ...c, activo: !c.activo } : c)));
    } catch (err) {
      console.error(err);
    } finally {
      setTogglingId(null);
    }
  }

  async function handleToggleMenu(cat: CategoriaRow) {
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) {
      toast.error("Tu sesión ha expirado.");
      return;
    }

    const nextMenuState = !(cat.mostrar_en_menu !== false);
    setTogglingId(cat.id);
    try {
      const { error } = await supabase
        .from("categorias")
        .update({ mostrar_en_menu: nextMenuState })
        .eq("id", cat.id);

      if (error) {
        if (isMissingMenuColumnError(error)) {
          toast.error(
            "Ejecuta docs/sql/017-categorias-mostrar-en-menu.sql en Supabase para usar el switch de barra PC.",
          );
          return;
        }
        throw error;
      }
      invalidateCategoryCache(cat.slug);
      setCategorias((prev) =>
        prev.map((c) => (c.id === cat.id ? { ...c, mostrar_en_menu: nextMenuState } : c)),
      );
    } catch (err) {
      console.error(err);
      toast.error("No se pudo actualizar la visibilidad en barra PC.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleReorder(cat: CategoriaRow, direction: "up" | "down") {
    const sessionCheck = await ensureAdminSession();
    if (!sessionCheck.ok) return;

    // Filtrar categorías del mismo nivel para reordenar
    const levelCats = categorias.filter((c) => c.parent_id === cat.parent_id);
    const index = levelCats.findIndex((c) => c.id === cat.id);

    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === levelCats.length - 1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const targetCat = levelCats[targetIndex];

    try {
      // Intercambiar orden en base de datos
      const { error: error1 } = await supabase
        .from("categorias")
        .update({ orden: targetCat.orden })
        .eq("id", cat.id);

      if (error1) throw error1;

      const { error: error2 } = await supabase
        .from("categorias")
        .update({ orden: cat.orden })
        .eq("id", targetCat.id);

      if (error2) throw error2;

      invalidateCategoryCache();
      await cargarDatos();
    } catch (err) {
      console.error("Error al reordenar:", err);
    }
  }

  const tiraPrincipal = parentCategories.filter((c) => {
    const conteo = conteosProductos[c.id]?.total ?? 0;
    return (
      c.activo &&
      c.mostrar_en_menu !== false &&
      (conteo > 0 || c.slug === "complementos" || c.slug === "orquideas")
    );
  });

  return (
    <div className="p-4 sm:p-8 md:p-10">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1">Admin</p>
          <h1 className="font-display text-3xl md:text-4xl text-[#2C2420]">Categorías</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <a
            href="/?fresh=1"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 h-10 px-4 border border-[#E8DDD0] bg-white hover:border-[#C4956A] text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
            Ver tienda actualizada
          </a>
          <button
            type="button"
            onClick={() =>
              downloadCsv("categorias", CATEGORIAS_CSV_HEADERS, mapCategoriasToCsvRows(categorias))
            }
            disabled={loading || categorias.length === 0}
            className="flex items-center gap-1.5 h-10 px-4 border border-[#E8DDD0] bg-white hover:border-[#C4956A] text-[#2C2420] font-body text-[11px] tracking-widest uppercase transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#C4956A]" strokeWidth={1.5} />
            Exportar CSV
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 h-10 px-5 bg-[#2C2420] hover:bg-[#2C2420]/80 text-white font-body text-[11px] tracking-widest uppercase transition-colors"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Nueva categoría
          </button>
        </div>
      </div>

      {/* Vista previa visual en vivo de la Tira Superior */}
      {!loading && (
        <div className="mb-6 bg-white border border-[#E8DDD0] p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-body text-xs tracking-widest uppercase font-semibold text-[#2C2420]">
                Vista previa de tu tira superior en la web ({tiraPrincipal.length} visibles)
              </h2>
              <p className="font-body text-xs text-[#685E57] mt-0.5">
                Usa ← → para cambiar el orden en el menú principal. Las categorías apagadas o con 0
                productos activos no salen en la web.
              </p>
            </div>
          </div>
          {tiraPrincipal.length === 0 ? (
            <p className="font-body text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2">
              No hay categorías principales visibles todavía.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {tiraPrincipal.map((cat, idx) => {
                const subCount = categorias.filter(
                  (h) => h.parent_id === cat.id && h.activo && h.mostrar_en_menu !== false,
                ).length;
                return (
                  <div
                    key={cat.id}
                    className="inline-flex items-center gap-1.5 bg-[#FAF8F5] border border-[#E8DDD0] px-2.5 py-1.5 rounded-sm"
                  >
                    <button
                      type="button"
                      onClick={() => handleReorder(cat, "up")}
                      disabled={idx === 0}
                      title="Mover a la izquierda"
                      className="p-0.5 text-[#685E57] hover:text-[#2C2420] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-body text-[11px] uppercase tracking-wider text-[#2C2420] font-medium">
                      {cat.nombre}
                      {subCount > 0 && (
                        <span className="text-[#8A7A6E] font-normal ml-1">({subCount})</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleReorder(cat, "down")}
                      disabled={idx === tiraPrincipal.length - 1}
                      title="Mover a la derecha"
                      className="p-0.5 text-[#685E57] hover:text-[#2C2420] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!loading && (
        <p className="font-body text-xs text-[#8A7A6E] mb-4">
          {categorias.length}{" "}
          {categorias.length === 1 ? "categoría registrada" : "categorías registradas"}
        </p>
      )}

      {/* Tabla */}
      <div className="hidden md:block bg-white border border-[#E8DDD0] overflow-x-auto">
        <table className="w-full min-w-[850px]">
          <thead>
            <tr className="border-b border-[#E8DDD0] bg-[#FDFAF6]">
              <th className="px-4 py-3 text-left w-16" />
              <th className="px-4 py-3 text-left font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Nombre
              </th>
              <th className="px-4 py-3 text-left font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Slug
              </th>
              <th className="px-4 py-3 text-left font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Tipo
              </th>
              <th className="px-4 py-3 text-left font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Productos
              </th>
              <th className="px-4 py-3 text-center font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Orden
              </th>
              <th className="px-4 py-3 text-center font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Activo
              </th>
              <th className="px-4 py-3 text-center font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Barra PC
              </th>
              <th className="px-4 py-3 text-right font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton />
            ) : treeData.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center font-body text-sm text-[#8A7A6E]">
                  No hay categorías aún. Crea la primera con el botón de arriba.
                </td>
              </tr>
            ) : (
              treeData.map((cat) => {
                const isChild = !!cat.parent_id;
                const parentCatName = isChild
                  ? categorias.find((c) => c.id === cat.parent_id)?.nombre
                  : null;
                const conteo = conteosProductos[cat.id] ?? { directos: 0, hijas: 0, total: 0 };
                const inactivos = conteosInactivos[cat.id] ?? { directos: 0, hijas: 0, total: 0 };
                const tieneSubcategorias =
                  !isChild && categorias.some((c) => c.parent_id === cat.id);
                const padreCat = isChild
                  ? categorias.find((c) => c.id === cat.parent_id)
                  : undefined;
                const exenta =
                  padreCat?.slug === "complementos" ||
                  padreCat?.slug === "orquideas" ||
                  cat.slug === "complementos" ||
                  cat.slug === "orquideas";
                const visibleEnWeb =
                  cat.activo &&
                  (!isChild || Boolean(padreCat?.activo)) &&
                  (conteo.total > 0 || exenta);

                // Encontrar index en su propio nivel para habilitar/deshabilitar reordenar
                const levelCats = categorias.filter((c) => c.parent_id === cat.parent_id);
                const idxInLevel = levelCats.findIndex((c) => c.id === cat.id);
                const isFirst = idxInLevel === 0;
                const isLast = idxInLevel === levelCats.length - 1;

                return (
                  <tr
                    key={cat.id}
                    className="border-b border-[#E8DDD0] hover:bg-[#FDFAF6]/50 transition-colors"
                  >
                    {/* Portada */}
                    <td className="px-4 py-3">
                      <div className="w-12 h-12 bg-[#F5EFE6] overflow-hidden flex-shrink-0 border border-[#E8DDD0]/50 rounded-sm">
                        {cat.imagen_url ? (
                          <img
                            src={imagenUrl(cat.imagen_url, 480)}
                            alt={cat.nombre}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            onError={(e) => {
                              if (e.currentTarget.dataset.fallbackTried === "true") {
                                e.currentTarget.style.display = "none";
                                return;
                              }
                              onImageThumbError(e, cat.imagen_url);
                            }}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ImageOff className="h-4 w-4 text-[#E8DDD0]" strokeWidth={1.5} />
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Nombre */}
                    <td className="px-4 py-3">
                      <p
                        className={`font-body text-sm text-[#2C2420] ${isChild ? "pl-6 font-light text-[#8A7A6E]" : "font-semibold"}`}
                      >
                        {isChild && <span className="mr-1 text-[#C4956A]">↳</span>}
                        {cat.nombre}
                      </p>
                    </td>

                    {/* Slug */}
                    <td className="px-4 py-3">
                      <code className="font-body text-xs text-[#8A7A6E] bg-[#F5EFE6] px-1.5 py-0.5 rounded-sm">
                        {cat.slug}
                      </code>
                    </td>

                    {/* Tipo */}
                    <td className="px-4 py-3 text-xs font-body text-[#8A7A6E]">
                      {isChild ? (
                        <span>
                          Subcategoría de{" "}
                          <strong className="text-[#2C2420] font-normal">{parentCatName}</strong>
                        </span>
                      ) : (
                        <span className="font-medium text-[#C4956A]">Principal</span>
                      )}
                    </td>

                    {/* Productos activos */}
                    <td className="px-4 py-3 text-xs font-body text-[#2C2420]">
                      <div className="flex flex-col gap-1 items-start">
                        <span>
                          <strong>{conteo.total}</strong>{" "}
                          {conteo.total === 1 ? "activo" : "activos"}
                          {inactivos.total > 0 && (
                            <span className="text-[#8A7A6E] ml-1">
                              ({inactivos.total} inactivos)
                            </span>
                          )}
                          {tieneSubcategorias && (
                            <span className="text-[#8A7A6E] ml-1">
                              · {conteo.directos} directos + {conteo.hijas} hijas
                            </span>
                          )}
                        </span>
                        {!cat.activo ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-neutral-100 border border-neutral-300 text-neutral-700 font-body text-[11px] font-medium">
                            Apagada manualmente (oculta)
                          </span>
                        ) : !visibleEnWeb ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 font-body text-[11px] font-medium">
                              Oculta: 0 activos
                              {inactivos.total > 0 ? ` (${inactivos.total} borradores)` : ""}
                            </span>
                            {inactivos.total > 0 && (
                              <Link
                                to="/admin/productos"
                                className="text-[11px] underline text-[#A34E55] hover:text-[#2C2420]"
                              >
                                Revisar
                              </Link>
                            )}
                          </div>
                        ) : cat.mostrar_en_menu === false ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-blue-50 border border-blue-200 text-blue-800 font-body text-[11px] font-medium">
                            Solo enlace/móvil (oculta en PC)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-[#EEF5EC] border border-[#CDE3C8] text-[#35632B] font-body text-[11px] font-medium">
                            {isChild ? "Visible en desplegable" : "Visible en tira"}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Orden ↑↓ */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => handleReorder(cat, "up")}
                          disabled={isFirst}
                          className="p-1 border border-[#E8DDD0] hover:border-[#C4956A] hover:bg-white text-[#8A7A6E] disabled:opacity-30 disabled:hover:border-[#E8DDD0] transition-colors"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleReorder(cat, "down")}
                          disabled={isLast}
                          className="p-1 border border-[#E8DDD0] hover:border-[#C4956A] hover:bg-white text-[#8A7A6E] disabled:opacity-30 disabled:hover:border-[#E8DDD0] transition-colors"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    {/* Toggle activo */}
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => handleToggleActivo(cat)}
                        disabled={togglingId === cat.id}
                        className="inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        title={cat.activo ? "Desactivar" : "Activar"}
                      >
                        {togglingId === cat.id ? (
                          <Loader2
                            className="h-6 w-6 text-[#C4956A] animate-spin mx-auto"
                            strokeWidth={1.5}
                          />
                        ) : cat.activo ? (
                          <>
                            <ToggleRight className="h-6 w-6 text-[#C4956A]" strokeWidth={1.5} />
                            <span className="font-body text-[11px] text-[#35632B]">Activa</span>
                          </>
                        ) : (
                          <>
                            <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                            <span className="font-body text-[11px] text-[#685E57]">Oculta</span>
                          </>
                        )}
                      </button>
                    </td>

                    {/* Toggle Barra PC */}
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => handleToggleMenu(cat)}
                        disabled={togglingId === cat.id}
                        className="inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        title={
                          cat.mostrar_en_menu !== false
                            ? "Ocultar solo de la barra superior PC"
                            : "Mostrar en barra superior PC"
                        }
                      >
                        {cat.mostrar_en_menu !== false ? (
                          <>
                            <ToggleRight className="h-6 w-6 text-[#2C2420]" strokeWidth={1.5} />
                            <span className="font-body text-[11px] text-[#2C2420]">Sí</span>
                          </>
                        ) : (
                          <>
                            <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                            <span className="font-body text-[11px] text-[#685E57]">No</span>
                          </>
                        )}
                      </button>
                    </td>

                    {/* Acciones */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setEditando(cat)}
                          className="p-1.5 text-[#8A7A6E] hover:text-[#C4956A] transition-colors"
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                        <button
                          onClick={() => setEliminando(cat)}
                          className="p-1.5 text-[#8A7A6E] hover:text-red-500 transition-colors"
                          title="Eliminar"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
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
      <div className="md:hidden mt-4 space-y-4">
        {loading ? (
          [1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E8DDD0] p-4 rounded-lg animate-pulse flex gap-3"
            >
              <div className="w-16 h-16 bg-[#F5EFE6] rounded-md flex-shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-4 bg-[#F5EFE6] rounded w-3/4" />
                <div className="h-3 bg-[#F5EFE6] rounded w-1/2" />
              </div>
            </div>
          ))
        ) : treeData.length === 0 ? (
          <div className="bg-white border border-[#E8DDD0] p-8 text-center font-body text-sm text-[#8A7A6E] rounded-lg">
            No hay categorías aún. Crea la primera con el botón de arriba.
          </div>
        ) : (
          treeData.map((cat) => {
            const isChild = !!cat.parent_id;
            const parentCatName = isChild
              ? categorias.find((c) => c.id === cat.parent_id)?.nombre
              : null;
            const conteo = conteosProductos[cat.id] ?? { directos: 0, hijas: 0, total: 0 };
            const inactivos = conteosInactivos[cat.id] ?? { directos: 0, hijas: 0, total: 0 };
            const tieneSubcategorias = !isChild && categorias.some((c) => c.parent_id === cat.id);

            // Encontrar index en su propio nivel para habilitar/deshabilitar reordenar
            const levelCats = categorias.filter((c) => c.parent_id === cat.parent_id);
            const idxInLevel = levelCats.findIndex((c) => c.id === cat.id);
            const isFirst = idxInLevel === 0;
            const isLast = idxInLevel === levelCats.length - 1;

            return (
              <div
                key={cat.id}
                className={`bg-white border border-[#E8DDD0] p-4 rounded flex flex-col gap-3 transition-colors ${
                  isChild ? "ml-6 border-l-2 border-l-[#C4956A] pl-4" : ""
                }`}
              >
                <div className="flex gap-3">
                  {/* Portada */}
                  <div className="w-12 h-12 bg-[#F5EFE6] overflow-hidden flex-shrink-0 border border-[#E8DDD0]/50 rounded-sm">
                    {cat.imagen_url ? (
                      <img
                        src={imagenUrl(cat.imagen_url, 480)}
                        alt={cat.nombre}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        onError={(e) => {
                          if (e.currentTarget.dataset.fallbackTried === "true") {
                            e.currentTarget.style.display = "none";
                            return;
                          }
                          onImageThumbError(e, cat.imagen_url);
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <ImageOff className="h-4 w-4 text-[#E8DDD0]" strokeWidth={1.5} />
                      </div>
                    )}
                  </div>

                  {/* Detalles */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <h3 className="font-body text-sm text-[#2C2420] font-semibold truncate">
                        {cat.nombre}
                      </h3>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <code className="font-body text-[10px] text-[#8A7A6E] bg-[#F5EFE6] px-1.5 py-0.5 rounded-sm">
                          {cat.slug}
                        </code>
                        <span className="font-body text-[10px] text-[#8A7A6E]">
                          {isChild ? `Sub de ${parentCatName}` : "Principal"}
                        </span>
                        <span className="font-body text-[10px] text-[#2C2420]">
                          · <strong>{conteo.total}</strong>{" "}
                          {conteo.total === 1 ? "activo" : "activos"}
                          {tieneSubcategorias
                            ? ` (${conteo.directos} directos + ${conteo.hijas} hijas)`
                            : ""}
                        </span>
                      </div>
                      {!cat.activo ? (
                        <div className="mt-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-neutral-100 border border-neutral-300 text-neutral-700 font-body text-[10px] font-medium">
                            Apagada manualmente (oculta)
                          </span>
                        </div>
                      ) : (
                        conteo.total === 0 && (
                          <div className="mt-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 font-body text-[10px] font-medium">
                              Oculta: 0 activos
                              {inactivos.total > 0 ? ` (${inactivos.total} borradores)` : ""}
                            </span>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* Controles de orden, estado y acciones */}
                <div className="flex items-center justify-between border-t border-[#F5EFE6] pt-3 mt-1 flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    {/* Orden */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleReorder(cat, "up")}
                        disabled={isFirst}
                        className="p-1 border border-[#E8DDD0] hover:border-[#C4956A] hover:bg-white text-[#8A7A6E] disabled:opacity-30 disabled:hover:border-[#E8DDD0] transition-colors"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleReorder(cat, "down")}
                        disabled={isLast}
                        className="p-1 border border-[#E8DDD0] hover:border-[#C4956A] hover:bg-white text-[#8A7A6E] disabled:opacity-30 disabled:hover:border-[#E8DDD0] transition-colors"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Toggle activo + Barra PC */}
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-body text-xs text-[#8A7A6E]">Activo:</span>
                        <button
                          onClick={() => handleToggleActivo(cat)}
                          disabled={togglingId === cat.id}
                          className="transition-colors disabled:opacity-50"
                        >
                          {togglingId === cat.id ? (
                            <Loader2
                              className="h-5 w-5 text-[#C4956A] animate-spin"
                              strokeWidth={1.5}
                            />
                          ) : cat.activo ? (
                            <ToggleRight className="h-6 w-6 text-[#C4956A]" strokeWidth={1.5} />
                          ) : (
                            <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-body text-xs text-[#8A7A6E]">PC:</span>
                        <button
                          onClick={() => handleToggleMenu(cat)}
                          disabled={togglingId === cat.id}
                          className="transition-colors disabled:opacity-50"
                        >
                          {cat.mostrar_en_menu !== false ? (
                            <ToggleRight className="h-6 w-6 text-[#2C2420]" strokeWidth={1.5} />
                          ) : (
                            <ToggleLeft className="h-6 w-6 text-[#8A7A6E]" strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setEditando(cat)}
                      className="flex items-center gap-1 px-2.5 py-1 border border-[#E8DDD0] hover:border-[#C4956A] font-body text-xs text-[#8A7A6E] hover:text-[#C4956A] transition-colors rounded"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Editar
                    </button>
                    <button
                      onClick={() => setEliminando(cat)}
                      className="flex items-center gap-1 px-2.5 py-1 border border-red-100 hover:border-red-500 font-body text-xs text-red-400 hover:text-red-500 transition-colors rounded"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Eliminar
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modales */}
      {showCreate && (
        <CategoriaForm
          titulo="Nueva categoría"
          initial={EMPTY_FORM}
          parents={parentCategories}
          saving={saving}
          onClose={() => setShowCreate(false)}
          onSave={handleCreate}
        />
      )}

      {editando && (
        <CategoriaForm
          titulo="Editar categoría"
          initial={{
            nombre: editando.nombre,
            slug: editando.slug,
            descripcion: editando.descripcion ?? "",
            imagen_url: editando.imagen_url ?? "",
            parent_id: editando.parent_id ?? "",
            activo: editando.activo,
            mostrar_en_menu: editando.mostrar_en_menu !== false,
          }}
          parents={parentCategories.filter((c) => c.id !== editando.id)} // Evitar auto-dependencia
          saving={saving}
          onClose={() => setEditando(null)}
          onSave={handleEdit}
        />
      )}

      {eliminando && (
        <ConfirmDelete
          nombre={eliminando.nombre}
          onConfirm={handleDelete}
          onCancel={() => setEliminando(null)}
        />
      )}
    </div>
  );
}
