import { test, expect, waitForHydration } from "./fixtures";

test.describe("SDD 029 — Captura de vía de llegada (UTM / fbclid) en checkout", () => {
  test("captura first-touch Meta Ads · Instagram al aterrizar, la preserva al navegar y la envía en POST pedidos", async ({
    page,
  }) => {
    let interceptedPedido: Record<string, unknown> | null = null;
    await page.route("**/rest/v1/pedidos*", async (route) => {
      if (route.request().method() === "POST") {
        const parsed = route.request().postDataJSON();
        interceptedPedido = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>;
        await route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
        return;
      }
      await route.continue();
    });

    await page.route("**/functions/v1/send-order-email*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, skipped: true }),
      });
    });

    // 1. Aterrizar en home con parámetros de campaña Meta Ads (Instagram)
    await page.goto(
      "/?utm_source=ig&utm_medium=paid_social&utm_campaign=navidad_2026&fbclid=fb_e2e_test_123",
    );
    await waitForHydration(page, "header a");

    // 2. Precargar carrito y navegar al checkout sin parámetros (debe preservar first-touch)
    await page.evaluate(() => {
      localStorage.setItem(
        "fm_cart_v1",
        JSON.stringify({
          state: {
            items: [
              {
                id: "00000000-0000-0000-0000-000000000001",
                nombre: "Ramo Navidad E2E",
                precio: 150,
                imagen: "",
                cantidad: 1,
                sku: "FM-NAV-150",
              },
            ],
          },
          version: 0,
        }),
      );
    });

    await page.goto("/checkout");
    await waitForHydration(page, "main form");

    await page.fill("#nombre", "Sofía Prueba");
    await page.fill("#telefono", "987654321");
    await page.fill("#email", "sofia@ejemplo.com");
    await page.fill("#nombre_destinatario", "Camila Torres");

    const distritoSelect = page.locator("#distrito_id");
    const firstOptionVal = await distritoSelect.locator("option").nth(1).getAttribute("value");
    if (firstOptionVal) await distritoSelect.selectOption(firstOptionVal);

    await page.fill("#direccion", "Av. Larco 450, Miraflores");
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    await page.fill("#fecha_entrega", tomorrow);
    await page.selectOption("#hora_entrega", "tarde");
    await page.check("#acepto_terminos");

    await page
      .locator("form")
      .getByRole("button", { name: /Confirmar pedido|Pagar con IZIPay/i })
      .click();

    await expect.poll(() => interceptedPedido, { timeout: 10000 }).not.toBeNull();
    expect(interceptedPedido?.canal_origen).toBe("Meta Ads · Instagram");
    expect(interceptedPedido?.utm_source).toBe("ig");
    expect(interceptedPedido?.utm_medium).toBe("paid_social");
    expect(interceptedPedido?.utm_campaign).toBe("navidad_2026");
  });
});
