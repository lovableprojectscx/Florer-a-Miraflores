import { test, expect, waitForHydration } from "./fixtures";

test.describe("Meta Pixel E2E — Protección de entornos, CSP y embudo de compra", () => {
  test("en localhost nunca inyecta fbevents.js ni envía tráfico basura al Pixel de producción", async ({
    page,
  }) => {
    const fbRequests: string[] = [];
    await page.route("**/*facebook.net/**", async (route) => {
      fbRequests.push(route.request().url());
      await route.abort();
    });
    await page.route("**/*facebook.com/tr*", async (route) => {
      fbRequests.push(route.request().url());
      await route.abort();
    });

    await page.goto("/");
    await waitForHydration(page, "header a");
    await page.goto("/catalogo");
    await waitForHydration(page, "main article button");

    const hasFbq = await page.evaluate(
      () => typeof (window as { fbq?: unknown }).fbq === "function",
    );
    expect(hasFbq).toBe(false);
    expect(fbRequests).toHaveLength(0);
  });

  test("en /confirmacion sin pagado=1 no rompe y con pagado=1 renderiza confirmación verificada sin errores de consola", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Precargar sessionStorage con un pedido simulado antes de entrar a /confirmacion
    await page.addInitScript(() => {
      sessionStorage.setItem(
        "fm_last_order_FM-888111",
        JSON.stringify({
          numeroPedido: "FM-888111",
          items: [
            {
              id: "550e8400-e29b-41d4-a716-446655440000",
              nombre: "Box Rosas Prueba E2E",
              precio: 150,
              cantidad: 1,
              imagen: "/test.webp",
            },
          ],
          subtotal: 150,
          delivery: 15,
          total: 165,
          email: "e2e@floreriamiraflores.com",
        }),
      );
    });

    // 1. Confirmación pendiente (sin pagado=1)
    await page.goto("/confirmacion?numero=FM-888111", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /¡Tu pedido fue recibido!/i })).toBeVisible();
    await expect(page.getByText("FM-888111")).toBeVisible();

    // 2. Confirmación con pago aprobado (pagado=1)
    await page.goto("/confirmacion?numero=FM-888111&pagado=1", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /¡Pago confirmado!/i })).toBeVisible();
    await expect(page.getByText(/Pago verificado con Izipay/i)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("en /admin-login nunca carga el Meta Pixel", async ({ page }) => {
    await page.goto("/admin-login");
    await expect(page.locator("form")).toBeVisible();
    const hasPixelScript = await page.evaluate(
      () => !!document.querySelector('script[src*="connect.facebook.net"]'),
    );
    expect(hasPixelScript).toBe(false);
  });
});
