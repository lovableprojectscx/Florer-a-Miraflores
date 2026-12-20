import { useState } from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import { es } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Convierte una cadena ISO `YYYY-MM-DD` en un `Date` local al mediodía (12:00)
 * para evitar desplazamientos de ±1 día por zonas horarias / DST.
 */
export function isoToLocalDate(iso: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return undefined;
  }
  return date;
}

/**
 * Convierte un objeto `Date` local a cadena ISO `YYYY-MM-DD`.
 */
export function localDateToIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Formatea `YYYY-MM-DD` a `DD / MM / YYYY` para lectura natural en español.
 */
export function formatDateDisplay(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d} / ${m} / ${y}`;
}

export interface AdminDatePickerProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (iso: string) => void;
  minIso?: string;
  maxIso?: string;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
  buttonClassName?: string;
  ariaLabel?: string;
}

/**
 * Selector de fecha visual cross-browser para el panel Admin (Safari macOS, iOS, Chrome, Firefox).
 *
 * Reemplaza `<input type="date">` nativo para eliminar el bug de Safari donde un campo vacío
 * renderiza la fecha actual como texto fantasma y dispara "Valor no válido" (`validity.badInput`)
 * al editar solo el día o el mes.
 */
export function AdminDatePicker({
  id,
  label,
  value,
  onChange,
  minIso,
  maxIso,
  placeholder = "Sin fecha (opcional)",
  clearable = true,
  className,
  buttonClassName,
  ariaLabel,
}: AdminDatePickerProps) {
  const [open, setOpen] = useState(false);
  const selectedDate = isoToLocalDate(value);
  const minDate = minIso ? isoToLocalDate(minIso) : undefined;
  const maxDate = maxIso ? isoToLocalDate(maxIso) : undefined;

  const disabledMatcher =
    minDate && maxDate
      ? [{ before: minDate }, { after: maxDate }]
      : minDate
        ? { before: minDate }
        : maxDate
          ? { after: maxDate }
          : undefined;

  return (
    <div className={className}>
      {(label || (clearable && value)) && (
        <div className="flex items-center justify-between mb-1">
          {label ? (
            <label
              htmlFor={id}
              className="block font-body text-xs uppercase tracking-widest text-[#8A7A6E]"
            >
              {label}
            </label>
          ) : (
            <span />
          )}
          {clearable && value && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="font-body text-[10px] uppercase tracking-wider text-[#9B4850] hover:underline cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-label={ariaLabel}
            className={cn(
              "w-full h-10 px-3 border border-[#E8DDD0] bg-white hover:border-[#C4956A] font-body text-sm text-left flex items-center justify-between gap-2 transition-colors cursor-pointer",
              buttonClassName,
            )}
          >
            <span className={value ? "text-[#2C2420]" : "text-[#8A7A6E]"}>
              {value ? formatDateDisplay(value) : placeholder}
            </span>
            <CalendarIcon className="h-4 w-4 text-[#8A7A6E] shrink-0" strokeWidth={1.5} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          onClick={(e) => e.stopPropagation()}
          className="w-auto p-0 bg-white border border-[#E8DDD0] shadow-lg z-[70]"
        >
          <Calendar
            mode="single"
            locale={es}
            selected={selectedDate}
            defaultMonth={selectedDate ?? minDate ?? new Date()}
            disabled={disabledMatcher}
            onSelect={(day) => {
              onChange(day ? localDateToIso(day) : "");
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
