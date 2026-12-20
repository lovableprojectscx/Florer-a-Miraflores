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
import {
  DEFAULT_HORARIOS_CONFIG,
  formatHoraCorte,
  resolveHorariosConfig,
} from "@/lib/checkout-schema";
import { AdminDatePicker } from "@/components/AdminDatePicker";
import { buildWhatsappContactoUrl, DEFAULT_WHATSAPP_CONTACTO_MENSAJE } from "@/lib/whatsapp-pedido";
import type { AnuncioBarraItem, ConfigRow, HorariosConfig } from "@/types/database";

export const Route = createFileRoute("/admin/config")({
  head: () => ({ meta: [{ title: "Configuracion | Admin Floreria Miraflores" }] }),
  component: ConfigPage,
});

// --- Tipos ---

const DIAS_SEMANA: ReadonlyArray<{ num: number; label: string }> = [
  { num: 0, label: "Dom" },
  { num: 1, label: "Lun" },
  { num: 2, label: "Mar" },
  { num: 3, label: "Mié" },
  { num: 4, label: "Jue" },
  { num: 5, label: "Vie" },
  { num: 6, label: "Sáb" },
];

const HORAS_CORTE_OPCIONES = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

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
  horarios_config: HorariosConfig;
  delivery_gratis_desde: string;
  instagram_url: string;
  tiktok_url: string;
  facebook_url: string;
  google_reviews_url: string;
  google_rating: string;
  google_reviews_count: string;
  mostrar_resenas_home: boolean;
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
  horarios_config: DEFAULT_HORARIOS_CONFIG,
  delivery_gratis_desde: "",
  instagram_url: "",
  tiktok_url: "",
  facebook_url: "",
  google_reviews_url: "",
  google_rating: "",
  google_reviews_count: "",
  mostrar_resenas_home: true,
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
    horarios_config: resolveHorariosConfig(r.horarios_config),
    delivery_gratis_desde: r.delivery_gratis_desde != null ? String(r.delivery_gratis_desde) : "",
    instagram_url: r.instagram_url ?? "",
    tiktok_url: r.tiktok_url ?? "",
    facebook_url: r.facebook_url ?? "",
    google_reviews_url: r.google_reviews_url ?? "",
    google_rating: r.google_rating != null ? String(r.google_rating) : "",
    google_reviews_count: r.google_reviews_count != null ? String(r.google_reviews_count) : "",
    mostrar_resenas_home: r.mostrar_resenas_home ?? true,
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
  step,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  step?: string;
  min?: string;
  max?: string;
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
        step={step}
        min={min}
        max={max}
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
  const [nuevaFechaBloqueada, setNuevaFechaBloqueada] = useState("");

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
    const ratingNum = form.google_rating.trim() ? Number(form.google_rating) : null;
    const countNum = form.google_reviews_count.trim() ? Number(form.google_reviews_count) : null;
    const umbralGratisNum = form.delivery_gratis_desde.trim()
      ? Number(form.delivery_gratis_desde)
      : null;

    if (umbralGratisNum !== null && (!Number.isFinite(umbralGratisNum) || umbralGratisNum <= 0)) {
      setSaving(false);
      setError("El monto mínimo para delivery gratis debe ser mayor a 0.");
      return;
    }

    if (!form.horarios_config.franjas.some((f) => f.activo)) {
      setSaving(false);
      setError("Debe haber al menos una franja horaria de entrega activa.");
      return;
    }

    if (form.horarios_config.dias_bloqueados.length >= 7) {
      setSaving(false);
      setError("Debe quedar al menos un día de la semana activo para repartos.");
      return;
    }

    if (ratingNum !== null && (!Number.isFinite(ratingNum) || ratingNum < 0 || ratingNum > 5)) {
      setSaving(false);
      setError("La calificación de Google debe estar entre 0 y 5 (ej. 4.8).");
      return;
    }

    const googleUrlTrimmed = form.google_reviews_url.trim();
    if (googleUrlTrimmed && !/^https?:\/\//i.test(googleUrlTrimmed)) {
      setSaving(false);
      setError("La URL de Google Reviews debe empezar con https://.");
      return;
    }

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
      horarios_config: resolveHorariosConfig(form.horarios_config),
      delivery_gratis_desde: umbralGratisNum,
      instagram_url: form.instagram_url.trim() || null,
      tiktok_url: form.tiktok_url.trim() || null,
      facebook_url: form.facebook_url.trim() || null,
      google_reviews_url: form.google_reviews_url.trim() || null,
      google_rating: ratingNum !== null && Number.isFinite(ratingNum) ? ratingNum : null,
      google_reviews_count:
        countNum !== null && Number.isInteger(countNum) && countNum >= 0 ? countNum : null,
      mostrar_resenas_home: form.mostrar_resenas_home,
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

          {/* Horarios y reglas de entrega */}
          <section className="bg-white border border-[#E8DDD0] p-6 space-y-5">
            <div>
              <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Horarios y Reglas de Entrega
              </h2>
              <p className="mt-1 font-body text-xs text-[#8A7A6E]">
                Controla el corte de entrega mismo día, las franjas habilitadas en checkout y fechas
                o días sin reparto.
              </p>
            </div>

            <div>
              <Field
                label="Delivery gratis a partir de (S/ — opcional)"
                value={form.delivery_gratis_desde}
                onChange={set("delivery_gratis_desde")}
                placeholder="Ej. 200 (dejar vacío para desactivar)"
                type="number"
                step="1"
                min="1"
              />
              <p className="mt-1.5 font-body text-xs text-[#8A7A6E]">
                Si el subtotal del pedido alcanza este monto, el envío se calcula automáticamente en
                S/ 0.00 en checkout y en el servidor.
              </p>
            </div>

            <div>
              <label className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-1.5">
                Hora límite para entrega el mismo día (Hora Lima)
              </label>
              <select
                value={form.horarios_config.corte_mismo_dia_hora}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    horarios_config: {
                      ...prev.horarios_config,
                      corte_mismo_dia_hora: Number(e.target.value),
                    },
                  }))
                }
                className="w-full h-10 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420] outline-none focus:border-[#C4956A]"
              >
                {HORAS_CORTE_OPCIONES.map((h) => (
                  <option key={h} value={h}>
                    {formatHoraCorte(h)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              <span className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                Franjas horarias de entrega
              </span>
              {form.horarios_config.franjas.map((franja, idx) => (
                <div
                  key={franja.value}
                  className="p-3 bg-[#FDFAF6] border border-[#E8DDD0] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-body text-xs uppercase tracking-wider text-[#5C4D42] font-medium">
                      Turno: {franja.value}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={franja.activo}
                      aria-label={`Activar franja ${franja.value}`}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          horarios_config: {
                            ...prev.horarios_config,
                            franjas: prev.horarios_config.franjas.map((f, i) =>
                              i === idx ? { ...f, activo: !f.activo } : f,
                            ),
                          },
                        }))
                      }
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${franja.activo ? "bg-[#C4956A]" : "bg-[#E8DDD0]"}`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${franja.activo ? "translate-x-4.5" : "translate-x-0.5"}`}
                      />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={franja.label}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          horarios_config: {
                            ...prev.horarios_config,
                            franjas: prev.horarios_config.franjas.map((f, i) =>
                              i === idx ? { ...f, label: e.target.value } : f,
                            ),
                          },
                        }))
                      }
                      className="sm:col-span-2 h-9 px-3 border border-[#E8DDD0] bg-white font-body text-sm text-[#2C2420]"
                    />
                    <select
                      value={franja.hora_corte}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          horarios_config: {
                            ...prev.horarios_config,
                            franjas: prev.horarios_config.franjas.map((f, i) =>
                              i === idx ? { ...f, hora_corte: Number(e.target.value) } : f,
                            ),
                          },
                        }))
                      }
                      className="h-9 px-2.5 border border-[#E8DDD0] bg-white font-body text-xs text-[#2C2420]"
                      title="Hora de corte para elegir este turno el mismo día"
                    >
                      {HORAS_CORTE_OPCIONES.map((h) => (
                        <option key={h} value={h}>
                          Corte: {formatHoraCorte(h)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <span className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2">
                Días de la semana sin reparto
              </span>
              <div className="flex flex-wrap gap-2">
                {DIAS_SEMANA.map((dia) => {
                  const bloqueado = form.horarios_config.dias_bloqueados.includes(dia.num);
                  return (
                    <button
                      key={dia.num}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          horarios_config: {
                            ...prev.horarios_config,
                            dias_bloqueados: bloqueado
                              ? prev.horarios_config.dias_bloqueados.filter((d) => d !== dia.num)
                              : [...prev.horarios_config.dias_bloqueados, dia.num],
                          },
                        }))
                      }
                      className={`px-3 py-1.5 text-xs font-body border rounded transition-colors cursor-pointer ${
                        bloqueado
                          ? "bg-red-50 text-red-700 border-red-300 font-medium"
                          : "bg-white text-[#5C4D42] border-[#E8DDD0] hover:border-[#2C2420]"
                      }`}
                    >
                      {dia.label} {bloqueado ? "✕" : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2">
                Fechas bloqueadas (feriados o días sin reparto)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <AdminDatePicker
                  id="config_fecha_bloqueada"
                  ariaLabel="Seleccionar fecha a bloquear"
                  value={nuevaFechaBloqueada}
                  onChange={setNuevaFechaBloqueada}
                  placeholder="Elegir fecha..."
                  clearable={false}
                  className="w-56"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(nuevaFechaBloqueada)) return;
                    setForm((prev) => ({
                      ...prev,
                      horarios_config: {
                        ...prev.horarios_config,
                        fechas_bloqueadas: Array.from(
                          new Set([...prev.horarios_config.fechas_bloqueadas, nuevaFechaBloqueada]),
                        ).sort(),
                      },
                    }));
                    setNuevaFechaBloqueada("");
                  }}
                  className="h-10 px-4 bg-[#2C2420] text-white text-xs font-body uppercase tracking-wider hover:bg-[#2C2420]/80 cursor-pointer"
                >
                  Bloquear fecha
                </button>
              </div>
              {form.horarios_config.fechas_bloqueadas.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {form.horarios_config.fechas_bloqueadas.map((f) => (
                    <span
                      key={f}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-50 border border-red-200 text-red-800 text-xs font-body rounded"
                    >
                      {f}
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            horarios_config: {
                              ...prev.horarios_config,
                              fechas_bloqueadas: prev.horarios_config.fechas_bloqueadas.filter(
                                (item) => item !== f,
                              ),
                            },
                          }))
                        }
                        aria-label={`Desbloquear fecha ${f}`}
                        className="hover:text-red-950 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Reseñas Google */}
          <section className="bg-white border border-[#E8DDD0] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-body text-xs tracking-widest uppercase text-[#8A7A6E]">
                  Reseñas de Google (Home)
                </h2>
                <p className="mt-1 font-body text-xs text-[#8A7A6E]">
                  Controla si se muestran reseñas en portada y sus métricas visibles.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.mostrar_resenas_home}
                aria-label="Mostrar reseñas en portada"
                onClick={() => set("mostrar_resenas_home")(!form.mostrar_resenas_home)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors cursor-pointer ${form.mostrar_resenas_home ? "bg-[#C4956A]" : "bg-[#E8DDD0]"}`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${form.mostrar_resenas_home ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
            </div>
            <Field
              label="URL de Google Reviews"
              value={form.google_reviews_url}
              onChange={set("google_reviews_url")}
              placeholder="https://g.page/r/..."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label="Calificación promedio (ej. 4.8)"
                value={form.google_rating}
                onChange={set("google_rating")}
                placeholder="4.8"
                type="number"
                step="0.1"
                min="0"
                max="5"
              />
              <Field
                label="Cantidad total de reseñas"
                value={form.google_reviews_count}
                onChange={set("google_reviews_count")}
                placeholder="129"
                type="number"
                step="1"
                min="0"
              />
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
