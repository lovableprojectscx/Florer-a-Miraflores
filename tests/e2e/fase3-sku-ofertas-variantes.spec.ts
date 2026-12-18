import { test, expect, waitForHydration } from "./fixtures";

test.describe("Fase 3 — SKU, Precio Oferta, Delivery Gratis y Variantes", () => {
  test("Catálogo con navegación SPA muestra oferta, envío gratis y botón 'Elegir opción' para productos con variantes", async ({
    page,
  }) => {
    await page.route("**/rest/v1/productos*", async (route) => {
      const res = await route.fetch();
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        data[0] = {
          ...data[0],
          sku: "FM-E2E-100",
          precio: 200,
          precio_oferta: 150,
          delivery_gratis: true,
          variantes: [
            { id: "std", nombre: "Estándar", precio: 150, sku: "FM-E2E-STD", activo: true },
            { id: "dlx", nombre: "Deluxe", precio: 250, sku: "FM-E2E-DLX", activo: true },
          ],
        };
      }
      await route.fulfill({
        status: res.status(),
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    // Ir primero a /nosotros y navegar al catálogo para que la consulta a productos ocurra en cliente y pase por page.route
    await page.goto("/nosotros");
    await waitForHydration(page, "footer");

    // Verificar vía API / store SPA: navegar al catálogo desde /catalogo link en footer o directamente tras hidratación
    const catLink = page.locator('a[href="/catalogo"]').first();
    if (await catLink.isVisible()) {
      await catLink.click();
    } else {
      await page.goto("/catalogo");
    }
    await expect(page).toHaveURL(/\/catalogo/);
    await waitForHydration(page, "main article");

    const firstCard = page.locator("main article").first();
    await expect(firstCard.getByText(/Envío gratis/i)).toBeVisible({ timeout: 10000 });
    await expect(firstCard.getByText(/-25% OFF/i)).toBeVisible();
    await expect(firstCard.getByRole("link", { name: /Elegir opción/i })).toBeVisible();
  });

  test("Checkout aplica delivery GRATIS cuando el carrito tiene un producto con deliveryGratis (sin errores de hidratación)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "fm_cart_v1",
        JSON.stringify({
          state: {
            items: [
              {
                id: "00000000-0000-0000-0000-000000000001",
                nombre: "Ramo Especial (Deluxe)",
                precio: 250,
                imagen: "",
                cantidad: 1,
                sku: "FM-E2E-DLX",
                varianteId: "dlx",
                varianteNombre: "Deluxe",
                deliveryGratis: true,
              },
            ],
          },
          version: 0,
        }),
      );
    });

    await page.goto("/checkout");
    await waitForHydration(page, "main form");

    // En móvil el resumen está colapsado dentro de "Tu pedido (1)"
    const toggleResumen = page.getByRole("button", { name: /Tu pedido/i });
    if (await toggleResumen.isVisible()) {
      await toggleResumen.click();
    }

    await expect(page.getByText("GRATIS", { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("S/ 250.00 PEN", { exact: true })).toBeVisible();
  });
});
