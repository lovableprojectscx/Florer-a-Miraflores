import { test, expect } from "./fixtures";

test.describe("Categorías públicas — visibilidad y navegación sin categorías vacías", () => {
  test("Cada categoría que aparece en el menú abre con >= 1 producto (recorre los links del menú)", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(120_000);

    await page.goto("/catalogo");
    await expect(page.locator("header").first()).toBeVisible();

    const urlsMenu = new Set<string>();

    if (isMobile) {
      const menuBtn = page.getByRole("button", { name: /abrir menú/i });
      await menuBtn.click();

      // Recolectar padres visibles en el drawer móvil
      const parentHrefs = await page
        .locator('header a[href^="/categoria/"]')
        .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? "").filter(Boolean));
      for (const href of parentHrefs) urlsMenu.add(href);

      // Expandir cada categoría con subcategorías para recolectar sus hijas visibles
      const expandBtns = page.locator('header button[aria-label^="Expandir "]');
      const count = await expandBtns.count();
      for (let i = 0; i < count; i++) {
        await expandBtns.nth(i).click();
        const subHrefs = await page
          .locator('header ul a[href^="/categoria/"]')
          .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? "").filter(Boolean));
        for (const href of subHrefs) urlsMenu.add(href);
      }
    } else {
      const navItems = page.locator("header nav ul > li");
      const itemCount = await navItems.count();

      for (let i = 0; i < itemCount; i++) {
        const li = navItems.nth(i);
        await li.hover();
        const hrefs = await li
          .locator('a[href^="/categoria/"]')
          .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? "").filter(Boolean));
        for (const href of hrefs) urlsMenu.add(href);
      }
    }

    const listaUrls = Array.from(urlsMenu);
    expect(listaUrls.length).toBeGreaterThan(0);

    for (const url of listaUrls) {
      const response = await page.goto(url);
      expect(response?.status(), `Status HTTP inesperado en ${url}`).toBeLessThan(400);

      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.getByText(/categoría no encontrada|page not found/i)).toHaveCount(0);

      // Excepción de negocio en filtrarCategoriasVisibles: Complementos y Orquídeas muestran todas sus subcategorías
      const esExcepcionMenu =
        url.startsWith("/categoria/complementos/") || url.startsWith("/categoria/orquideas/");

      if (!esExcepcionMenu) {
        await expect(
          page.getByText(/próximamente/i),
          `La URL del menú ${url} no debe mostrar 'próximamente'`,
        ).toHaveCount(0);

        const productLinks = page.locator('main a[href^="/producto/"]');
        await expect(
          productLinks.first(),
          `La categoría visible ${url} debe mostrar al menos 1 producto`,
        ).toBeVisible();
      }
    }
  });

  test("/categoria/ocasion/nacimientos no da 404 (funciona antes de SQL 003 y redirige a /categoria/nacimientos después)", async ({
    page,
  }) => {
    const response = await page.goto("/categoria/ocasion/nacimientos");
    expect(response?.status()).toBeLessThan(400);

    await expect(page).toHaveURL(/\/categoria\/nacimientos$/);
    await expect(page.getByRole("heading", { name: /nacimientos/i })).toBeVisible();
    await expect(page.getByText(/no encontrado|page not found/i)).toHaveCount(0);

    const productLinks = page.locator('main a[href^="/producto/"]');
    await expect(productLinks.first()).toBeVisible();
  });

  test("Condolencias (/categoria/defuncion) respeta estado activo/pausado y no mezcla arreglos festivos (RF-003a)", async ({
    page,
  }) => {
    await page.goto("/categoria/defuncion");
    await expect(page.locator("h1")).toHaveText(/condolencias/i);

    const productLinks = page.locator('main a[href^="/producto/"]');
    const totalProductos = await productLinks.count();

    if (totalProductos > 0) {
      await expect(page.getByRole("link", { name: "Coronas Fúnebres" }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Cruces" }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Lágrima con Pedestal" }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Lágrimas" }).first()).toBeVisible();
      await expect(productLinks.first()).toBeVisible();
    } else {
      // Si Condolencias está temporalmente pausada sin productos activos, debe marcar noindex y mostrar estado vacío limpio
      const robots = await page.locator('meta[name="robots"]').getAttribute("content");
      expect(robots).toContain("noindex");
      await expect(page.getByText(/próximamente/i)).toBeVisible();
    }

    // No debe mostrar arreglos festivos de girasoles
    await expect(page.getByText("Arreglo Festivo Luz Dorada N° 4")).toHaveCount(0);
  });
});
