import { z } from "zod";

// ─── Fecha mínima: mismo día antes de las 5:00 pm (hora Lima), luego mañana ────

export const CORTE_ENTREGA_MISMO_DIA_HORA = 17; // 5:00 pm America/Lima
export const CORTE_TURNO_MANANA_HORA = 12; // 12:00 pm America/Lima

export type HoraEntrega = "manana" | "tarde" | "noche";

export const HORARIOS_ENTREGA: ReadonlyArray<{ value: HoraEntrega; label: string }> = [
  { value: "manana", label: "Mañana · 9 am – 12 pm" },
  { value: "tarde", label: "Tarde · 12 pm – 5 pm" },
  { value: "noche", label: "Noche · 5 pm – 9 pm" },
];

function getLimaDateParts(baseDate: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(baseDate);

  const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  const hour = getPart("hour");
  const minute = getPart("minute");
  const todayIso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return { year, month, day, hour, minute, todayIso };
}

/**
 * Calcula cuánto falta en hora Lima (`America/Lima`) para el corte de entrega mismo día (5:00 p.m.).
 */
export function getCountdownCorteLima(baseDate: Date = new Date()): {
  aplicaHoy: boolean;
  horas: number;
  minutos: number;
} {
  const { hour, minute } = getLimaDateParts(baseDate);
  const minutosActuales = hour * 60 + minute;
  const minutosCorte = CORTE_ENTREGA_MISMO_DIA_HORA * 60;
  if (minutosActuales >= minutosCorte) {
    return { aplicaHoy: false, horas: 0, minutos: 0 };
  }
  const restantes = minutosCorte - minutosActuales;
  return {
    aplicaHoy: true,
    horas: Math.floor(restantes / 60),
    minutos: restantes % 60,
  };
}

export function getFechaMinima(baseDate: Date = new Date()): string {
  const { year, month, day, hour } = getLimaDateParts(baseDate);
  const dayOffset = hour >= CORTE_ENTREGA_MISMO_DIA_HORA ? 1 : 0;
  const minDateUtc = new Date(Date.UTC(year, month - 1, day + dayOffset));
  return minDateUtc.toISOString().split("T")[0]; // YYYY-MM-DD
}

/**
 * Devuelve los turnos disponibles para la fecha seleccionada según la hora actual en Lima.
 * Si el cliente elige HOY y ya pasaron las 12:00 pm, se oculta el turno de mañana (9 am – 12 pm).
 */
export function getHorariosDisponibles(
  fechaEntrega: string | null | undefined,
  baseDate: Date = new Date(),
): HoraEntrega[] {
  const { hour, todayIso } = getLimaDateParts(baseDate);
  if (!fechaEntrega || fechaEntrega !== todayIso) {
    return ["manana", "tarde", "noche"];
  }
  if (hour >= CORTE_ENTREGA_MISMO_DIA_HORA) {
    return [];
  }
  if (hour >= CORTE_TURNO_MANANA_HORA) {
    return ["tarde", "noche"];
  }
  return ["manana", "tarde", "noche"];
}

// ─── Schema de validación ─────────────────────────────────────────────────────

export const checkoutSchema = z
  .object({
    nombre: z.string().min(2, "Ingresa tu nombre completo"),
    telefono: z
      .string()
      .transform((val) => {
        const trimmed = val.trim();
        const withoutCountry = trimmed.replace(/^\+51[\s-]*/, "");
        return withoutCountry.replace(/[\s()-]+/g, "");
      })
      .pipe(
        z
          .string()
          .min(9, "El teléfono debe tener al menos 9 dígitos")
          .regex(/^\d+$/, "Solo números"),
      ),
    email: z.string().email("Ingresa un email válido"),
    nombre_destinatario: z.string().trim().min(2, "Ingresa el nombre y apellido de quien recibe"),
    es_anonimo: z.boolean().optional(),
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
  })
  .superRefine((data, ctx) => {
    const disponibles = getHorariosDisponibles(data.fecha_entrega);
    if (disponibles.length > 0 && !disponibles.includes(data.hora_entrega)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hora_entrega"],
        message: "Ese horario ya pasó para hoy; selecciona Tarde o Noche",
      });
    }
  });

export type CheckoutForm = z.infer<typeof checkoutSchema>;
