import { describe, expect, it } from "vitest";
import { getCountdownCorteLima } from "@/lib/checkout-schema";

describe("Sprint 2 — Countdown corte 5:00 p.m. hora Lima", () => {
  it("calcula correctamente horas y minutos restantes antes de las 5:00 p.m. Lima", () => {
    // 14:30 hora Lima = 19:30 UTC -> faltan 2h 30m
    const res = getCountdownCorteLima(new Date("2026-12-17T19:30:00Z"));
    expect(res).toEqual({ aplicaHoy: true, horas: 2, minutos: 30, horaCorteLabel: "5:00 p. m." });
  });

  it("indica entrega desde mañana a partir de las 5:00 p.m. Lima", () => {
    // 17:05 hora Lima = 22:05 UTC -> ya pasó el corte
    const res = getCountdownCorteLima(new Date("2026-12-17T22:05:00Z"));
    expect(res).toEqual({ aplicaHoy: false, horas: 0, minutos: 0, horaCorteLabel: "5:00 p. m." });
  });
});
