import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOrderEmailAdminHtml,
  buildOrderEmailAdminText,
  buildOrderEmailClientHtml,
  buildOrderEmailClientText,
  escapeEmailHtml,
  notificarPedidoPorCorreo,
  type OrderEmailData,
} from "@/lib/order-email";

const invokeMock = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}));

const SAMPLE_ORDER: OrderEmailData = {
  numero: "FM-123456",
  nombreCliente: 'Sofía <script>alert("x")</script>',
  nombreDestinatario: "Ana Torres",
  telefono: "999888777",
  email: "cliente@ejemplo.com",
  distritoNombre: "Miraflores",
  direccion: "Av. Larco 123",
  referencia: "Frente al parque",
  fechaEntrega: "2026-12-20",
  horaEntrega: "tarde",
  notas: 'Dedicatoria: "Feliz día" & <b>amor</b>',
  productos: [
    { nombre: "Ramo Primavera", precio: 120, cantidad: 2 },
    { nombre: "Box Luxury", precio: 250, cantidad: 1 },
  ],
  subtotal: 490,
  delivery: 15,
  total: 505,
  estado: "pendiente",
};

describe("order-email helpers (RF-080)", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("escapa caracteres HTML peligrosos para prevenir XSS en correos", () => {
    expect(escapeEmailHtml("<img src=x onerror=\"alert(1)\"> & 'test'")).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;test&#39;",
    );
  });

  it("genera correo admin HTML y texto con pedido, productos, entrega y escape seguro", () => {
    const html = buildOrderEmailAdminHtml(SAMPLE_ORDER);
    const text = buildOrderEmailAdminText(SAMPLE_ORDER);

    expect(html).toContain("FM-123456");
    expect(html).toContain("Ana Torres");
    expect(html).toContain("2x Ramo Primavera");
    expect(html).toContain("S/ 505.00 PEN");
    expect(html).toContain("https://floreriamiraflores.com/admin/pedidos");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");

    expect(text).toContain("FM-123456");
    expect(text).toContain("Recibe: Ana Torres");
    expect(text).toContain("TOTAL: S/ 505.00 PEN");
    expect(text).toContain("Horario: Tarde (12:00 pm – 5:00 pm)");
  });

  it("genera correo cliente HTML y texto con resumen y enlace WhatsApp", () => {
    const html = buildOrderEmailClientHtml(SAMPLE_ORDER);
    const text = buildOrderEmailClientText(SAMPLE_ORDER);

    expect(html).toContain("FM-123456");
    expect(html).toContain("Ana Torres");
    expect(html).toContain("S/ 505.00 PEN");
    expect(html).toContain("https://wa.me/51990937273?text=");
    expect(html).not.toContain("<script>");

    expect(text).toContain("FM-123456");
    expect(text).toContain("Recibe: Ana Torres");
    expect(text).toContain("Total: S/ 505.00 PEN");
  });

  it("notificarPedidoPorCorreo invoca send-order-email y nunca lanza error si falla", async () => {
    invokeMock.mockResolvedValueOnce({ data: { ok: true }, error: null });
    const ok = await notificarPedidoPorCorreo("FM-123456", "Cliente@Ejemplo.com");
    expect(ok).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("send-order-email", {
      body: { numeroPedido: "FM-123456", email: "cliente@ejemplo.com" },
    });

    invokeMock.mockRejectedValueOnce(new Error("SMTP down"));
    const failed = await notificarPedidoPorCorreo("FM-123456", "cliente@ejemplo.com");
    expect(failed).toBe(false);

    const invalid = await notificarPedidoPorCorreo("INVALID", "cliente@ejemplo.com");
    expect(invalid).toBe(false);
  });
});
