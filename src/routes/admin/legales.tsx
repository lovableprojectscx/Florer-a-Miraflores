import { useState, useEffect, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Eye, FileText, Loader2, Pencil, Save } from "lucide-react";
import { clearQueryCache, getAdminPaginasLegales, savePaginaLegal } from "@/lib/queries";
import { LegalDocumentView } from "@/components/LegalDocumentView";
import type { PaginaLegalRow, PaginaLegalSlug } from "@/types/database";

export const Route = createFileRoute("/admin/legales")({
  head: () => ({ meta: [{ title: "Páginas Legales | Admin Florería Miraflores" }] }),
  component: LegalesAdminPage,
});

const TABS: ReadonlyArray<{ slug: PaginaLegalSlug; label: string; route: string }> = [
  { slug: "terminos", label: "Términos y condiciones", route: "/terminos" },
  { slug: "privacidad", label: "Política de privacidad", route: "/privacidad" },
  {
    slug: "cambios-y-devoluciones",
    label: "Cambios y devoluciones",
    route: "/cambios-y-devoluciones",
  },
];

function LegalesAdminPage() {
  const [paginas, setPaginas] = useState<Record<string, PaginaLegalRow>>({});
  const [activeSlug, setActiveSlug] = useState<PaginaLegalSlug>("terminos");
  const [titulo, setTitulo] = useState("");
  const [ultimaActualizacion, setUltimaActualizacion] = useState("");
  const [contenido, setContenido] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await getAdminPaginasLegales();
      const map: Record<string, PaginaLegalRow> = {};
      for (const r of rows) map[r.slug] = r;
      setPaginas(map);
      const current = map["terminos"];
      if (current) {
        setTitulo(current.titulo);
        setUltimaActualizacion(current.ultima_actualizacion);
        setContenido(current.contenido_markdown);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar páginas legales");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function handleSelectTab(slug: PaginaLegalSlug) {
    if (slug === activeSlug) return;
    const prevRow = paginas[activeSlug];
    const hasUnsaved =
      prevRow &&
      (titulo !== prevRow.titulo ||
        ultimaActualizacion !== prevRow.ultima_actualizacion ||
        contenido !== prevRow.contenido_markdown);
    if (
      hasUnsaved &&
      !window.confirm(
        "Tienes cambios sin guardar en este documento. ¿Cambiar de pestaña igualmente?",
      )
    ) {
      return;
    }

    setActiveSlug(slug);
    setSaved(false);
    setError(null);
    const row = paginas[slug];
    if (row) {
      setTitulo(row.titulo);
      setUltimaActualizacion(row.ultima_actualizacion);
      setContenido(row.contenido_markdown);
    } else {
      const tab = TABS.find((t) => t.slug === slug);
      setTitulo(tab?.label ?? "");
      setUltimaActualizacion("");
      setContenido("");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!titulo.trim() || !contenido.trim()) {
      setError("El título y el contenido son obligatorios.");
      return;
    }

    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await savePaginaLegal({
        slug: activeSlug,
        titulo: titulo.trim(),
        ultima_actualizacion: ultimaActualizacion.trim(),
        contenido_markdown: contenido,
      });
      setPaginas((prev) => ({ ...prev, [activeSlug]: updated }));
      clearQueryCache("paginas_legales");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  const activeTab = TABS.find((t) => t.slug === activeSlug) ?? TABS[0];

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FDFAF6] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#C4956A]" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FDFAF6]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 md:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8DDD0] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-6 w-6 text-[#2C2420]" strokeWidth={1.5} />
              <h1 className="font-display text-3xl text-[#2C2420]">Páginas Legales</h1>
            </div>
            <p className="font-body text-sm text-[#8A7A6E] mt-1">
              Edita Términos y condiciones, Política de privacidad y Política de cambios sin tocar
              código.
            </p>
          </div>
          <a
            href={activeTab.route}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E8DDD0] text-xs font-body uppercase tracking-wider text-[#2C2420] hover:border-[#2C2420] transition-colors"
          >
            Ver en la web <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Selector de documento */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const isActive = tab.slug === activeSlug;
            return (
              <button
                key={tab.slug}
                type="button"
                onClick={() => handleSelectTab(tab.slug)}
                className={`px-4 py-2 text-xs font-body uppercase tracking-wider border transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#2C2420] text-white border-[#2C2420]"
                    : "bg-white text-[#5C4D42] border-[#E8DDD0] hover:border-[#2C2420]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 font-body text-sm text-red-700">
            {error}
          </div>
        )}
        {saved && (
          <div className="p-4 bg-green-50 border border-green-200 font-body text-sm text-green-700">
            Documento guardado y publicado en la tienda correctamente.
          </div>
        )}

        <form onSubmit={handleSave} className="bg-white border border-[#E8DDD0] p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Título del documento
              </label>
              <input
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="w-full h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
              />
            </div>
            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Texto de última actualización
              </label>
              <input
                type="text"
                value={ultimaActualizacion}
                onChange={(e) => setUltimaActualizacion(e.target.value)}
                placeholder="Ej: 18 de diciembre de 2026"
                className="w-full h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Contenido (Markdown: usa ## para títulos, **negrita** y - para listas)
              </label>
              <div className="inline-flex border border-[#E8DDD0] rounded overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className={`px-3 py-1 text-xs font-body flex items-center gap-1 cursor-pointer ${
                    !previewMode ? "bg-[#2C2420] text-white" : "bg-white text-[#5C4D42]"
                  }`}
                >
                  <Pencil className="h-3 w-3" /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(true)}
                  className={`px-3 py-1 text-xs font-body flex items-center gap-1 cursor-pointer ${
                    previewMode ? "bg-[#2C2420] text-white" : "bg-white text-[#5C4D42]"
                  }`}
                >
                  <Eye className="h-3 w-3" /> Vista previa
                </button>
              </div>
            </div>

            {previewMode ? (
              <div className="border border-[#E8DDD0] bg-[#FDFAF6] p-4 max-h-[540px] overflow-y-auto">
                <LegalDocumentView
                  pagina={{
                    slug: activeSlug,
                    titulo,
                    ultima_actualizacion: ultimaActualizacion,
                    contenido_markdown: contenido,
                    updated_at: new Date().toISOString(),
                  }}
                  fallback={null}
                />
              </div>
            ) : (
              <textarea
                rows={18}
                value={contenido}
                onChange={(e) => setContenido(e.target.value)}
                className="w-full p-3.5 border border-[#E8DDD0] bg-white font-mono text-xs sm:text-sm text-[#2C2420] outline-none focus:border-[#C4956A] leading-relaxed"
              />
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-8 bg-[#2C2420] text-white font-body text-[11px] tracking-widest uppercase hover:bg-[#2C2420]/80 disabled:opacity-40 transition-colors flex items-center gap-2 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" strokeWidth={1.5} />
              )}
              Guardar cambios
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
