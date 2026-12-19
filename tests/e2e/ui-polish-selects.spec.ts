import { test, expect, waitForHydration } from "./fixtures";

test.describe("UI Polish — Selectores sin doble flecha y layout limpio", () => {
  test("Checkout aplica appearance: none y background-image: none en #distrito_id y #hora_entrega", async ({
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
                nombre: "Ramo Prueba UI",
                precio: 150,
                imagen: "",
                cantidad: 1,
                sku: "FM-UI-01",
              },
            ],
          },
          version: 0,
        }),
      );
    });

    await page.goto("/checkout");
    await waitForHydration(page, "main form");

    for (const selector of ["#distrito_id", "#hora_entrega"]) {
      const styles = await page.locator(selector).evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return {
          appearance: cs.appearance,
          webkitAppearance: cs.webkitAppearance,
          backgroundImage: cs.backgroundImage,
        };
      });
      expect(styles.appearance).toBe("none");
      expect(styles.webkitAppearance).toBe("none");
      expect(styles.backgroundImage).toBe("none");
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
