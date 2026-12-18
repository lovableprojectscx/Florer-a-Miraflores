import { expect, test } from "@playwright/test";

const IS_PROD_TARGET = (process.env.PLAYWRIGHT_BASE_URL ?? "").includes("floreriamiraflores.com");

test.describe("Auditoría E2E real — CSP, GA4, Confirmación WhatsApp y Carrito", () => {
  test("cero violaciones de CSP, cero errores críticos y GA4 enviando g/collect en producción", async ({
    page,
  }) => {
    const cspViolations: string[] = [];
    const pageErrors: string[] = [];
    let gtagLoaded = false;
    let ga4CollectSent = false;

    await page.addInitScript(() => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (ev) => {
        (window as unknown as { __cspViolations?: string[] }).__cspViolations?.push(
          `${ev.violatedDirective} -> ${ev.blockedURI}`,
        );
      });
    });

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    page.on("response", (res) => {
      const url = res.url();
      if (url.includes("googletagmanager.com/gtag/js") && res.status() === 200) {
        gtagLoaded = true;
      }
      if (
        (url.includes("google-analytics.com/g/collect") ||
          url.includes("analytics.google.com/g/collect")) &&
        res.status() >= 200 &&
        res.status() < 400
      ) {
        ga4CollectSent = true;
      }
    });

    // 1. Home
    const homeRes = await page.goto("/", { waitUntil: "networkidle" });
    expect(homeRes?.status()).toBe(200);
    await page.waitForTimeout(1500);

    // 2. Catálogo
    const catRes = await page.goto("/catalogo", { waitUntil: "networkidle" });
    expect(catRes?.status()).toBe(200);
    await page.waitForTimeout(1000);

    const collectedViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    cspViolations.push(...collectedViolations);

    expect(cspViolations, `Violaciones CSP detectadas: ${cspViolations.join("; ")}`).toEqual([]);
    expect(pageErrors, `Errores JS no capturados: ${pageErrors.join("; ")}`).toEqual([]);

    if (IS_PROD_TARGET) {
      expect(gtagLoaded, "gtag.js no cargó con HTTP 200 en producción").toBe(true);
      expect(
        ga4CollectSent,
        "GA4 no envió ningún hit g/collect a Google Analytics en producción",
      ).toBe(true);
    }
  });

  test("pantalla /confirmacion usa WhatsApp de pedidos (+51 990 937 273) en botón principal y FAB", async ({
    page,
  }) => {
    const res = await page.goto("/confirmacion?numero=FM-999999&pagado=1", {
      waitUntil: "networkidle",
    });
    expect(res?.status()).toBe(200);

    await expect(page.getByRole("heading", { name: /¡Pago confirmado!/i })).toBeVisible();
    await expect(page.getByText("FM-999999")).toBeVisible();

    // Botón principal verde
    const mainWaLink = page.getByRole("link", { name: /Escribir por WhatsApp/i });
    await expect(mainWaLink).toBeVisible();
    const mainHref = await mainWaLink.getAttribute("href");
    expect(mainHref).toContain("https://wa.me/51990937273");
    expect(decodeURIComponent(mainHref ?? "")).toContain("coordinar la entrega");

    // Botón flotante (FAB) en /confirmacion también debe apuntar al número de pedidos con mensaje web
    const fabWaLink = page.getByRole("link", { name: /Chatea por WhatsApp/i });
    const fabHref = await fabWaLink.getAttribute("href");
    expect(fabHref).toContain("https://wa.me/51990937273?text=");

    // No debe aparecer el aviso temporal de WhatsApp
    await expect(page.getByText(/Pago online temporalmente por WhatsApp/i)).toHaveCount(0);
  });

  test("carrito oculta aviso de pasarela temporal cuando Izipay está activo en producción", async ({
    page,
  }) => {
    await page.goto("/catalogo", { waitUntil: "networkidle" });

    // Agregar primer producto disponible al carrito o abrir un producto
    const addBtn = page.getByRole("button", { name: /Agregar al carrito|Añadir/i }).first();
    if (await addBtn.isVisible().catch(() => false)) {
      await addBtn.click();
    } else {
      const firstProduct = page.locator('a[href^="/producto/"]').first();
      await expect(firstProduct).toBeVisible();
      await firstProduct.click();
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: /Agregar al carrito/i }).click();
    }

    const drawer = page.getByRole("dialog", { name: /Carrito de compras/i });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: /Continuar al checkout/i })).toBeVisible();

    if (IS_PROD_TARGET) {
      await expect(drawer.getByText(/Pasarela online en activación temporal/i)).toHaveCount(0);
    }
  });
});
