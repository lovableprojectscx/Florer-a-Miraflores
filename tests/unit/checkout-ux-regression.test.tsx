import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartDrawer } from "@/components/CartDrawer";
import { WhatsappFab } from "@/components/WhatsappFab";
import { IzipayPaymentModal } from "@/components/IzipayPaymentModal";
import * as izipayLib from "@/lib/izipay";
import * as queriesLib from "@/lib/queries";
import { useCartStore } from "@/store/cart";
import type { ConfigRow } from "@/types/database";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const BASE_CONFIG: ConfigRow = {
  id: "cfg-1",
  whatsapp: "+51 939 777 654",
  whatsapp_pedidos: "+51 990 937 273",
  correo: "pedidos@floreriamiraflores.com",
  horario: "9am - 9pm",
  logo_url: null,
  anuncio_barra: null,
  instagram_url: null,
  tiktok_url: null,
  facebook_url: null,
  libro_reclamaciones_activo: true,
};

describe("Regresiones de Checkout, Izipay y WhatsApp", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete window.KR;
  });

  it("WhatsappFab usa phoneOverride cuando se pasa (ej. /confirmacion -> pedidos) y config.whatsapp en el resto", () => {
    const { rerender } = render(<WhatsappFab config={BASE_CONFIG} />);
    const waLinkDefault = screen.getByRole("link", {
      name: /Chatea por WhatsApp/i,
    });
    expect(waLinkDefault.getAttribute("href")).toContain("https://wa.me/51939777654?text=");
    expect(decodeURIComponent(waLinkDefault.getAttribute("href") ?? "")).toContain(
      "vengo de la web",
    );

    rerender(<WhatsappFab config={BASE_CONFIG} phoneOverride={BASE_CONFIG.whatsapp_pedidos} />);
    const waLinkOverride = screen.getByRole("link", {
      name: /Chatea por WhatsApp/i,
    });
    expect(waLinkOverride.getAttribute("href")).toContain("https://wa.me/51990937273?text=");
    const telLinkOverride = screen.getByRole("link", {
      name: /\+51 990 937 273/i,
    });
    expect(telLinkOverride).toHaveAttribute("href", "tel:+51990937273");
  });

  it("IzipayPaymentModal no reinicializa ni solicita otro formToken si el padre re-renderiza con un nuevo onPaid", async () => {
    window.KR = {
      setFormConfig: vi.fn().mockResolvedValue({}),
      attachForm: vi.fn().mockResolvedValue({ result: { formId: "f1" } }),
      removeForms: vi.fn().mockResolvedValue({}),
      onSubmit: vi.fn().mockResolvedValue({}),
      onError: vi.fn().mockResolvedValue({}),
      renderElements: vi.fn().mockResolvedValue({}),
    };

    vi.spyOn(izipayLib, "getIzipayPublicKey").mockReturnValue("123456:testpublickey_demo");
    const createTokenSpy = vi.spyOn(izipayLib, "createIzipayPaymentToken").mockResolvedValue({
      formToken: "tok_test_123",
      mode: "TEST",
      orderId: "FM-123456",
      amountCents: 15000,
      currency: "PEN",
    });

    const { rerender } = render(
      <IzipayPaymentModal
        open={true}
        numeroPedido="FM-123456"
        email="cliente@correo.com"
        total={150}
        whatsappFallbackUrl="https://wa.me/51990937273"
        onPaid={() => {}}
        onClose={() => {}}
      />,
    );

    await waitFor(() => {
      expect(createTokenSpy).toHaveBeenCalledTimes(1);
    });

    // Re-render con una nueva referencia de función inline onPaid (como en checkout.tsx)
    rerender(
      <IzipayPaymentModal
        open={true}
        numeroPedido="FM-123456"
        email="cliente@correo.com"
        total={150}
        whatsappFallbackUrl="https://wa.me/51990937273"
        onPaid={() => {}}
        onClose={() => {}}
      />,
    );

    // Debe mantenerse en 1 llamada, usar kr-smart-form (soporte Yape/billeteras) y NO borrar el formulario del cliente
    expect(createTokenSpy).toHaveBeenCalledTimes(1);
    expect(window.KR.renderElements).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".kr-smart-form")).not.toBeNull();
  });

  it("CartDrawer oculta el aviso de pasarela temporal cuando Izipay está activo y lo muestra cuando está apagado", () => {
    vi.spyOn(queriesLib, "getConfig").mockResolvedValue(BASE_CONFIG);
    useCartStore.setState({
      isOpen: true,
      items: [{ id: "p1", nombre: "Ramo Rosas", precio: 120, cantidad: 1, imagen: "/a.webp" }],
    });

    vi.spyOn(izipayLib, "isIzipayEnabled").mockReturnValue(true);
    const { rerender } = render(<CartDrawer />);
    expect(screen.queryByText(/Pasarela online en activación temporal/i)).toBeNull();
    expect(screen.queryByText(/Pedir carrito por WhatsApp/i)).toBeNull();

    vi.spyOn(izipayLib, "isIzipayEnabled").mockReturnValue(false);
    rerender(<CartDrawer />);
    expect(screen.getByText(/Pasarela online en activación temporal/i)).toBeInTheDocument();
    expect(screen.getByText(/Pedir carrito por WhatsApp/i)).toBeInTheDocument();

    useCartStore.setState({ isOpen: false, items: [] });
  });
});
