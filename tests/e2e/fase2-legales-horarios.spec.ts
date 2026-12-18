import { test, expect } from "./fixtures";

test.describe("Fase 2 — Páginas Legales Editables y Protección de /admin/legales", () => {
  test("Términos, Privacidad y Cambios cargan desde BD sin errores ni scroll horizontal", async ({
    page,
  }) => {
    const rutas = [
      { path: "/terminos", heading: "Términos y condiciones" },
      { path: "/privacidad", heading: "Política de privacidad" },
      { path: "/cambios-y-devoluciones", heading: "Política de cambios y devoluciones" },
    ];

    for (const r of rutas) {
      await page.goto(r.path);
      await expect(page.locator("h1")).toHaveText(r.heading, { timeout: 10000 });
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflow).toBe(false);
    }
  });

  test("Ruta /admin/legales redirige a /admin-login sin sesión activa", async ({ page }) => {
    await page.goto("/admin/legales");
    await expect(page).toHaveURL(/\/admin-login/, { timeout: 10000 });
  });
});
