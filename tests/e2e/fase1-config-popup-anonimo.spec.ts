import { test, expect, waitForHydration } from "./fixtures";

test.describe("Fase 1 — Listón configurable, Walink editable, Email en Popup y Envío Anónimo", () => {
  test("Popup captura nombre, correo electrónico y celular enviando email en el payload (interceptado sin escribir en BD)", async ({
    page,
  }) => {
    await page.route("**/rest/v1/popup*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "popup-fase1-e2e",
            activo: true,
            texto: null,
            imagen_url: null,
            fecha_expiracion: null,
          },
        ]),
      });
    });

    let interceptedPayload: Record<string, unknown> | null = null;
    await page.route("**/rest/v1/suscriptores*", async (route) => {
      if (route.request().method() === "POST") {
        const parsed = route.request().postDataJSON();
        interceptedPayload = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<
          string,
          unknown
        >;
        await route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
        return;
      }
      await route.continue();
    });

    await page.addInitScript(() => {
      (window as unknown as { __POPUP_DELAY__: number }).__POPUP_DELAY__ = 50;
      sessionStorage.removeItem("fm_popup_seen");
      localStorage.removeItem("fm_subscribed");
    });

    await page.goto("/");

    const modal = page.locator('[data-testid="popup-modal"]');
    await expect(modal).toBeVisible({ timeout: 5000 });

    await page.fill("#subscriber-name-input", "Cliente Prueba");
    await page.fill("#subscriber-email-input", "cliente.prueba@ejemplo.com");
    await page.fill("#subscriber-phone-input", "987654321");
    await page.check("#consent-checkbox");
    await modal.locator('button[type="submit"]').click();

    await expect(modal.getByText(/¡Listo, Cliente Prueba!/i)).toBeVisible({ timeout: 5000 });
    expect(interceptedPayload).not.toBeNull();
    expect(interceptedPayload?.email).toBe("cliente.prueba@ejemplo.com");
    expect(interceptedPayload?.telefono).toBe("+51987654321");
  });

  test("Checkout permite marcar envío anónimo y envía es_anonimo: true (interceptado sin escribir en BD)", async ({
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

    // 1. Agregar producto desde /catalogo y navegar al checkout vía CartDrawer
    await page.goto("/catalogo");
    await waitForHydration(page, "main article button");

    const firstCard = page.locator("main article").first();
    await expect(firstCard).toBeVisible();
    await firstCard.getByRole("button", { name: /agregar al carrito/i }).click();

    const drawer = page.getByRole("dialog", { name: "Carrito de compras" });
    await expect(drawer).toHaveClass(/translate-x-0/);
    await drawer.getByRole("link", { name: /Continuar al checkout/i }).click();
    await expect(page).toHaveURL(/\/checkout$/);

    await expect(page.locator("#es_anonimo")).toBeVisible({ timeout: 10000 });

    await page.fill("#nombre", "Jack Quispe");
    await page.fill("#telefono", "987654321");
    await page.fill("#email", "jack@ejemplo.com");
    await page.fill("#nombre_destinatario", "Ana Torres");
    await page.check("#es_anonimo");
    expect(await page.isChecked("#es_anonimo")).toBe(true);

    const distritoSelect = page.locator("#distrito_id");
    const firstOptionVal = await distritoSelect.locator("option").nth(1).getAttribute("value");
    if (firstOptionVal) {
      await distritoSelect.selectOption(firstOptionVal);
    }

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
    expect(interceptedPedido?.es_anonimo).toBe(true);
  });

  test("Listón superior (AnnouncementBar) y botón flotante de WhatsApp renderizan sin errores", async ({
    page,
  }) => {
    await page.goto("/");
    const bar = page.locator('[data-testid="announcement-bar"]');
    await expect(bar).toBeVisible({ timeout: 5000 });

    const waFab = page.locator('a[aria-label="Chatea por WhatsApp con Florería Miraflores"]');
    await expect(waFab).toBeVisible();
    const href = await waFab.getAttribute("href");
    expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  });
});
