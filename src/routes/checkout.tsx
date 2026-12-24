import { useState, useEffect, useMemo, useRef } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X, CheckCircle2, ShoppingBag, ChevronDown, Clock, MessageCircle } from "lucide-react";

import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { IzipayPaymentModal } from "@/components/IzipayPaymentModal";
import { useCartStore, getCartItemKey } from "@/store/cart";
import { getDistritos, getCategorias, getConfig, crearPedido, validarCupon } from "@/lib/queries";
import { imagenUrl } from "@/lib/image-utils";
import { trackGa4BeginCheckout, trackGa4WhatsappLead } from "@/lib/ga4";
import { captureOrderAttribution } from "@/lib/attribution";
import {
  getMetaAttributionContext,
  trackMetaContact,
  trackMetaInitiateCheckout,
} from "@/lib/meta-pixel";
import {
  createCheckoutSchema,
  getFechaMinima,
  getFranjasActivasConfig,
  getHorariosDisponibles,
  isFechaBloqueada,
  type CheckoutForm,
} from "@/lib/checkout-schema";
import { isIzipayEnabled } from "@/lib/izipay";
import { calcularDeliveryEfectivo } from "@/lib/producto-pricing";
import { notificarPedidoPorCorreo } from "@/lib/order-email";
import {
  TEMPORAL_WHATSAPP_CHECKOUT,
  buildWhatsappCarritoUrl,
  buildWhatsappPedidoUrl,
  resolveWhatsappPedidos,
  type WhatsappPedidoParams,
} from "@/lib/whatsapp-pedido";
import type { DistritoRow, ValidarCuponResult } from "@/types/database";

// ─── Loader ───────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/checkout")({
  loader: async () => {
    const [distritos, categorias, config] = await Promise.all([
      getDistritos().catch(() => [] as DistritoRow[]),
      getCategorias().catch(() => []),
      getConfig().catch(() => null),
    ]);
    return { distritos, categorias, config };
  },
  head: () => ({
    meta: [{ title: "Checkout | Florería Miraflores" }, { name: "robots", content: "noindex" }],
  }),
  component: CheckoutPage,
});

// ─── Página ───────────────────────────────────────────────────────────────────

function CheckoutPage() {
  const { distritos, categorias, config } = Route.useLoaderData();
  const navigate = useNavigate();
  const { items: rawItems, total: rawTotal, vaciarCarrito } = useCartStore();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const items = useMemo(() => (mounted ? rawItems : []), [mounted, rawItems]);

  // Estado local — todos los hooks ANTES de cualquier early return
  const [modalOpen, setModalOpen] = useState(false);
  const [izipayModalOpen, setIzipayModalOpen] = useState(false);
  const [numeroPedido, setNumeroPedido] = useState("");
  const [pedidoEmail, setPedidoEmail] = useState("");
  const [lastOrderKey, setLastOrderKey] = useState<string | null>(null);
  const [pedidoResumen, setPedidoResumen] = useState<WhatsappPedidoParams | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [cuponInput, setCuponInput] = useState("");
  const [cuponAplicado, setCuponAplicado] = useState<ValidarCuponResult | null>(null);
  const [cuponCargando, setCuponCargando] = useState(false);
  const [cuponError, setCuponError] = useState<string | null>(null);

  const izipayActivo = isIzipayEnabled();
  const modoWhatsappTemporal = TEMPORAL_WHATSAPP_CHECKOUT && !izipayActivo;

  // Redirect si el carrito está vacío — esperar a montar para leer localStorage
  useEffect(() => {
    if (!mounted) return;
    if (rawItems.length === 0 && !modalOpen && !izipayModalOpen && !numeroPedido) {
      navigate({ to: "/" });
    }
  }, [mounted, rawItems.length, navigate, modalOpen, izipayModalOpen, numeroPedido]);

  const subtotal = mounted ? rawTotal() : 0;
  const [resumenAbiertoMovil, setResumenAbiertoMovil] = useState(false);

  const horariosConfig = config?.horarios_config ?? null;
  const dynamicCheckoutSchema = useMemo(
    () => createCheckoutSchema(horariosConfig),
    [horariosConfig],
  );
  const fechaMinima = getFechaMinima(new Date(), horariosConfig);
  const franjasActivas = useMemo(() => getFranjasActivasConfig(horariosConfig), [horariosConfig]);

  // ── Form ──────────────────────────────────────────────────────────────────
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(dynamicCheckoutSchema),
    mode: "onBlur",
    defaultValues: {
      fecha_entrega: fechaMinima,
      es_anonimo: false,
    },
  });

  const trackedBeginCheckoutRef = useRef(false);
  useEffect(() => {
    if (!mounted || trackedBeginCheckoutRef.current || rawItems.length === 0) return;
    trackedBeginCheckoutRef.current = true;
    const currentSubtotal = rawTotal();
    trackGa4BeginCheckout(
      rawItems.map((item) => ({
        item_id: item.id,
        item_name: item.nombre,
        price: Number(item.precio) || 0,
        quantity: item.cantidad,
      })),
      currentSubtotal,
    );
    trackMetaInitiateCheckout(
      rawItems.map((item) => ({
        id: item.id,
        name: item.nombre,
        price: Number(item.precio) || 0,
        quantity: item.cantidad,
      })),
      currentSubtotal,
    );
    // Solo una vez al montar y tener items cargados
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // Actualiza delivery al cambiar distrito
  const watchDistritoId = watch("distrito_id");
  const watchNombre = watch("nombre");
  const watchNombreDestinatario = watch("nombre_destinatario");
  const watchEsAnonimo = watch("es_anonimo");
  const watchDireccion = watch("direccion");
  const watchFecha = watch("fecha_entrega");
  const watchHora = watch("hora_entrega");
  const fechaEstaBloqueada = isFechaBloqueada(watchFecha, horariosConfig);
  const horariosDisponibles = useMemo(
    () => getHorariosDisponibles(watchFecha, new Date(), horariosConfig),
    [watchFecha, horariosConfig],
  );

  useEffect(() => {
    if (watchHora && !horariosDisponibles.includes(watchHora)) {
      setValue("hora_entrega", "" as CheckoutForm["hora_entrega"], { shouldValidate: false });
    }
  }, [watchHora, horariosDisponibles, setValue]);
  const distritoActual = distritos.find((d: DistritoRow) => d.id === watchDistritoId);
  const deliveryBase = distritoActual ? Number(distritoActual.precio_delivery) : null;
  const deliveryInfo = calcularDeliveryEfectivo({
    subtotal,
    deliveryDistrito: deliveryBase,
    items,
    deliveryGratisDesde: config?.delivery_gratis_desde,
  });
  const cuponDeliveryGratis = Boolean(cuponAplicado?.valido && cuponAplicado?.delivery_gratis);
  const deliveryEsGratis = deliveryInfo.esGratis || cuponDeliveryGratis;
  const descuentoCupon = cuponAplicado?.valido ? Number(cuponAplicado.descuento ?? 0) : 0;
  const delivery =
    deliveryBase !== null || deliveryEsGratis
      ? deliveryEsGratis
        ? 0
        : deliveryInfo.deliveryFinal
      : null;
  const subtotalConDescuento = Math.max(0, subtotal - descuentoCupon);
  const totalConDelivery = delivery !== null ? subtotalConDescuento + delivery : null;

  const watchEmail = watch("email");

  // Si el usuario cambia el correo o los productos después de aplicar un cupón,
  // revalidar en segundo plano para evitar fallos silenciosos al confirmar el pedido.
  const cuponCodigoActivo = cuponAplicado?.valido ? (cuponAplicado.codigo ?? null) : null;
  const itemsFingerprint = items
    .map((i) => `${i.id}:${i.varianteId ?? ""}:${i.cantidad}`)
    .join("|");
  useEffect(() => {
    if (!cuponCodigoActivo) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await validarCupon({
          codigo: cuponCodigoActivo,
          productos: items.map((i) => ({
            id: i.id,
            cantidad: i.cantidad,
            variante_id: i.varianteId ?? null,
          })),
          email: watchEmail || null,
        });
        if (cancelled) return;
        if (!res.valido) {
          setCuponAplicado(null);
          setCuponError(res.mensaje || "El cupón ya no aplica a tu pedido.");
        } else {
          setCuponAplicado(res);
          setCuponError(null);
        }
      } catch {
        // Silencioso en revalidación automática para no bloquear el formulario
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cuponCodigoActivo, watchEmail, itemsFingerprint, items]);

  const handleAplicarCupon = async () => {
    const code = cuponInput.trim().toUpperCase();
    if (!code) {
      setCuponError("Ingresa un código de cupón.");
      return;
    }
    setCuponCargando(true);
    setCuponError(null);
    try {
      const res = await validarCupon({
        codigo: code,
        productos: items.map((i) => ({
          id: i.id,
          cantidad: i.cantidad,
          variante_id: i.varianteId ?? null,
        })),
        email: watchEmail || null,
      });
      if (!res.valido) {
        setCuponAplicado(null);
        setCuponError(res.mensaje || "Cupón no válido.");
      } else {
        setCuponAplicado(res);
        setCuponInput(res.codigo ?? code);
      }
    } catch {
      setCuponAplicado(null);
      setCuponError("No se pudo validar el cupón en este momento.");
    } finally {
      setCuponCargando(false);
    }
  };

  const handleQuitarCupon = () => {
    setCuponAplicado(null);
    setCuponInput("");
    setCuponError(null);
  };

  const whatsappCarritoUrl = buildWhatsappCarritoUrl({
    whatsapp: resolveWhatsappPedidos(config),
    items,
    subtotal,
    cuponCodigo: cuponAplicado?.valido ? cuponAplicado.codigo : null,
    descuento: descuentoCupon,
    distritoNombre: distritoActual?.nombre ?? null,
    delivery,
    nombre: watchNombre,
    nombreDestinatario: watchNombreDestinatario,
    esAnonimo: Boolean(watchEsAnonimo),
    direccion: watchDireccion,
    fechaEntrega: watchFecha,
    horaEntrega: watchHora,
  });

  // ── Submit ────────────────────────────────────────────────────────────────
  const onSubmit = async (data: CheckoutForm) => {
    setSubmitError(null);

    try {
      const deliveryValue = delivery ?? 0;
      const totalValue = totalConDelivery ?? subtotalConDescuento;

      const orderFingerprint = JSON.stringify({
        items: items.map((i) => [i.id, i.varianteId ?? null, i.cantidad, i.precio]),
        distrito_id: data.distrito_id,
        cupon_codigo: cuponAplicado?.valido ? cuponAplicado.codigo : null,
        email: data.email.trim().toLowerCase(),
        nombre: data.nombre.trim(),
        nombre_destinatario: data.nombre_destinatario.trim(),
        es_anonimo: Boolean(data.es_anonimo),
        telefono: data.telefono.trim(),
        direccion: data.direccion.trim(),
        referencia: data.referencia?.trim() || "",
        notas: data.notas?.trim() || "",
        fecha_entrega: data.fecha_entrega,
        hora_entrega: data.hora_entrega,
      });

      // Reutiliza el pedido ya creado si el usuario cerró y reabrió el modal sin cambiar datos
      let numero = numeroPedido;
      if (!numero || lastOrderKey !== orderFingerprint) {
        const orderAttribution = captureOrderAttribution();
        const metaAttribution = getMetaAttributionContext();
        numero = await crearPedido({
          nombre_cliente: data.nombre,
          nombre_destinatario: data.nombre_destinatario,
          es_anonimo: Boolean(data.es_anonimo),
          telefono: data.telefono,
          email: data.email,
          distrito_id: data.distrito_id,
          direccion: data.direccion,
          referencia: data.referencia,
          fecha_entrega: data.fecha_entrega,
          hora_entrega: data.hora_entrega,
          notas: data.notas,
          acepto_terminos: data.acepto_terminos,
          fbp: metaAttribution.fbp,
          fbc: metaAttribution.fbc,
          client_user_agent: metaAttribution.client_user_agent,
          canal_origen: orderAttribution.canal_origen,
          utm_source: orderAttribution.utm_source,
          utm_medium: orderAttribution.utm_medium,
          utm_campaign: orderAttribution.utm_campaign,
          productos: items.map((item) => ({
            id: item.id,
            nombre: item.nombre,
            precio: item.precio,
            imagen: item.imagen,
            cantidad: item.cantidad,
            ...(item.sku ? { sku: item.sku } : {}),
            ...(item.varianteId ? { variante_id: item.varianteId } : {}),
            ...(item.varianteNombre ? { variante_nombre: item.varianteNombre } : {}),
          })),
          subtotal,
          cupon_codigo: cuponAplicado?.valido ? cuponAplicado.codigo : null,
          descuento: descuentoCupon,
          delivery: deliveryValue,
          total: totalValue,
        });
        setLastOrderKey(orderFingerprint);
        // Notificación SMTP en segundo plano (nunca bloquea ni rompe el checkout)
        void notificarPedidoPorCorreo(numero, data.email);
      }

      const whatsappPedidos = resolveWhatsappPedidos(config);
      const resumen: WhatsappPedidoParams & { email?: string } = {
        whatsapp: whatsappPedidos,
        numeroPedido: numero,
        items: items.map((item) => ({ ...item })),
        subtotal,
        cuponCodigo: cuponAplicado?.valido ? cuponAplicado.codigo : null,
        descuento: descuentoCupon,
        delivery: deliveryValue,
        total: totalValue,
        nombreCliente: data.nombre,
        nombreDestinatario: data.nombre_destinatario,
        esAnonimo: Boolean(data.es_anonimo),
        telefono: data.telefono,
        distritoNombre: distritoActual?.nombre,
        direccion: data.direccion,
        referencia: data.referencia,
        fechaEntrega: data.fecha_entrega,
        horaEntrega: data.hora_entrega,
        notas: data.notas,
        email: data.email.trim(),
      };
      setPedidoResumen(resumen);
      setPedidoEmail(data.email.trim());
      try {
        sessionStorage.setItem(`fm_last_order_${numero}`, JSON.stringify(resumen));
      } catch {
        // Silencioso si sessionStorage no está disponible
      }

      setNumeroPedido(numero);
      if (izipayActivo && totalValue > 0) {
        setIzipayModalOpen(true);
      } else {
        setModalOpen(true);
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "Ocurrió un error. Intenta nuevamente.";
      const cleanMsg = rawMsg.replace(/^\[Supabase\]\s*/i, "");
      if (/cup[oó]n/i.test(cleanMsg)) {
        setCuponAplicado(null);
        setCuponError(cleanMsg);
      }
      setSubmitError(cleanMsg);
    }
  };

  // ── Cierre del modal → navegar a confirmación ─────────────────────────────
  const irAConfirmacion = (pagadoConIzipay = false) => {
    setModalOpen(false);
    setIzipayModalOpen(false);
    // Navegar primero — vaciar el carrito después para evitar que el
    // useEffect de redirect a "/" se dispare antes de llegar a /confirmacion
    // Nota: no exponemos el email en la URL (PII); /confirmacion lo lee de sessionStorage.
    navigate({
      to: "/confirmacion",
      search: pagadoConIzipay ? { numero: numeroPedido, pagado: 1 } : { numero: numeroPedido },
    }).then(() => vaciarCarrito());
  };

  // ─── UI ───────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#FDFAF6]">
      <AnnouncementBar config={config} />
      <Header categorias={categorias} config={config} />

      <main className="max-w-[1536px] mx-auto px-4 sm:px-6 lg:px-12 py-10 md:py-16">
        {/* Título */}
        <h1 className="font-display italic text-4xl md:text-5xl text-[#2C2420] mb-10">Checkout</h1>

        <div className="flex flex-col-reverse lg:flex-row gap-10 lg:gap-16 items-start">
          {/* ══════════════════════════════════════════
              FORMULARIO — izquierda en desktop
          ══════════════════════════════════════════ */}
          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="w-full lg:w-[60%] space-y-10 pb-12 sm:pb-0"
          >
            {/* ── Datos del cliente ── */}
            <fieldset>
              <legend className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-5 pb-3 border-b border-[#E8DDD0] w-full">
                Datos del cliente
              </legend>
              <div className="space-y-5">
                {/* Nombre */}
                <div>
                  <label htmlFor="nombre" className="block font-body text-sm text-[#2C2420] mb-1.5">
                    Nombre completo <span className="text-[#C4956A]">*</span>
                  </label>
                  <input
                    id="nombre"
                    type="text"
                    autoComplete="name"
                    placeholder="María García"
                    {...register("nombre")}
                    className={`w-full h-12 px-4 bg-white border font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-md shadow-xs ${
                      errors.nombre ? "border-red-400" : "border-[#E8DDD0]"
                    }`}
                  />
                  {errors.nombre && (
                    <p className="mt-1.5 text-xs font-body text-red-500">{errors.nombre.message}</p>
                  )}
                </div>

                {/* Teléfono */}
                <div>
                  <label
                    htmlFor="telefono"
                    className="block font-body text-sm text-[#2C2420] mb-1.5"
                  >
                    Teléfono <span className="text-[#C4956A]">*</span>
                  </label>
                  <div className="flex">
                    <span className="flex-shrink-0 flex items-center px-3 h-12 bg-[#F5EFE6] border border-r-0 border-[#E8DDD0] font-body text-sm text-[#8A7A6E] rounded-l-md">
                      +51
                    </span>
                    <input
                      id="telefono"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      placeholder="999 600 482"
                      {...register("telefono")}
                      className={`flex-1 h-12 px-4 bg-white border font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-r-md shadow-xs ${
                        errors.telefono ? "border-red-400" : "border-[#E8DDD0]"
                      }`}
                    />
                  </div>
                  {errors.telefono && (
                    <p className="mt-1.5 text-xs font-body text-red-500">
                      {errors.telefono.message}
                    </p>
                  )}
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="email" className="block font-body text-sm text-[#2C2420] mb-1.5">
                    Email <span className="text-[#C4956A]">*</span>
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="maria@correo.com"
                    {...register("email")}
                    className={`w-full h-12 px-4 bg-white border font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-md shadow-xs ${
                      errors.email ? "border-red-400" : "border-[#E8DDD0]"
                    }`}
                  />
                  {errors.email && (
                    <p className="mt-1.5 text-xs font-body text-red-500">{errors.email.message}</p>
                  )}
                </div>
              </div>
            </fieldset>

            {/* ── Datos de entrega ── */}
            <fieldset>
              <legend className="font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-5 pb-3 border-b border-[#E8DDD0] w-full">
                Datos de entrega
              </legend>
              <div className="space-y-5">
                {/* Nombre de quien recibe */}
                <div>
                  <label
                    htmlFor="nombre_destinatario"
                    className="block font-body text-sm text-[#2C2420] mb-1.5"
                  >
                    Nombre y apellido de quien recibe <span className="text-[#C4956A]">*</span>
                  </label>
                  <input
                    id="nombre_destinatario"
                    type="text"
                    autoComplete="off"
                    placeholder="Ej. Ana Torres"
                    {...register("nombre_destinatario")}
                    className={`w-full h-12 px-4 bg-white border font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-md shadow-xs ${
                      errors.nombre_destinatario ? "border-red-400" : "border-[#E8DDD0]"
                    }`}
                  />
                  {errors.nombre_destinatario && (
                    <p className="mt-1.5 text-xs font-body text-red-500">
                      {errors.nombre_destinatario.message}
                    </p>
                  )}
                </div>

                {/* Envío anónimo */}
                <div className="p-3.5 bg-[#FAF8F5] border border-[#E8DDD0] rounded-md">
                  <label
                    htmlFor="es_anonimo"
                    className="flex items-start gap-3 cursor-pointer select-none"
                  >
                    <input
                      id="es_anonimo"
                      type="checkbox"
                      {...register("es_anonimo")}
                      className="mt-0.5 h-4 w-4 rounded border-[#E8DDD0] text-[#2C2420] focus:ring-[#2C2420] accent-[#2C2420] cursor-pointer shrink-0"
                    />
                    <span className="font-body text-sm text-[#2C2420] leading-snug">
                      <span className="font-medium">
                        Enviar de forma anónima (ocultar mi nombre)
                      </span>
                      <span className="block text-xs text-[#8A7A6E] mt-0.5">
                        Tu nombre no aparecerá en la tarjeta ni será revelado a quien recibe el
                        arreglo.
                      </span>
                    </span>
                  </label>
                </div>

                {/* Distrito */}
                <div>
                  <label
                    htmlFor="distrito_id"
                    className="block font-body text-sm text-[#2C2420] mb-1.5"
                  >
                    Distrito <span className="text-[#C4956A]">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="distrito_id"
                      {...register("distrito_id")}
                      className={`w-full h-12 pl-4 pr-10 bg-white border font-body text-sm text-[#2C2420] outline-none transition-colors focus:border-[#2C2420] appearance-none cursor-pointer rounded-md shadow-xs ${
                        errors.distrito_id ? "border-red-400" : "border-[#E8DDD0]"
                      }`}
                    >
                      <option value="">Selecciona tu distrito</option>
                      {distritos.map((d: DistritoRow) => (
                        <option key={d.id} value={d.id}>
                          {d.nombre} —{" "}
                          {Number(d.precio_delivery) === 0
                            ? "delivery Gratis"
                            : `delivery S/ ${Number(d.precio_delivery).toFixed(2)}`}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8A7A6E]"
                      strokeWidth={1.5}
                    />
                  </div>
                  {errors.distrito_id && (
                    <p className="mt-1.5 text-xs font-body text-red-500">
                      {errors.distrito_id.message}
                    </p>
                  )}
                </div>

                {/* Dirección */}
                <div>
                  <label
                    htmlFor="direccion"
                    className="block font-body text-sm text-[#2C2420] mb-1.5"
                  >
                    Dirección completa <span className="text-[#C4956A]">*</span>
                  </label>
                  <input
                    id="direccion"
                    type="text"
                    autoComplete="street-address"
                    placeholder="Av. Larco 1234, piso 3"
                    {...register("direccion")}
                    className={`w-full h-12 px-4 bg-white border font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-md shadow-xs ${
                      errors.direccion ? "border-red-400" : "border-[#E8DDD0]"
                    }`}
                  />
                  {errors.direccion && (
                    <p className="mt-1.5 text-xs font-body text-red-500">
                      {errors.direccion.message}
                    </p>
                  )}
                </div>

                {/* Referencia (opcional) */}
                <div>
                  <label
                    htmlFor="referencia"
                    className="block font-body text-sm text-[#2C2420] mb-1.5"
                  >
                    Referencia <span className="text-[#8A7A6E] font-light">(opcional)</span>
                  </label>
                  <input
                    id="referencia"
                    type="text"
                    placeholder="Frente al parque, edificio azul…"
                    {...register("referencia")}
                    className="w-full h-12 px-4 bg-white border border-[#E8DDD0] font-body text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] rounded-md shadow-xs"
                  />
                </div>

                {/* Fecha y hora — grid 2 cols en sm+ */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {/* Fecha de entrega */}
                  <div>
                    <label
                      htmlFor="fecha_entrega"
                      className="block font-body text-sm text-[#2C2420] mb-1.5"
                    >
                      Fecha de entrega <span className="text-[#C4956A]">*</span>
                    </label>
                    <input
                      id="fecha_entrega"
                      type="date"
                      min={fechaMinima}
                      {...register("fecha_entrega")}
                      className={`w-full h-12 px-4 bg-white border font-body text-sm text-[#2C2420] outline-none transition-colors focus:border-[#2C2420] cursor-pointer rounded-md shadow-xs ${
                        errors.fecha_entrega || fechaEstaBloqueada
                          ? "border-red-400"
                          : "border-[#E8DDD0]"
                      }`}
                    />
                    {fechaEstaBloqueada && !errors.fecha_entrega && (
                      <p className="mt-1.5 text-xs font-body text-red-500">
                        No realizamos entregas en la fecha seleccionada; elige otro día.
                      </p>
                    )}
                    {errors.fecha_entrega && (
                      <p className="mt-1.5 text-xs font-body text-red-500">
                        {errors.fecha_entrega.message}
                      </p>
                    )}
                  </div>

                  {/* Hora de entrega */}
                  <div>
                    <label
                      htmlFor="hora_entrega"
                      className="block font-body text-sm text-[#2C2420] mb-1.5"
                    >
                      Hora de entrega <span className="text-[#C4956A]">*</span>
                    </label>
                    <div className="relative">
                      <select
                        id="hora_entrega"
                        {...register("hora_entrega")}
                        className={`w-full h-12 pl-4 pr-10 bg-white border font-body text-sm text-[#2C2420] outline-none transition-colors focus:border-[#2C2420] appearance-none cursor-pointer rounded-md shadow-xs ${
                          errors.hora_entrega ? "border-red-400" : "border-[#E8DDD0]"
                        }`}
                      >
                        <option value="">Selecciona un horario</option>
                        {franjasActivas
                          .filter((h) => horariosDisponibles.includes(h.value))
                          .map((h) => (
                            <option key={h.value} value={h.value}>
                              {h.label}
                            </option>
                          ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8A7A6E]"
                        strokeWidth={1.5}
                      />
                    </div>
                    {errors.hora_entrega && (
                      <p className="mt-1.5 text-xs font-body text-red-500">
                        {errors.hora_entrega.message}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mensaje para tarjeta dedicatoria gratis / indicaciones */}
                <div>
                  <label htmlFor="notas" className="block font-body text-sm text-[#2C2420] mb-1.5">
                    Mensaje para la tarjeta dedicatoria{" "}
                    <span className="text-[#4E7A43] font-medium">(gratis)</span>{" "}
                    <span className="text-[#8A7A6E] font-light">o indicaciones</span>
                  </label>
                  <textarea
                    id="notas"
                    rows={3}
                    placeholder="Escribe el mensaje para la tarjeta (ej. ¡Feliz aniversario, te amo!) o indicaciones de entrega…"
                    {...register("notas")}
                    className="w-full px-4 py-3 bg-white border border-[#E8DDD0] font-body text-base sm:text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/60 outline-none transition-colors focus:border-[#2C2420] resize-none rounded-md shadow-xs"
                  />
                </div>
              </div>
            </fieldset>

            {/* ── Aceptación de términos y condiciones ── */}
            <div className="pt-2">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  id="acepto_terminos"
                  {...register("acepto_terminos")}
                  className="mt-1 h-4 w-4 rounded border-[#E8DDD0] text-[#2C2420] focus:ring-[#2C2420] accent-[#2C2420] cursor-pointer"
                />
                <span className="font-body text-xs sm:text-sm text-[#2C2420]/80 leading-normal">
                  He leído y acepto los{" "}
                  <Link
                    to="/terminos"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2C2420] underline underline-offset-2 hover:text-[#C4848A]"
                  >
                    Términos y condiciones
                  </Link>{" "}
                  y la{" "}
                  <Link
                    to="/cambios-y-devoluciones"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#2C2420] underline underline-offset-2 hover:text-[#C4848A]"
                  >
                    Política de cambios y devoluciones
                  </Link>
                  . <span className="text-[#C4956A]">*</span>
                </span>
              </label>
              {errors.acepto_terminos && (
                <p className="mt-1.5 text-xs font-body text-red-500">
                  {errors.acepto_terminos.message}
                </p>
              )}
            </div>

            {/* ── Error global ── */}
            {submitError && (
              <div className="p-4 bg-red-50 border border-red-200 text-red-600 font-body text-sm rounded-md">
                {submitError}
              </div>
            )}

            {/* ── Aviso temporal de pasarela + Botones ── */}
            {modoWhatsappTemporal && (
              <div
                role="status"
                className="flex items-start gap-3 p-4 bg-[#FAF8F5] border border-[#C4956A]/60 rounded-xl"
              >
                <Clock className="h-5 w-5 text-[#C4956A] flex-shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="space-y-1 font-body">
                  <p className="text-xs sm:text-sm font-medium text-[#2C2420]">
                    Pasarela de pago online temporalmente en activación
                  </p>
                  <p className="text-xs text-[#5C4D42] leading-relaxed">
                    Aún no estamos cobrando con tarjeta desde la web. Registra tu pedido aquí o haz
                    clic en <strong>Enviar carrito por WhatsApp</strong> para enviarnos tu pedido y
                    coordinar el pago (Yape, Plin o transferencia).
                  </p>
                </div>
              </div>
            )}

            {/* ── Botón principal ── */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-14 bg-[#2C2420] hover:bg-[#1A1513] disabled:opacity-60 text-white text-[11px] tracking-widest uppercase font-body font-medium transition-colors duration-200 flex items-center justify-center gap-2 rounded-md shadow-sm cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
              {isSubmitting
                ? "Procesando…"
                : totalConDelivery === 0
                  ? "Confirmar pedido gratis — S/ 0.00 PEN"
                  : modoWhatsappTemporal
                    ? `Confirmar pedido — S/ ${(totalConDelivery ?? subtotalConDescuento).toFixed(2)} PEN`
                    : `Pagar con IZIPay — S/ ${(totalConDelivery ?? subtotalConDescuento).toFixed(2)} PEN`}
            </button>

            <a
              href={whatsappCarritoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackGa4WhatsappLead({
                  source: "checkout_whatsapp_btn",
                  value: totalConDelivery ?? subtotalConDescuento,
                  items: items.map((item) => ({
                    item_id: item.id,
                    item_name: item.nombre,
                    price: Number(item.precio) || 0,
                    quantity: item.cantidad,
                  })),
                });
                trackMetaContact({
                  source: "checkout_whatsapp_btn",
                  value: totalConDelivery ?? subtotalConDescuento,
                  items: items.map((item) => ({
                    id: item.id,
                    name: item.nombre,
                    price: Number(item.precio) || 0,
                    quantity: item.cantidad,
                  })),
                });
              }}
              className="w-full h-12 bg-[#25D366] hover:bg-[#1fba59] text-white text-[11px] tracking-widest uppercase font-body font-medium transition-colors duration-200 flex items-center justify-center gap-2 rounded-md shadow-xs"
            >
              <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
              {modoWhatsappTemporal
                ? "Enviar carrito por WhatsApp"
                : "Pagar por WhatsApp (Yape / Plin)"}
            </a>

            <p className="text-center font-body text-xs text-[#8A7A6E]">
              {izipayActivo
                ? "Pago cifrado SSL con tarjeta (Visa, Mastercard, Amex, Diners) vía Izipay, o coordina por WhatsApp."
                : "Tus datos están protegidos. Coordinarás tu pago (Yape, Plin o transferencia) directamente por WhatsApp."}
            </p>
          </form>

          {/* ══════════════════════════════════════════
              RESUMEN — derecha en desktop (sticky)
              Aparece ARRIBA en mobile (flex-col-reverse)
          ══════════════════════════════════════════ */}
          <aside className="w-full lg:w-[40%] lg:sticky lg:top-8">
            <div className="bg-[#FAF8F5] border border-[#E8DDD0]/80 p-5 md:p-8 rounded-2xl shadow-xs">
              <button
                type="button"
                onClick={() => setResumenAbiertoMovil((prev) => !prev)}
                aria-expanded={resumenAbiertoMovil}
                className="w-full flex items-center justify-between lg:hidden text-left cursor-pointer"
              >
                <div>
                  <h2 className="font-display italic text-xl text-[#2C2420]">
                    Tu pedido ({items.reduce((sum, i) => sum + i.cantidad, 0)})
                  </h2>
                  <p className="font-body text-xs text-[#5C4D42]">
                    {resumenAbiertoMovil ? "Ocultar detalle" : "Ver detalle / ¿Tienes cupón?"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-body text-sm font-semibold text-[#2C2420]">
                    S/ {(totalConDelivery ?? subtotalConDescuento).toFixed(2)}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#5C4D42] transition-transform ${
                      resumenAbiertoMovil ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </button>

              <h2 className="hidden lg:block font-display italic text-2xl text-[#2C2420] mb-6">
                Tu pedido
              </h2>

              <div className={`${resumenAbiertoMovil ? "block mt-5" : "hidden"} lg:block`}>
                {/* Lista de items */}
                <ul className="space-y-4 mb-6">
                  {items.map((item) => (
                    <li
                      key={getCartItemKey(item.id, item.varianteId)}
                      className="flex items-center gap-4"
                    >
                      <div className="w-14 h-14 flex-shrink-0 bg-white overflow-hidden rounded-lg border border-[#E8DDD0]/60">
                        {item.imagen ? (
                          <img
                            src={imagenUrl(item.imagen, 480)}
                            alt={item.nombre}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#FAF8F5] text-[#C4956A]">
                            <ShoppingBag className="h-5 w-5" strokeWidth={1.25} />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-body text-sm font-medium text-[#2C2420] truncate">
                          {item.nombre}
                        </p>
                        <p className="font-body text-xs text-[#8A7A6E]">
                          Cantidad: {item.cantidad}
                        </p>
                      </div>
                      <p className="font-body text-sm font-semibold text-[#2C2420] flex-shrink-0">
                        S/ {(item.precio * item.cantidad).toFixed(2)}
                      </p>
                    </li>
                  ))}
                </ul>

                {/* Cupón de descuento */}
                <div className="border-t border-[#E8DDD0] pt-4 pb-4">
                  <label
                    htmlFor="cupon_codigo"
                    className="block font-body text-xs uppercase tracking-wider text-[#2C2420]/80 mb-2 font-medium"
                  >
                    ¿Tienes un cupón de descuento?
                  </label>
                  {cuponAplicado?.valido ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-md">
                        <div className="text-xs font-body text-emerald-900">
                          <span className="font-mono font-semibold">{cuponAplicado.codigo}</span>{" "}
                          <span>{cuponAplicado.mensaje}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleQuitarCupon}
                          className="text-xs font-body text-emerald-900 underline hover:text-red-700 cursor-pointer shrink-0"
                        >
                          Quitar
                        </button>
                      </div>
                      {cuponDeliveryGratis && deliveryInfo.esGratis && (
                        <p className="text-[11px] font-body text-amber-800">
                          Tu pedido ya tenía delivery gratis; puedes quitar este cupón para
                          guardarlo para otra compra.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        id="cupon_codigo"
                        type="text"
                        value={cuponInput}
                        onChange={(e) => {
                          setCuponInput(e.target.value.toUpperCase());
                          if (cuponError) setCuponError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleAplicarCupon();
                          }
                        }}
                        placeholder="Ej. FLORES15"
                        aria-invalid={Boolean(cuponError)}
                        className={`flex-1 min-w-0 h-10 px-3 bg-white border font-mono text-xs text-[#2C2420] uppercase outline-none rounded-md ${
                          cuponError
                            ? "border-red-400 focus:border-red-500"
                            : "border-[#E8DDD0] focus:border-[#2C2420]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleAplicarCupon}
                        disabled={cuponCargando}
                        className="h-10 px-4 bg-[#2C2420] text-white font-body text-[11px] uppercase tracking-wider rounded-md hover:bg-[#1A1513] disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {cuponCargando ? "..." : "Aplicar"}
                      </button>
                    </div>
                  )}
                  {cuponError && (
                    <p className="mt-1.5 text-xs font-body text-red-600">{cuponError}</p>
                  )}
                </div>

                {/* Líneas de totales */}
                <div className="border-t border-[#E8DDD0] pt-4 space-y-3">
                  <div className="flex justify-between font-body text-sm text-[#5C4D42]">
                    <span>Subtotal</span>
                    <span>S/ {subtotal.toFixed(2)}</span>
                  </div>
                  {descuentoCupon > 0 ? (
                    <div className="flex justify-between font-body text-sm text-emerald-700 font-medium">
                      <span>Descuento ({cuponAplicado?.codigo})</span>
                      <span>-S/ {descuentoCupon.toFixed(2)}</span>
                    </div>
                  ) : cuponDeliveryGratis ? (
                    <div className="flex justify-between font-body text-sm text-emerald-700 font-medium">
                      <span>Cupón ({cuponAplicado?.codigo})</span>
                      <span>Delivery gratis</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between font-body text-sm text-[#5C4D42]">
                    <span>Delivery</span>
                    <span>
                      {deliveryEsGratis ? (
                        <span className="text-emerald-700 font-semibold">GRATIS</span>
                      ) : delivery !== null ? (
                        `S/ ${delivery.toFixed(2)}`
                      ) : (
                        <span className="italic text-xs">Selecciona un distrito</span>
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between font-body text-base font-semibold text-[#2C2420] pt-2.5 border-t border-[#E8DDD0]">
                    <span>Total</span>
                    <span>
                      {totalConDelivery !== null ? `S/ ${totalConDelivery.toFixed(2)} PEN` : "—"}
                    </span>
                  </div>
                </div>

                {/* Editar carrito */}
                <Link
                  to="/"
                  className="mt-6 block text-center font-body text-xs text-[#8A7A6E] hover:text-[#2C2420] transition-colors underline underline-offset-4"
                >
                  ← Seguir comprando
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <Footer config={config} />

      {/* ══════════════════════════════════════════
          MODAL — pedido registrado
      ══════════════════════════════════════════ */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div className="absolute inset-0 bg-black/50" />

          {/* Card */}
          <div className="relative w-full max-w-md bg-[#FDFAF6] p-8 rounded-2xl border border-[#E8DDD0] shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            {/* Botón cerrar */}
            <button
              onClick={() => irAConfirmacion(false)}
              aria-label="Cerrar"
              className="absolute top-4 right-4 p-1 text-[#8A7A6E] hover:text-[#2C2420] transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" strokeWidth={1.5} />
            </button>

            {/* Ícono */}
            <div className="flex justify-center mb-5">
              <CheckCircle2 className="h-16 w-16 text-[#C4956A]" strokeWidth={1} />
            </div>

            {/* Título */}
            <h2 className="font-display italic text-3xl text-[#2C2420] text-center mb-2">
              ¡Pedido registrado!
            </h2>

            {/* Número de pedido */}
            <p className="font-body text-sm text-[#8A7A6E] text-center mb-1">
              Tu número de pedido es
            </p>
            <p className="font-body text-xl font-medium text-[#C4956A] text-center mb-6 tracking-wider">
              {numeroPedido}
            </p>

            {/* Aviso integración */}
            <div className="bg-[#FAF8F5] border border-[#E8DDD0] p-4 mb-6 text-center rounded-xl">
              <p className="font-body text-sm text-[#2C2420] font-medium mb-1">
                {TEMPORAL_WHATSAPP_CHECKOUT
                  ? "Coordinación de pago por WhatsApp"
                  : "Integración de pago IZIPay"}
              </p>
              <p className="font-body text-xs text-[#5C4D42]">
                {TEMPORAL_WHATSAPP_CHECKOUT
                  ? "Tu pedido ha sido registrado. Haz clic en el botón de WhatsApp para enviarnos tu pedido completo y coordinar el pago (Yape, Plin o transferencia)."
                  : "Tu pedido ha sido registrado. Nos pondremos en contacto contigo para coordinar el pago."}
              </p>
            </div>

            {/* CTA WhatsApp */}
            <a
              href={
                pedidoResumen
                  ? buildWhatsappPedidoUrl(pedidoResumen)
                  : `https://wa.me/${resolveWhatsappPedidos(config).replace(/\D/g, "")}?text=Hola!%20Mi%20pedido%20es%20${numeroPedido}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 flex items-center justify-center gap-2 bg-[#25D366] text-white font-body text-[11px] tracking-widest uppercase hover:bg-[#1fba59] transition-colors duration-200 rounded-md mb-3 shadow-xs font-medium"
            >
              <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
              Confirmar por WhatsApp
            </a>
            <button
              onClick={() => irAConfirmacion(false)}
              className="w-full h-12 border border-[#E8DDD0] text-[#8A7A6E] font-body text-[11px] tracking-widest uppercase hover:border-[#2C2420] hover:text-[#2C2420] transition-colors duration-200 rounded-md cursor-pointer"
            >
              Ver resumen del pedido
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          MODAL — Pasarela Izipay (Formulario Incrustado + Failover)
      ══════════════════════════════════════════ */}
      <IzipayPaymentModal
        open={izipayModalOpen}
        numeroPedido={numeroPedido}
        email={pedidoEmail || watch("email") || ""}
        total={pedidoResumen?.total ?? totalConDelivery ?? subtotalConDescuento}
        whatsappFallbackUrl={
          pedidoResumen
            ? buildWhatsappPedidoUrl(pedidoResumen)
            : `https://wa.me/${resolveWhatsappPedidos(config).replace(/\D/g, "")}?text=Hola!%20Mi%20pedido%20es%20${numeroPedido}`
        }
        onPaid={() => irAConfirmacion(true)}
        onClose={() => setIzipayModalOpen(false)}
      />
    </div>
  );
}
