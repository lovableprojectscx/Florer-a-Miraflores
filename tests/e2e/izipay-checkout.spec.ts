import { test, expect } from "@playwright/test";

test.describe("Izipay Checkout — Resiliencia, Failover y Confirmación", () => {
  test("página /confirmacion con pagado=1 muestra confirmación de pago verificado con Izipay", async ({
    page,
  }) => {
    await page.goto("/confirmacion?numero=FM-123456&email=cliente%40ejemplo.com&pagado=1", {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("heading", { name: /¡Pago confirmado!/i })).toBeVisible();
    await expect(page.getByText(/Pago verificado con Izipay/i)).toBeVisible();
    await expect(page.getByText("FM-123456")).toBeVisible();
    await expect(page.getByRole("link", { name: /Escribir por WhatsApp/i })).toBeVisible();
    // No debe mostrar el aviso de modo temporal cuando ya fue pagado online
    await expect(page.getByText(/Pago online temporalmente por WhatsApp/i)).toHaveCount(0);
  });

  test("página /confirmacion sin pagado=1 mantiene flujo estándar de pedido recibido", async ({
    page,
  }) => {
    await page.goto("/confirmacion?numero=FM-654321&email=cliente%40ejemplo.com", {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("heading", { name: /¡Tu pedido fue recibido!/i })).toBeVisible();
    await expect(page.getByText("FM-654321")).toBeVisible();
  });

  test("Edge Function create-izipay-payment rechaza formato inválido y no filtra secretos", async ({
    request,
  }) => {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
    test.skip(!supabaseUrl || !anonKey, "Requiere VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY");

    const res = await request.post(`${supabaseUrl}/functions/v1/create-izipay-payment`, {
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey!,
      },
      data: { numeroPedido: "INVALID-ORDER" },
    });

    // 400 con secrets configurados; 503 antes de cargar secrets de Sandbox
    expect([400, 503]).toContain(res.status());
    const text = await res.text();
    expect(text).not.toMatch(/testpassword_|prodpassword_|SERVICE_ROLE/i);
  });
});
