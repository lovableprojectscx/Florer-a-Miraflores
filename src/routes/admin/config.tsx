import { useState, useEffect, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, ExternalLink, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearQueryCache } from "@/lib/queries";
import {
  DEFAULT_ANUNCIO_BG,
  DEFAULT_ANUNCIO_COLOR,
  sanitizeAnnouncementLink,
  sanitizeHexColor,
} from "@/components/AnnouncementBar";
import { buildWhatsappContactoUrl, DEFAULT_WHATSAPP_CONTACTO_MENSAJE } from "@/lib/whatsapp-pedido";
import type { AnuncioBarraItem, ConfigRow } from "@/types/database";

export const Route = createFileRoute("/admin/config")({
  head: () => ({ meta: [{ title: "Configuracion | Admin Floreria Miraflores" }] }),
  component: ConfigPage,
});

// --- Tipos ---

interface FormState {
  whatsapp: string;
  whatsapp_pedidos: string;
  whatsapp_mensaje_contacto: string;
  correo: string;
  horario: string;
  anuncio_barra_activo: boolean;
  anuncio_barra_mensajes: AnuncioBarraItem[];
  anuncio_barra_bg: string;
  anuncio_barra_color: string;
  instagram_url: string;
  tiktok_url: string;
  facebook_url: string;
  libro_reclamaciones_activo: boolean;
}

const EMPTY: FormState = {
  whatsapp: "",
  whatsapp_pedidos: "",
  whatsapp_mensaje_contacto: "",
  correo: "",
  horario: "",
  anuncio_barra_activo: true,
  anuncio_barra_mensajes: [{ texto: "", link: "" }],
  anuncio_barra_bg: DEFAULT_ANUNCIO_BG,
  anuncio_barra_color: DEFAULT_ANUNCIO_COLOR,
  instagram_url: "",
  tiktok_url: "",
  facebook_url: "",
  libro_reclamaciones_activo: false,
};

function rowToForm(r: ConfigRow): FormState {
  const mensajes: AnuncioBarraItem[] =
    Array.isArray(r.anuncio_barra_mensajes) && r.anuncio_barra_mensajes.length > 0
      ? r.anuncio_barra_mensajes.map((m) => ({
          texto: m?.texto ?? "",
          link: m?.link ?? "",
        }))
      : r.anuncio_barra
        ? [{ texto: r.anuncio_barra, link: "" }]
        : [{ texto: "", link: "" }];

  return {
    whatsapp: r.whatsapp ?? "",
    whatsapp_pedidos: r.whatsapp_pedidos ?? "",
    whatsapp_mensaje_contacto: r.whatsapp_mensaje_contacto ?? "",
    correo: r.correo ?? "",
    horario: r.horario ?? "",
    anuncio_barra_activo: r.anuncio_barra_activo ?? true,
    anuncio_barra_mensajes: mensajes,
    anuncio_barra_bg: r.anuncio_barra_bg ?? DEFAULT_ANUNCIO_BG,
    anuncio_barra_color: r.anuncio_barra_color ?? DEFAULT_ANUNCIO_COLOR,
    instagram_url: r.instagram_url ?? "",
    tiktok_url: r.tiktok_url ?? "",
    facebook_url: r.facebook_url ?? "",
    libro_reclamaciones_activo: r.libro_reclamaciones_activo ?? false,
  };
}

// --- Field helper ---

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors"
      />
    </div>
  );
}

// --- Pagina ---

function ConfigPage() {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [configId, setConfigId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase.from("config").select("*").maybeSingle();
      if (err) throw new Error(err.message);
      if (data) {
        setConfigId(data.id);
        setForm(rowToForm(data));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar config");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function set<K extends keyof FormState>(key: K) {
    return (value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateMensaje(index: number, patch: Partial<AnuncioBarraItem>) {
    setForm((prev) => ({
      ...prev,
      anuncio_barra_mensajes: prev.anuncio_barra_mensajes.map((m, i) =>
        i === index ? { ...m, ...patch } : m,
      ),
    }));
  }

  function addMensaje() {
    setForm((prev) => ({
      ...prev,
      anuncio_barra_mensajes: [...prev.anuncio_barra_mensajes, { texto: "", link: "" }],
    }));
  }

  function removeMensaje(index: number) {
    setForm((prev) => {
      const next = prev.anuncio_barra_mensajes.filter((_, i) => i !== index);
      return {
        ...prev,
        anuncio_barra_mensajes: next.length > 0 ? next : [{ texto: "", link: "" }],
      };
    });
  }

  function moveMensaje(index: number, delta: -1 | 1) {
    setForm((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.anuncio_barra_mensajes.length) return prev;
      const next = [...prev.anuncio_barra_mensajes];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, anuncio_barra_mensajes: next };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);

    const invalidLink = form.anuncio_barra_mensajes.find(
      (m) => m.link?.trim() && !sanitizeAnnouncementLink(m.link),
    );
    if (invalidLink) {
      setSaving(false);
      setError(
        `El enlace "${invalidLink.link?.trim()}" no es válido. Usa una ruta interna (ej. /catalogo) o una URL completa con https://.`,
      );
      return;
    }

    const mensajesLimpios: AnuncioBarraItem[] = form.anuncio_barra_mensajes
      .map((m) => ({
        texto: m.texto.trim(),
        link: sanitizeAnnouncementLink(m.link),
      }))
      .filter((m) => m.texto.length > 0);

    const bgClean = sanitizeHexColor(form.anuncio_barra_bg, DEFAULT_ANUNCIO_BG);
    const colorClean = sanitizeHexColor(form.anuncio_barra_color, DEFAULT_ANUNCIO_COLOR);

    const payload = {
      whatsapp: form.whatsapp.trim() || null,
      whatsapp_pedidos: form.whatsapp_pedidos.trim() || null,
      whatsapp_mensaje_contacto: form.whatsapp_mensaje_contacto.trim() || null,
      correo: form.correo.trim() || null,
      horario: form.horario.trim() || null,
      anuncio_barra: mensajesLimpios[0]?.texto ?? null,
      anuncio_barra_activo: form.anuncio_barra_activo,
      anuncio_barra_mensajes: mensajesLimpios.length > 0 ? mensajesLimpios : null,
      anuncio_barra_bg: bgClean,
      anuncio_barra_color: colorClean,
      instagram_url: form.instagram_url.trim() || null,
      tiktok_url: form.tiktok_url.trim() || null,
      facebook_url: form.facebook_url.trim() || null,
      libro_reclamaciones_activo: form.libro_reclamaciones_activo,
    };

    try {
      if (configId) {
        const { error: err } = await supabase.from("config").update(payload).eq("id", configId);
        if (err) throw new Error(err.message);
      } else {
        const { data, error: err } = await supabase
          .from("config")
          .insert(payload)
          .select("id")
          .single();
        if (err) throw new Error(err.message);
        setConfigId(data.id);
      }
      clearQueryCache("config");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  const walinkPreview = buildWhatsappContactoUrl(
    form.whatsapp || "+51 939 777 654",
    form.whatsapp_mensaje_contacto,
  );
  const previewText =
    form.anuncio_barra_mensajes.find((m) => m.texto.trim())?.texto.trim() ||
    "Tu mensaje aparecerá aquí en la barra superior";

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FDFAF6] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#C4956A]" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FDFAF6]">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 md:py-8">
        {/* Titulo */}
        <div className="mb-8">
          <h1 className="font-display text-3xl text-[#2C2420]">Configuracion General</h1>
          <p className="font-body text-sm text-[#8A7A6E] mt-1">
            Datos de contacto, Walink, listón superior, redes sociales y ajustes del sitio
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 font-body text-sm text-red-700">
            {error}
          </div>
        )}
        {saved && (
          <div className="mb-6 p-4 bg-green-50 border border-green-200 font-body text-sm text-green-700">
            Configuracion guardada correctamente.
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-8">
          {/* Contacto y Walink */}
          <section className="bg-white border border-[#E8DDD0] p-6">
            <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-5">
              Contacto y WhatsApp (Walink)
            </h2>
            <div className="space-y-4">
              <Field
                label="WhatsApp general (consultas y tienda)"
                value={form.whatsapp}
                onChange={set("whatsapp")}
                placeholder="+51 939 777 654"
              />
              <div>
                <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                  Mensaje prellenado de WhatsApp (Walink web)
                </label>
                <textarea
                  rows={2}
                  value={form.whatsapp_mensaje_contacto}
                  onChange={(e) => set("whatsapp_mensaje_contacto")(e.target.value)}
                  placeholder={DEFAULT_WHATSAPP_CONTACTO_MENSAJE}
                  className="w-full p-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A] transition-colors resize-y"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-body text-[#8A7A6E]">
                  <span>
                    Se aplica automáticamente al botón flotante, cabecera, pie de página y catálogo.
                  </span>
                  <a
                    href={walinkPreview}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#2C2420] underline underline-offset-2 hover:text-[#C4956A]"
                  >
                    Probar enlace <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
              <div>
                <Field
                  label="WhatsApp pedidos y entregas"
                  value={form.whatsapp_pedidos}
                  onChange={set("whatsapp_pedidos")}
                  placeholder="+51 990 937 273"
                />
                <p className="mt-1.5 font-body text-xs text-[#8A7A6E]">
                  Se usa en la pantalla de confirmación de pedido para coordinar entregas o
                  confirmar pedidos.
                </p>
              </div>
              <Field
                label="Correo"
                value={form.correo}
                onChange={set("correo")}
                placeholder="pedidos@floreriamiraflores.com"
                type="email"
              />
              <Field
                label="Horario"
                value={form.horario}
                onChange={set("horario")}
                placeholder="Lunes a Domingo, 9am a 9pm"
              />
            </div>
          </section>

          {/* Liston / Barra de anuncio */}
          <section className="bg-white border border-[#E8DDD0] p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Listón Superior (Barra de Anuncios)
                </h2>
                <p className="mt-1 font-body text-xs text-[#8A7A6E]">
                  Configura uno o varios mensajes rotativos, enlace opcional y colores del listón.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.anuncio_barra_activo}
                aria-label="Activar listón superior"
                onClick={() => set("anuncio_barra_activo")(!form.anuncio_barra_activo)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors cursor-pointer ${form.anuncio_barra_activo ? "bg-[#C4956A]" : "bg-[#E8DDD0]"}`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.anuncio_barra_activo ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
            </div>

            {/* Vista previa en vivo */}
            <div className="border border-[#E8DDD0] overflow-hidden">
              <div
                className="py-2.5 px-4 text-center font-body text-[11px] tracking-[0.2em] uppercase truncate transition-colors"
                style={{
                  backgroundColor: form.anuncio_barra_bg || DEFAULT_ANUNCIO_BG,
                  color: form.anuncio_barra_color || DEFAULT_ANUNCIO_COLOR,
                  opacity: form.anuncio_barra_activo ? 1 : 0.45,
                }}
              >
                {form.anuncio_barra_activo ? previewText : "Listón desactivado (oculto en la web)"}
              </div>
            </div>

            {/* Mensajes rotativos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Mensajes del listón
                </span>
                <button
                  type="button"
                  onClick={addMensaje}
                  className="inline-flex items-center gap-1 text-xs font-body text-[#2C2420] hover:text-[#C4956A] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Agregar mensaje
                </button>
              </div>

              {form.anuncio_barra_mensajes.map((msg, idx) => (
                <div key={idx} className="p-3 bg-[#FDFAF6] border border-[#E8DDD0] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={msg.texto}
                      onChange={(e) => updateMensaje(idx, { texto: e.target.value })}
                      placeholder={`Mensaje ${idx + 1}: Ej. DELIVERY GRATIS MIRAFLORES Y BARRANCO`}
                      className="flex-1 h-9 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
                    />
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveMensaje(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Subir mensaje ${idx + 1}`}
                        className="p-1.5 text-[#8A7A6E] hover:text-[#2C2420] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveMensaje(idx, 1)}
                        disabled={idx === form.anuncio_barra_mensajes.length - 1}
                        aria-label={`Bajar mensaje ${idx + 1}`}
                        className="p-1.5 text-[#8A7A6E] hover:text-[#2C2420] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMensaje(idx)}
                        aria-label={`Eliminar mensaje ${idx + 1}`}
                        className="p-1.5 text-[#8A7A6E] hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={msg.link ?? ""}
                    onChange={(e) => updateMensaje(idx, { link: e.target.value })}
                    placeholder="Enlace opcional (ej. /catalogo o https://...)"
                    className="w-full h-9 px-3 border border-[#E8DDD0] bg-white font-body text-xs text-[#5C4D42] outline-none focus:border-[#C4956A]"
                  />
                </div>
              ))}
            </div>

            {/* Colores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                  Color de fondo
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={sanitizeHexColor(form.anuncio_barra_bg, DEFAULT_ANUNCIO_BG)}
                    onChange={(e) => set("anuncio_barra_bg")(e.target.value)}
                    className="h-10 w-12 border border-[#E8DDD0] bg-white p-1 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.anuncio_barra_bg}
                    onChange={(e) => set("anuncio_barra_bg")(e.target.value)}
                    placeholder={DEFAULT_ANUNCIO_BG}
                    className="flex-1 h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                  Color de texto
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={sanitizeHexColor(form.anuncio_barra_color, DEFAULT_ANUNCIO_COLOR)}
                    onChange={(e) => set("anuncio_barra_color")(e.target.value)}
                    className="h-10 w-12 border border-[#E8DDD0] bg-white p-1 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.anuncio_barra_color}
                    onChange={(e) => set("anuncio_barra_color")(e.target.value)}
                    placeholder={DEFAULT_ANUNCIO_COLOR}
                    className="flex-1 h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Redes sociales */}
          <section className="bg-white border border-[#E8DDD0] p-6">
            <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-5">
              Redes Sociales
            </h2>
            <div className="space-y-4">
              <Field
                label="Instagram URL"
                value={form.instagram_url}
                onChange={set("instagram_url")}
                placeholder="https://www.instagram.com/floreriamirafloreslima"
              />
              <Field
                label="TikTok URL"
                value={form.tiktok_url}
                onChange={set("tiktok_url")}
                placeholder="https://www.tiktok.com/@floreriamirafloreslima"
              />
              <Field
                label="Facebook URL"
                value={form.facebook_url}
                onChange={set("facebook_url")}
                placeholder="https://www.facebook.com/..."
              />
            </div>
          </section>

          {/* Ajustes */}
          <section className="bg-white border border-[#E8DDD0] p-6">
            <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-5">
              Ajustes del Sitio
            </h2>
            <label className="flex items-center gap-3 cursor-pointer">
              <button
                type="button"
                onClick={() => set("libro_reclamaciones_activo")(!form.libro_reclamaciones_activo)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.libro_reclamaciones_activo ? "bg-[#C4956A]" : "bg-[#E8DDD0]"}`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.libro_reclamaciones_activo ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
              <div>
                <p className="font-body text-sm text-[#2C2420]">Libro de Reclamaciones activo</p>
                <p className="font-body text-xs text-[#8A7A6E]">
                  Muestra el enlace al libro de reclamaciones en el footer
                </p>
              </div>
            </label>
          </section>

          {/* Guardar */}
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
