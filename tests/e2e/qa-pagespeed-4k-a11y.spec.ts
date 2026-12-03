import { test, expect, waitForHydration } from "./fixtures";

test.describe("QA SDD: PageSpeed Móvil, Fuentes Locales, Banners 4K y Accesibilidad AA", () => {
  test("Home no bloquea render con Google Fonts externo, prioriza solo Hero LCP y mantiene accesibilidad AA", async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem("fm_popup_seen", "1"));

    const externalFontRequests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("fonts.googleapis.com") || url.includes("fonts.gstatic.com")) {
        externalFontRequests.push(url);
      }
    });

    await page.goto("/");
    await waitForHydration(page, "main h1");

    // 1. Cero peticiones bloqueantes externas de Google Fonts
    expect(externalFontRequests).toEqual([]);

    // 2. Hero LCP: primer banner eager + fetchpriority=high y carga real > 0
    const heroFirstImg = page.locator("main section").first().locator("img").first();
    await expect(heroFirstImg).toHaveAttribute("loading", "eager");
    await expect(heroFirstImg).toHaveAttribute("fetchpriority", "high");
    await expect
      .poll(
        async () =>
          await heroFirstImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
        { timeout: 15_000 },
      )
      .toBe(true);

    // 3. CategoryShowcase (debajo del fold): todas las imágenes son lazy y no compiten con el LCP
    const showcaseImgs = page.locator("#categorias img");
    const showcaseCount = await showcaseImgs.count();
    expect(showcaseCount).toBeGreaterThan(0);
    for (let i = 0; i < showcaseCount; i++) {
      await expect(showcaseImgs.nth(i)).toHaveAttribute("loading", "lazy");
    }

    // 4. Botones "Ver más productos" poseen aria-label único por categoría/etiqueta
    const seeMoreAriaLabels = await page
      .locator("a", { hasText: /^Ver más productos$/i })
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") || ""));
    expect(seeMoreAriaLabels.length).toBeGreaterThan(0);
    for (const label of seeMoreAriaLabels) {
      expect(label).toMatch(/^Ver más productos de .+/);
    }
    expect(new Set(seeMoreAriaLabels).size).toBe(seeMoreAriaLabels.length);

    // 5. Contraste WCAG AA (>= 4.5:1) en textos secundarios del Footer
    const footerContrastRatio = await page.locator("footer").evaluate((footer) => {
      const parseRgb = (rgb: string) => {
        const m = rgb.match(/\d+(\.\d+)?/g);
        if (!m || m.length < 3) return [0, 0, 0];
        return [Number(m[0]), Number(m[1]), Number(m[2])];
      };
      const lum = ([r, g, b]: number[]) =>
        [r, g, b]
          .map((c) => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          })
          .reduce((acc, v, idx) => acc + v * [0.2126, 0.7152, 0.0722][idx], 0);

      const labelEl = footer.querySelector("div.text-xs.font-body") as HTMLElement | null;
      if (!labelEl) return 0;
      const fg = parseRgb(window.getComputedStyle(labelEl).color);
      const l1 = lum(fg);
      const l2 = 1; // #FFFFFF fondo footer
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    expect(footerContrastRatio).toBeGreaterThanOrEqual(4.5);
  });

  test("Menú móvil del Header abre y cierra correctamente tras optimizar el montaje condicional", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Solo aplica en viewport móvil");
    await page.addInitScript(() => sessionStorage.setItem("fm_popup_seen", "1"));
    await page.goto("/");
    await waitForHydration(page, "header");

    const openBtn = page.getByRole("button", { name: /abrir menú/i });
    await expect(openBtn).toBeVisible();
    await openBtn.click();

    await expect(page.getByText("Menú", { exact: true })).toBeVisible();
    const closeBtn = page.getByRole("button", { name: /cerrar menú/i });
    await closeBtn.click();
    await expect(closeBtn).toBeHidden();
  });
});
