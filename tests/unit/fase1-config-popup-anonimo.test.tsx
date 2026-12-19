import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import {
  AnnouncementBar,
  resolveAnnouncementMessages,
  sanitizeAnnouncementLink,
  sanitizeHexColor,
} from "@/components/AnnouncementBar";
import {
  buildWhatsappCarritoMessage,
  buildWhatsappContactoUrl,
  buildWhatsappPedidoMessage,
  encodeWhatsappText,
  formatWhatsappPhone,
} from "@/lib/whatsapp-pedido";
import { sanitizeCsvCell } from "@/lib/utils";
import { checkoutSchema, getFechaMinima } from "@/lib/checkout-schema";
import { buildOrderEmailAdminText, buildOrderEmailClientHtml } from "@/lib/order-email";
import type { ConfigRow } from "@/types/database";

const insertarSuscriptorMock = vi.fn();

vi.mock("@/lib/queries", () => ({
  insertarSuscriptor: (...args: unknown[]) => insertarSuscriptorMock(...args),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

import { PopupModal } from "@/components/PopupModal";

const BASE_CONFIG: ConfigRow = {
  id: "cfg-1",
  whatsapp: "+51 939 777 654",
  whatsapp_pedidos: "+51 990 937 273",
  whatsapp_mensaje_contacto: "Hola! Vengo desde la web de Florería Miraflores",
  correo: "pedidos@floreriamiraflores.com",
  horario: "9am a 8pm",
  logo_url: null,
  anuncio_barra: "DELIVERY GRATIS MIRAFLORES",
  anuncio_barra_activo: true,
  anuncio_barra_mensajes: [
    { texto: "PROMO SAN VALENTÍN 15% OFF", link: "/catalogo" },
    { texto: "ENVÍOS HOY MISMO EN LIMA", link: "https://floreriamiraflores.com/catalogo" },
  ],
  anuncio_barra_bg: "#2C2420",
  anuncio_barra_color: "#FFFFFF",
  instagram_url: null,
  tiktok_url: null,
  facebook_url: null,
  libro_reclamaciones_activo: true,
};

describe("Fase 1 — Listón superior configurable (AnnouncementBar)", () => {
  it("sanitiza enlaces permitiendo rutas internas y http(s), bloqueando javascript: y /\\", () => {
    expect(sanitizeAnnouncementLink("/catalogo")).toBe("/catalogo");
    expect(sanitizeAnnouncementLink("https://floreriamiraflores.com")).toBe(
      "https://floreriamiraflores.com",
    );
    expect(sanitizeAnnouncementLink("javascript:alert(1)")).toBeNull();
    expect(sanitizeAnnouncementLink("//evil.com")).toBeNull();
    expect(sanitizeAnnouncementLink("/\\evil.com")).toBeNull();
    expect(sanitizeAnnouncementLink("   ")).toBeNull();
  });

  it("valida y normaliza colores HEX y celdas CSV con espacios iniciales", () => {
    expect(sanitizeHexColor("#fff", "#2C2420")).toBe("#ffffff");
    expect(sanitizeHexColor("#123456", "#2C2420")).toBe("#123456");
    expect(sanitizeHexColor("red; background:url(x)", "#2C2420")).toBe("#2C2420");
    expect(sanitizeCsvCell(" =1+1")).toBe(`"' =1+1"`);
  });

  it("resuelve mensajes personalizados de anuncio_barra_mensajes antes que el campo legacy", () => {
    const msgs = resolveAnnouncementMessages(BASE_CONFIG);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toEqual({ texto: "PROMO SAN VALENTÍN 15% OFF", link: "/catalogo" });
  });

  it("no renderiza nada cuando anuncio_barra_activo es false", () => {
    const { container } = render(
      <AnnouncementBar config={{ ...BASE_CONFIG, anuncio_barra_activo: false }} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renderiza enlace y colores personalizados cuando está activo", () => {
    render(<AnnouncementBar config={BASE_CONFIG} />);
    const bar = screen.getByTestId("announcement-bar");
    expect(bar).toHaveStyle({ backgroundColor: "#2C2420", color: "#FFFFFF" });
    const link = screen.getByRole("link", { name: "PROMO SAN VALENTÍN 15% OFF" });
    expect(link).toHaveAttribute("href", "/catalogo");
  });

  it("reinicia el temporizador de auto-rotación al pulsar la flecha siguiente (sin doble salto)", () => {
    cleanup();
    vi.useFakeTimers();
    const view = render(
      <AnnouncementBar
        config={{
          ...BASE_CONFIG,
          anuncio_barra_mensajes: [{ texto: "MENSAJE UNO" }, { texto: "MENSAJE DOS" }],
        }}
      />,
    );
    try {
      expect(view.getByText("MENSAJE UNO")).toBeInTheDocument();
      // Avanzar 3.5s (casi al tick de 4s) y pulsar siguiente manualmente
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      fireEvent.click(view.getByRole("button", { name: "Siguiente anuncio" }));
      expect(view.getByText("MENSAJE DOS")).toBeInTheDocument();
      // 1s después debe seguir en MENSAJE DOS porque el timer se reinició
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(view.getByText("MENSAJE DOS")).toBeInTheDocument();
    } finally {
      view.unmount();
      vi.useRealTimers();
    }
  });
});

describe("Fase 1 — Walink editable y envío anónimo", () => {
  it("genera el Walink con el mensaje personalizado desde config y normaliza celulares de 9 dígitos", () => {
    const url = buildWhatsappContactoUrl(
      BASE_CONFIG.whatsapp,
      BASE_CONFIG.whatsapp_mensaje_contacto,
    );
    expect(url).toBe(
      `https://wa.me/51939777654?text=${encodeWhatsappText(BASE_CONFIG.whatsapp_mensaje_contacto!)}`,
    );
    expect(formatWhatsappPhone("939 777 654")).toBe("51939777654");

    const cartMsg = buildWhatsappCarritoMessage({
      items: [{ id: "1", nombre: "Ramo", precio: 120, cantidad: 1, imagen: "" }],
      subtotal: 120,
      nombre: "Carlos",
      nombreDestinatario: "Ana",
      esAnonimo: true,
    });
    expect(cartMsg).toContain("ENVÍO ANÓNIMO");
  });

  it("checkoutSchema acepta es_anonimo true y por defecto false", () => {
    const basePayload = {
      nombre: "Carlos Pérez",
      telefono: "987654321",
      email: "carlos@ejemplo.com",
      nombre_destinatario: "Ana Torres",
      distrito_id: "dist-1",
      direccion: "Av. Larco 123",
      fecha_entrega: getFechaMinima(),
      hora_entrega: "noche" as const,
      acepto_terminos: true as const,
    };

    const parsedDefault = checkoutSchema.parse(basePayload);
    expect(Boolean(parsedDefault.es_anonimo)).toBe(false);

    const parsedAnon = checkoutSchema.parse({ ...basePayload, es_anonimo: true });
    expect(parsedAnon.es_anonimo).toBe(true);
  });

  it("incluye aviso ENVÍO ANÓNIMO en WhatsApp y correos cuando esAnonimo es true", () => {
    const waMsg = buildWhatsappPedidoMessage({
      numeroPedido: "FM-123456",
      items: [{ id: "1", nombre: "Ramo", precio: 120, cantidad: 1, imagen: "" }],
      subtotal: 120,
      delivery: 15,
      total: 135,
      nombreCliente: "Carlos",
      nombreDestinatario: "Ana",
      esAnonimo: true,
    });
    expect(waMsg).toContain("ENVÍO ANÓNIMO");

    const emailText = buildOrderEmailAdminText({
      numero: "FM-123456",
      nombreCliente: "Carlos",
      nombreDestinatario: "Ana",
      esAnonimo: true,
      telefono: "987654321",
      email: "carlos@ejemplo.com",
      distritoNombre: "Miraflores",
      direccion: "Av. Larco 123",
      fechaEntrega: "2026-12-20",
      horaEntrega: "tarde",
      productos: [{ nombre: "Ramo", precio: 120, cantidad: 1 }],
      subtotal: 120,
      delivery: 15,
      total: 135,
      estado: "pendiente",
    });
    expect(emailText).toContain("ENVÍO ANÓNIMO");

    const clientHtml = buildOrderEmailClientHtml({
      numero: "FM-123456",
      nombreCliente: "Carlos",
      nombreDestinatario: "Ana",
      esAnonimo: true,
      telefono: "987654321",
      email: "carlos@ejemplo.com",
      distritoNombre: "Miraflores",
      direccion: "Av. Larco 123",
      fechaEntrega: "2026-12-20",
      horaEntrega: "tarde",
      productos: [{ nombre: "Ramo", precio: 120, cantidad: 1 }],
      subtotal: 120,
      delivery: 15,
      total: 135,
      estado: "pendiente",
    });
    expect(clientHtml).toContain("Envío anónimo");
  });
});

describe("Fase 1 — Popup con correo electrónico y celular", () => {
  beforeEach(() => {
    insertarSuscriptorMock.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    (window as unknown as { __POPUP_DELAY__?: number }).__POPUP_DELAY__ = 0;
  });

  it("valida correo electrónico y envía nombre + email + celular a insertarSuscriptor", async () => {
    insertarSuscriptorMock.mockResolvedValue({ ok: true });

    render(
      <PopupModal
        popup={{
          id: "pop-1",
          imagen_url: null,
          texto: "Promo",
          activo: true,
          fecha_expiracion: null,
        }}
        config={BASE_CONFIG}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("popup-modal")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Nombre completo/i), {
      target: { value: "María López" },
    });
    fireEvent.change(screen.getByPlaceholderText("tu@correo.com"), {
      target: { value: "correo-invalido" },
    });
    fireEvent.change(screen.getByLabelText(/Número de WhatsApp/i), {
      target: { value: "987654321" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Quiero recibir novedades/i }));

    expect(
      await screen.findByText(/Por favor ingresa un correo electrónico válido/i),
    ).toBeInTheDocument();
    expect(insertarSuscriptorMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("tu@correo.com"), {
      target: { value: "Maria.Lopez@Ejemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Quiero recibir novedades/i }));

    await waitFor(() => {
      expect(insertarSuscriptorMock).toHaveBeenCalledWith(
        expect.objectContaining({
          nombre: "María López",
          telefono: "+51987654321",
          email: "maria.lopez@ejemplo.com",
          origen: "popup_home",
        }),
      );
    });
  });
});
