import { z } from "zod";
import type { HorariosConfig, HorariosFranjaConfig } from "@/types/database";

// ─── Fecha mínima: mismo día antes del corte configurado (default 5:00 pm Lima), luego siguiente día hábil ────

export const CORTE_ENTREGA_MISMO_DIA_HORA = 17; // 5:00 pm America/Lima
export const CORTE_TURNO_MANANA_HORA = 12; // 12:00 pm America/Lima

export type HoraEntrega = "manana" | "tarde" | "noche";

export const HORARIOS_ENTREGA: ReadonlyArray<{ value: HoraEntrega; label: string }> = [
  { value: "manana", label: "Mañana · 9 am – 12 pm" },
  { value: "tarde", label: "Tarde · 12 pm – 5 pm" },
  { value: "noche", label: "Noche · 5 pm – 9 pm" },
];

export const DEFAULT_HORARIOS_CONFIG: HorariosConfig = {
  corte_mismo_dia_hora: CORTE_ENTREGA_MISMO_DIA_HORA,
  franjas: [
    { value: "manana", label: "Mañana · 9 am – 12 pm", hora_corte: 12, activo: true },
    { value: "tarde", label: "Tarde · 12 pm – 5 pm", hora_corte: 17, activo: true },
    { value: "noche", label: "Noche · 5 pm – 9 pm", hora_corte: 17, activo: true },
  ],
  fechas_bloqueadas: [],
  dias_bloqueados: [],
};

function clampHour(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(23, Math.floor(num)));
}

export function resolveHorariosConfig(raw?: HorariosConfig | null): HorariosConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_HORARIOS_CONFIG;

  const corte = clampHour(raw.corte_mismo_dia_hora, CORTE_ENTREGA_MISMO_DIA_HORA);
  const franjasRaw = Array.isArray(raw.franjas) ? raw.franjas : [];
  const validValues = new Set<HoraEntrega>(["manana", "tarde", "noche"]);

  const franjas: HorariosFranjaConfig[] = DEFAULT_HORARIOS_CONFIG.franjas.map((def) => {
    const found = franjasRaw.find((f) => f && validValues.has(f.value) && f.value === def.value);
    if (!found) return def;
    return {
      value: def.value,
      label: typeof found.label === "string" && found.label.trim() ? found.label.trim() : def.label,
      hora_corte: clampHour(found.hora_corte, def.hora_corte),
      activo: typeof found.activo === "boolean" ? found.activo : true,
    };
  });

  const fechasBloqueadas = Array.isArray(raw.fechas_bloqueadas)
    ? Array.from(
        new Set(
          raw.fechas_bloqueadas
            .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
            .sort(),
        ),
      )
    : [];

  const diasBloqueadosRaw = Array.isArray(raw.dias_bloqueados)
    ? Array.from(
        new Set(
          raw.dias_bloqueados
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ).sort((a, b) => a - b)
    : [];
  // Defensa en profundidad: nunca bloquear los 7 días de la semana
  const diasBloqueados = diasBloqueadosRaw.length >= 7 ? [] : diasBloqueadosRaw;

  return {
    corte_mismo_dia_hora: corte,
    franjas,
    fechas_bloqueadas: fechasBloqueadas,
    dias_bloqueados: diasBloqueados,
  };
}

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

export function isFechaBloqueada(
  fechaIso: string | null | undefined,
  horariosConfig?: HorariosConfig | null,
): boolean {
  if (!fechaIso || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return false;
  const cfg = resolveHorariosConfig(horariosConfig);
  if (cfg.fechas_bloqueadas.includes(fechaIso)) return true;
  if (cfg.dias_bloqueados.length > 0) {
    const [y, m, d] = fechaIso.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (cfg.dias_bloqueados.includes(dow)) return true;
  }
  return false;
}

export function formatHoraCorte(hour: number): string {
  const h = clampHour(hour, 17);
  if (h === 0) return "12:00 a. m.";
  if (h < 12) return `${h}:00 a. m.`;
  if (h === 12) return "12:00 p. m.";
  return `${h - 12}:00 p. m.`;
}

/**
 * Calcula cuánto falta en hora Lima (`America/Lima`) para el corte de entrega mismo día.
 */
export function getCountdownCorteLima(
  baseDate: Date = new Date(),
  horariosConfig?: HorariosConfig | null,
): {
  aplicaHoy: boolean;
  horas: number;
  minutos: number;
  horaCorteLabel: string;
} {
  const cfg = resolveHorariosConfig(horariosConfig);
  const { hour, minute, todayIso } = getLimaDateParts(baseDate);
  const horaCorteLabel = formatHoraCorte(cfg.corte_mismo_dia_hora);

  if (isFechaBloqueada(todayIso, cfg)) {
    return { aplicaHoy: false, horas: 0, minutos: 0, horaCorteLabel };
  }

  const minutosActuales = hour * 60 + minute;
  const minutosCorte = cfg.corte_mismo_dia_hora * 60;
  if (minutosActuales >= minutosCorte) {
    return { aplicaHoy: false, horas: 0, minutos: 0, horaCorteLabel };
  }
  const restantes = minutosCorte - minutosActuales;
  return {
    aplicaHoy: true,
    horas: Math.floor(restantes / 60),
    minutos: restantes % 60,
    horaCorteLabel,
  };
}

export function getFechaMinima(
  baseDate: Date = new Date(),
  horariosConfig?: HorariosConfig | null,
): string {
  const cfg = resolveHorariosConfig(horariosConfig);
  const { year, month, day, hour } = getLimaDateParts(baseDate);
  let dayOffset = hour >= cfg.corte_mismo_dia_hora ? 1 : 0;

  // Saltar días/fechas bloqueadas o sin franjas disponibles hoy (máximo 30 días de búsqueda de seguridad)
  for (let i = 0; i < 30; i++) {
    const candidate = new Date(Date.UTC(year, month - 1, day + dayOffset))
      .toISOString()
      .split("T")[0];
    if (!isFechaBloqueada(candidate, cfg)) {
      if (dayOffset > 0 || getHorariosDisponibles(candidate, baseDate, cfg).length > 0) {
        return candidate;
      }
    }
    dayOffset++;
  }

  return new Date(Date.UTC(year, month - 1, day + dayOffset)).toISOString().split("T")[0];
}

/**
 * Devuelve las franjas horarias activas y disponibles para la fecha seleccionada según la hora actual en Lima.
 */
export function getHorariosDisponibles(
  fechaEntrega: string | null | undefined,
  baseDate: Date = new Date(),
  horariosConfig?: HorariosConfig | null,
): HoraEntrega[] {
  const cfg = resolveHorariosConfig(horariosConfig);
  const activas = cfg.franjas.filter((f) => f.activo);
  if (activas.length === 0) return [];

  if (fechaEntrega && isFechaBloqueada(fechaEntrega, cfg)) {
    return [];
  }

  const { hour, todayIso } = getLimaDateParts(baseDate);
  if (!fechaEntrega || fechaEntrega !== todayIso) {
    return activas.map((f) => f.value);
  }
  if (hour >= cfg.corte_mismo_dia_hora) {
    return [];
  }

  return activas.filter((f) => hour < f.hora_corte).map((f) => f.value);
}

export function getFranjasActivasConfig(
  horariosConfig?: HorariosConfig | null,
): HorariosFranjaConfig[] {
  return resolveHorariosConfig(horariosConfig).franjas.filter((f) => f.activo);
}

// ─── Schema de validación ─────────────────────────────────────────────────────

export function createCheckoutSchema(horariosConfig?: HorariosConfig | null) {
  const cfg = resolveHorariosConfig(horariosConfig);
  const corteLabel = formatHoraCorte(cfg.corte_mismo_dia_hora);

  return z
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
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato de fecha inválido")
        .refine(
          (f) => f >= getFechaMinima(new Date(), cfg),
          `Pedidos antes de las ${corteLabel} pueden entregarse hoy; después de las ${corteLabel} desde el siguiente día disponible`,
        )
        .refine(
          (f) => !isFechaBloqueada(f, cfg),
          "No realizamos entregas en la fecha seleccionada; elige otro día",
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
      if (isFechaBloqueada(data.fecha_entrega, cfg)) return;
      const disponibles = getHorariosDisponibles(data.fecha_entrega, new Date(), cfg);
      if (!disponibles.includes(data.hora_entrega)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["hora_entrega"],
          message: "Ese horario ya no está disponible para la fecha elegida; selecciona otro turno",
        });
      }
    });
}

export const checkoutSchema = createCheckoutSchema();

export type CheckoutForm = z.infer<typeof checkoutSchema>;
