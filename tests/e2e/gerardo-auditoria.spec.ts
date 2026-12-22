import { test, expect, waitForHydration } from "./fixtures";

test.describe("Auditoría UX & Admin — FAB sin solapamiento en tablet/laptop y deep-link /admin/config", () => {
  for (const vp of [
    { name: "tablet 768x1024", width: 768, height: 1024 },
    { name: "laptop chica 900x768", width: 900, height: 768 },
  ]) {
    test(`en ${vp.name}, WhatsappFab no tapa la barra fija de Comprar ahora en ficha de producto`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/catalogo");
      await waitForHydration(page, "main article a");

      // Abrir la primera ficha de producto real del catálogo
      await page.locator("main article a").first().click();
      await expect(page).toHaveURL(/\/producto\//, { timeout: 10000 });

      const stickyBar = page.getByTestId("sticky-buy-bar");
      const fab = page.getByTestId("whatsapp-fab");
      await expect(stickyBar).toBeVisible();
      await expect(fab).toBeVisible();

      const barBox = await stickyBar.boundingBox();
      const fabBox = await fab.boundingBox();
      expect(barBox).not.toBeNull();
      expect(fabBox).not.toBeNull();

      // El borde inferior del FAB debe quedar estrictamente por encima del borde superior de la barra fija
      expect(fabBox!.y + fabBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
    });
  }

  test("abrir directo /admin/config sin sesión preserva redirect=/admin/config en /admin-login", async ({
    page,
  }) => {
    await page.goto("/admin/config");
    await expect(page).toHaveURL(/\/admin-login\?redirect=%2Fadmin%2Fconfig/, { timeout: 10000 });
  });
});
