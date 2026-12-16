import { z } from "zod";

// ─── Fecha mínima: mismo día antes de las 5:00 pm (hora Lima), luego mañana ────

export const CORTE_ENTREGA_MISMO_DIA_HORA = 17; // 5:00 pm America/Lima

export function getFechaMinima(baseDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(baseDate);

  const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  const hour = getPart("hour");

  const dayOffset = hour >= CORTE_ENTREGA_MISMO_DIA_HORA ? 1 : 0;
  const minDateUtc = new Date(Date.UTC(year, month - 1, day + dayOffset));
  return minDateUtc.toISOString().split("T")[0]; // YYYY-MM-DD
}

// ─── Schema de validación ─────────────────────────────────────────────────────

export const checkoutSchema = z.object({
  nombre: z.string().min(2, "Ingresa tu nombre completo"),
  telefono: z
    .string()
    .min(9, "El teléfono debe tener al menos 9 dígitos")
    .regex(/^\d+$/, "Solo números"),
  email: z.string().email("Ingresa un email válido"),
  distrito_id: z.string().min(1, "Selecciona un distrito"),
  direccion: z.string().min(5, "Ingresa tu dirección completa"),
  referencia: z.string().optional(),
  fecha_entrega: z
    .string()
    .min(1, "Selecciona una fecha de entrega")
    .refine(
      (f) => f >= getFechaMinima(),
      "Pedidos antes de las 5:00 pm pueden entregarse hoy; después de las 5:00 pm desde mañana",
    ),
  hora_entrega: z.enum(["manana", "tarde", "noche"], {
    errorMap: () => ({ message: "Selecciona una hora de entrega" }),
  }),
  notas: z.string().optional(),
  acepto_terminos: z.literal(true, {
    errorMap: () => ({ message: "Debes aceptar los Términos y la Política de cambios" }),
  }),
});

export type CheckoutForm = z.infer<typeof checkoutSchema>;
