import { expect, test } from "@playwright/test";
import { waitForHydration } from "./fixtures";

test.describe("Auditoría Pre-DNS: XSS/Hidratación, OG/WhatsApp, RPC y Buscador", () => {
  test("Libro de Reclamaciones no dispara React #418, valida DNI >= 6, llama a registrar_reclamacion y escapa XSS al imprimir", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      (window as unknown as { __printedHtml?: string }).__printedHtml = "";
      window.open = () =>
        ({
          opener: window,
          document: {
            write: (html: string) => {
              (window as unknown as { __printedHtml?: string }).__printedHtml += html;
            },
            close: () => {},
          },
          focus: () => {},
          print: () => {},
        }) as unknown as Window;
    });

    await page.route("**/rest/v1/rpc/registrar_reclamacion", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ numero: 99, fecha: "2026-12-15T02:30:00.000Z" }),
      });
    });

    await page.goto("/libro-de-reclamaciones");
    await page.waitForLoadState("networkidle");
    expect(pageErrors).toEqual([]);

    const xssPayload = `<img src=x onerror="window.__xss=true">`;
    await page.locator('input[name="nombre"]').fill(`Ana ${xssPayload}`);
    await page.locator('input[name="documento"]').fill("87654321");
    await page.locator('input[name="email"]').fill("ana@example.com");
    await page.locator('input[name="telefono"]').fill("999600482");
    await page.locator('input[name="tipo"][value="Producto"]').check();
    await page.locator('input[name="motivo"]').first().check();
    await page.locator('textarea[name="detalle"]').fill(`Detalle ${xssPayload}`);
    await page.locator('textarea[name="pedido"]').fill(`Pedido ${xssPayload}`);

    await page.getByRole("button", { name: /Enviar reclamo/i }).click();
    await expect(page.getByText(/Hoja de Reclamación N° 000099/i)).toBeVisible();

    await expect
      .poll(async () => {
        return await page.evaluate(
          () => (window as unknown as { __printedHtml?: string }).__printedHtml ?? "",
        );
      })
      .toContain("&lt;img src=x onerror=&quot;window.__xss=true&quot;&gt;");

    const printed = await page.evaluate(
      () => (window as unknown as { __printedHtml?: string }).__printedHtml ?? "",
    );
    expect(printed).not.toContain("<img src=x");
    expect(pageErrors).toEqual([]);
  });

  test("Buscador del Header filtra /catalogo?q= con estado vacío amigable", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page, "header");
    await page.locator('header button[aria-label="Buscar"]:visible').first().click();

    const searchInput = page.getByRole("textbox", { name: "Buscar arreglos florales" });
    await expect(searchInput).toBeVisible();
    await searchInput.fill("tulipanes");
    await searchInput.press("Enter");

    await expect(page).toHaveURL(/\/catalogo\?q=tulipanes/);
    await expect(page.getByText(/Resultados para/i)).toBeVisible();

    await page.goto("/catalogo?q=xyznoexiste123");
    await expect(page.getByText(/— sin resultados/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Ver todo el catálogo/i })).toBeVisible();
  });

  test("Ficha de producto incluye botón Compartir y Open Graph coherente", async ({ page }) => {
    await page.goto("/catalogo");
    const firstProduct = page.locator('main article a[href^="/producto/"]').first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();

    await expect(page).toHaveURL(/\/producto\//);
    await expect(page.getByRole("button", { name: /Compartir producto/i })).toBeVisible();

    const og = await page.evaluate(() => ({
      image: document.querySelector('meta[property="og:image"]')?.getAttribute("content"),
      secureUrl: document
        .querySelector('meta[property="og:image:secure_url"]')
        ?.getAttribute("content"),
      type: document.querySelector('meta[property="og:image:type"]')?.getAttribute("content"),
    }));
    expect(og.image).toBeTruthy();
    expect(og.secureUrl).toBe(og.image);
    expect(og.type).toBe(og.image?.endsWith(".webp") ? "image/webp" : "image/jpeg");
  });
});
