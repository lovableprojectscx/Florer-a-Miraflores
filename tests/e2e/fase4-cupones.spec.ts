import { test, expect, waitForHydration } from "./fixtures";

test.describe("Fase 4 — Cupones de Descuento (Admin protegido y Checkout)", () => {
  test("Ruta /admin/cupones redirige a /admin-login sin sesión activa", async ({ page }) => {
    await page.goto("/admin/cupones");
    await expect(page).toHaveURL(/\/admin-login/, { timeout: 10000 });
  });

  test("Checkout aplica cupón válido interceptado vía RPC, recalcula total y envía cupon_codigo en POST pedidos", async ({
    page,
  }) => {
    await page.route("**/rest/v1/rpc/validar_cupon*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          valido: true,
          codigo: "FLORES15",
          tipo: "porcentaje",
          valor: 15,
          descuento: 30,
          delivery_gratis: false,
          mensaje: "Ahorras S/ 30.00.",
        }),
      });
    });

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

    await page.addInitScript(() => {
      localStorage.setItem(
        "fm_cart_v1",
        JSON.stringify({
          state: {
            items: [
              {
                id: "00000000-0000-0000-0000-000000000001",
                nombre: "Ramo Rosas",
                precio: 200,
                imagen: "",
                cantidad: 1,
                sku: "FM-ROSA-200",
              },
            ],
          },
          version: 0,
        }),
      );
    });

    await page.goto("/checkout");
    await waitForHydration(page, "main form");

    const toggleResumen = page.getByRole("button", { name: /Tu pedido/i });
    if (await toggleResumen.isVisible()) {
      await toggleResumen.click();
    }

    await page.fill("#cupon_codigo", "flores15");
    await page.getByRole("button", { name: "Aplicar" }).click();

    await expect(page.getByText(/Descuento \(FLORES15\)/i)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("-S/ 30.00")).toBeVisible();

    await page.fill("#nombre", "Jack Quispe");
    await page.fill("#telefono", "987654321");
    await page.fill("#email", "jack@ejemplo.com");
    await page.fill("#nombre_destinatario", "Ana Torres");

    const distritoSelect = page.locator("#distrito_id");
    const firstOptionVal = await distritoSelect.locator("option").nth(1).getAttribute("value");
    if (firstOptionVal) await distritoSelect.selectOption(firstOptionVal);

    await page.fill("#direccion", "Av. Larco 123, Miraflores");
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    await page.fill("#fecha_entrega", tomorrow);
    await page.selectOption("#hora_entrega", "tarde");
    await page.check("#acepto_terminos");

    await page
      .locator("form")
      .getByRole("button", { name: /Confirmar pedido|Pagar con IZIPay/i })
      .click();

    await expect.poll(() => interceptedPedido, { timeout: 10000 }).not.toBeNull();
    expect(interceptedPedido?.cupon_codigo).toBe("FLORES15");
    expect(interceptedPedido?.descuento).toBe(30);
  });
});
