import { afterEach, describe, expect, it, vi } from "vitest";
import { checkoutSchema, getFechaMinima, getHorariosDisponibles } from "@/lib/checkout-schema";

const baseValidData = () => ({
  nombre: "María García",
  telefono: "999600482",
  email: "maria@correo.com",
  nombre_destinatario: "Ana Torres",
  distrito_id: "dist-miraflores",
  direccion: "Av. Larco 1234, Miraflores",
  referencia: "Frente al parque",
  fecha_entrega: getFechaMinima(),
  hora_entrega: "tarde" as const,
  notas: "Entregar en recepción",
  acepto_terminos: true as const,
});

describe("checkoutSchema", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("acepta un formulario válido", () => {
    const res = checkoutSchema.safeParse(baseValidData());
    expect(res.success).toBe(true);
  });

  it("rechaza si falta o es muy corto el nombre y apellido de quien recibe", () => {
    const vacio = checkoutSchema.safeParse({
      ...baseValidData(),
      nombre_destinatario: "   ",
    });
    expect(vacio.success).toBe(false);

    const muyCorto = checkoutSchema.safeParse({
      ...baseValidData(),
      nombre_destinatario: "A",
    });
    expect(muyCorto.success).toBe(false);
  });

  it("rechaza si no se aceptan los términos y condiciones (acepto_terminos false o ausente)", () => {
    const sinAceptacion = checkoutSchema.safeParse({
      ...baseValidData(),
      acepto_terminos: false,
    });
    expect(sinAceptacion.success).toBe(false);

    const sinCampo = checkoutSchema.safeParse({
      nombre: "María García",
      telefono: "999600482",
      email: "maria@correo.com",
      distrito_id: "dist-miraflores",
      direccion: "Av. Larco 1234, Miraflores",
      fecha_entrega: getFechaMinima(),
      hora_entrega: "manana",
    });
    expect(sinCampo.success).toBe(false);
  });

  it("rechaza teléfono con menos de 9 dígitos", () => {
    const res = checkoutSchema.safeParse({
      ...baseValidData(),
      telefono: "99960048",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza letras o símbolos en teléfono", () => {
    const res = checkoutSchema.safeParse({
      ...baseValidData(),
      telefono: "99960048a",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza email inválido", () => {
    const res = checkoutSchema.safeParse({
      ...baseValidData(),
      email: "correo-invalido",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza hora_entrega fuera del enum permitido", () => {
    const res = checkoutSchema.safeParse({
      ...baseValidData(),
      hora_entrega: "madrugada",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza fechas pasadas y rechaza hoy después de las 5:00 pm (hora Lima)", () => {
    vi.useFakeTimers();

    // Antes de las 5:00 pm (14:00 Lima): acepta hoy con Tarde/Noche, rechaza Mañana y ayer
    vi.setSystemTime(new Date("2026-10-12T14:00:00-05:00"));
    expect(
      checkoutSchema.safeParse({
        ...baseValidData(),
        fecha_entrega: "2026-10-12",
        hora_entrega: "tarde",
      }).success,
    ).toBe(true);
    expect(
      checkoutSchema.safeParse({
        ...baseValidData(),
        fecha_entrega: "2026-10-12",
        hora_entrega: "manana",
      }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({ ...baseValidData(), fecha_entrega: "2026-10-11" }).success,
    ).toBe(false);

    // Desde las 5:00 pm (17:00 Lima): rechaza hoy, acepta mañana
    vi.setSystemTime(new Date("2026-10-12T17:00:00-05:00"));
    expect(
      checkoutSchema.safeParse({ ...baseValidData(), fecha_entrega: "2026-10-12" }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({ ...baseValidData(), fecha_entrega: "2026-10-13" }).success,
    ).toBe(true);
  });

  it("getFechaMinima devuelve hoy antes de las 5:00 pm Lima y mañana desde las 5:00 pm (incluyendo fin de año)", () => {
    vi.useFakeTimers();

    // 10:00 Lima -> mismo día (2026-10-12)
    vi.setSystemTime(new Date("2026-10-12T10:00:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-12");

    // 16:59 Lima -> mismo día (2026-10-12)
    vi.setSystemTime(new Date("2026-10-12T16:59:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-12");

    // 17:00 Lima -> mañana (2026-10-13)
    vi.setSystemTime(new Date("2026-10-12T17:00:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-13");

    // 18:59 Lima -> mañana (2026-10-13)
    vi.setSystemTime(new Date("2026-10-12T18:59:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-13");

    // 19:00 Lima (00:00 UTC día siguiente) -> mañana en Lima sigue siendo 2026-10-13
    vi.setSystemTime(new Date("2026-10-12T19:00:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-13");

    // 23:59 Lima (04:59 UTC día siguiente) -> mañana en Lima sigue siendo 2026-10-13
    vi.setSystemTime(new Date("2026-10-12T23:59:00-05:00"));
    expect(getFechaMinima()).toBe("2026-10-13");

    // 31 de diciembre 21:00 Lima (02:00 UTC del 1 de enero) -> mañana en Lima es 2027-01-01
    vi.setSystemTime(new Date("2026-12-31T21:00:00-05:00"));
    expect(getFechaMinima()).toBe("2027-01-01");
  });

  it("getHorariosDisponibles oculta el turno mañana cuando se elige hoy y ya pasaron las 12:00 pm Lima", () => {
    // 11:59 Lima para hoy -> los 3 turnos disponibles
    expect(getHorariosDisponibles("2026-10-12", new Date("2026-10-12T11:59:00-05:00"))).toEqual([
      "manana",
      "tarde",
      "noche",
    ]);

    // 12:00 Lima para hoy -> solo tarde y noche
    expect(getHorariosDisponibles("2026-10-12", new Date("2026-10-12T12:00:00-05:00"))).toEqual([
      "tarde",
      "noche",
    ]);

    // 12:50 Lima para mañana -> los 3 turnos disponibles
    expect(getHorariosDisponibles("2026-10-13", new Date("2026-10-12T12:50:00-05:00"))).toEqual([
      "manana",
      "tarde",
      "noche",
    ]);
  });
});
