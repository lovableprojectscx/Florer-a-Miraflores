import { describe, expect, it } from "vitest";
import {
  computeHmacSha256Hex,
  isValidOrderNumber,
  mapIzipayErrorToSpanish,
  parseIzipayPaymentResult,
  solesToCents,
  timingSafeEqualHex,
  verifyIzipaySignature,
} from "@/lib/izipay";

describe("izipay helpers — seguridad, montos, firmas HMAC-SHA256 y failover", () => {
  it("convierte soles a céntimos exactos sin errores de punto flotante", () => {
    expect(solesToCents(1)).toBe(100);
    expect(solesToCents(19.99)).toBe(1999);
    expect(solesToCents(129.9)).toBe(12990);
    expect(solesToCents(245.55)).toBe(24555);
    expect(() => solesToCents(0)).toThrow();
    expect(() => solesToCents(-10)).toThrow();
    expect(() => solesToCents(Number.NaN)).toThrow();
  });

  it("valida estrictamente formato FM-XXXXXX", () => {
    expect(isValidOrderNumber("FM-123456")).toBe(true);
    expect(isValidOrderNumber("FM-000001")).toBe(true);
    expect(isValidOrderNumber("FM-12345")).toBe(false);
    expect(isValidOrderNumber("FM-1234567")).toBe(false);
    expect(isValidOrderNumber("FM-123456; DROP TABLE pedidos")).toBe(false);
    expect(isValidOrderNumber("")).toBe(false);
  });

  it("compara hashes hexadecimales en tiempo constante", () => {
    expect(timingSafeEqualHex("abcd1234", "ABCD1234")).toBe(true);
    expect(timingSafeEqualHex("abcd1234", "abcd1235")).toBe(false);
    expect(timingSafeEqualHex("", "")).toBe(false);
    expect(timingSafeEqualHex("abc", "abcd")).toBe(false);
  });

  it("verifica firmas HMAC-SHA256 válidas y rechaza payloads manipulados", async () => {
    const secret = "test_hmac_secret_2026";
    const rawAnswer = JSON.stringify({
      orderStatus: "PAID",
      orderDetails: {
        orderId: "FM-654321",
        orderTotalAmount: 15500,
        orderCurrency: "PEN",
      },
      transactions: [{ uuid: "tx-uuid-001" }],
    });

    const validHash = await computeHmacSha256Hex(rawAnswer, secret);
    expect(await verifyIzipaySignature(rawAnswer, validHash, secret)).toBe(true);
    expect(await verifyIzipaySignature(rawAnswer, validHash.toUpperCase(), secret)).toBe(true);

    // Manipulación de monto en rawAnswer -> firma inválida
    const tampered = rawAnswer.replace("15500", "100");
    expect(await verifyIzipaySignature(tampered, validHash, secret)).toBe(false);

    // Clave equivocada -> firma inválida
    expect(await verifyIzipaySignature(rawAnswer, validHash, "wrong_secret")).toBe(false);

    // Algoritmo no permitido -> rechazado
    expect(await verifyIzipaySignature(rawAnswer, validHash, secret, "md5")).toBe(false);
  });

  it("parsea y valida respuesta PAID, rechaza discrepancias de monto, moneda u orden", () => {
    const validRaw = JSON.stringify({
      orderStatus: "PAID",
      orderDetails: {
        orderId: "FM-102030",
        orderTotalAmount: 18000,
        orderCurrency: "PEN",
      },
      transactions: [{ uuid: "izi-tx-999" }],
    });

    const ok = parseIzipayPaymentResult(validRaw, "FM-102030", 18000);
    expect(ok.ok).toBe(true);
    expect(ok.paid).toBe(true);
    expect(ok.transactionUuid).toBe("izi-tx-999");

    // Discrepancia de monto (ataque de tampering)
    const badAmount = parseIzipayPaymentResult(validRaw, "FM-102030", 18500);
    expect(badAmount.ok).toBe(false);
    expect(badAmount.paid).toBe(false);
    expect(badAmount.errorCode).toBe("AMOUNT_MISMATCH");

    // Discrepancia de orden
    const badOrder = parseIzipayPaymentResult(validRaw, "FM-999999", 18000);
    expect(badOrder.ok).toBe(false);
    expect(badOrder.errorCode).toBe("ORDER_MISMATCH");

    // Moneda USD rechazada
    const badCurrency = parseIzipayPaymentResult(
      validRaw.replace("PEN", "USD"),
      "FM-102030",
      18000,
    );
    expect(badCurrency.ok).toBe(false);
    expect(badCurrency.errorCode).toBe("CURRENCY_MISMATCH");

    // Estado UNPAID -> ok=true pero paid=false
    const unpaid = parseIzipayPaymentResult(validRaw.replace("PAID", "UNPAID"), "FM-102030", 18000);
    expect(unpaid.ok).toBe(true);
    expect(unpaid.paid).toBe(false);

    // JSON corrupto
    const corrupt = parseIzipayPaymentResult("{invalid", "FM-102030", 18000);
    expect(corrupt.ok).toBe(false);
    expect(corrupt.errorCode).toBe("INVALID_JSON");
  });

  it("traduce códigos de error Izipay a mensajes claros de failover en español", () => {
    expect(mapIzipayErrorToSpanish("TIMEOUT")).toContain("tardó demasiado");
    expect(mapIzipayErrorToSpanish("PSP_003")).toContain("rechazada");
    expect(mapIzipayErrorToSpanish("PSP_010")).toContain("3D Secure");
    expect(mapIzipayErrorToSpanish("CLIENT_300")).toContain("datos de tu tarjeta");
    expect(mapIzipayErrorToSpanish("NETWORK_ERROR")).toContain("WhatsApp");
  });
});
