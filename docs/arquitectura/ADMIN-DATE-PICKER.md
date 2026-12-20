# AdminDatePicker — Calendario Visual Cross-Browser (Fix Safari macOS)

## 1. Análisis del problema (Safari macOS / WebKit)

En Safari para macOS, un `<input type="date">` nativo con valor vacío (`""`) presenta dos problemas de usabilidad y validación:

1. **Texto fantasma de la fecha actual:** Safari renderiza la fecha del día (ej. `20 / 12 / 2026`) aunque el valor real del input sea `""`.
2. **Bloqueo por `validity.badInput` ("Valor no válido"):** Si el administrador hace clic en el día y escribe `24` dejando el mes y el año sin tocar (porque visualmente ya parecen completos), WebKit mantiene mes y año sin confirmar internamente. Al pulsar *Guardar*, la validación nativa HTML5 bloquea todo el formulario mostrando únicamente el tooltip **"Valor no válido"**, sin icono de calendario visible para corregir la fecha.

## 2. Solución implementada

Se creó el componente compartido [AdminDatePicker.tsx](file:///c:/Users/JACK%20FRANKLIN/Desktop/Proyectos%20Idenza/Trabajos-Mayo/Floreria%20miraflores/floreria-miraflo-main/src/components/AdminDatePicker.tsx) basado en `Popover` (`@radix-ui/react-popover`) + `Calendar` (`react-day-picker`) con idioma español (`es` de `date-fns/locale`):

- **Cero `<input type="date">` nativos** en todo `src/routes/admin/*`.
- **Estado vacío explícito:** muestra `"Sin fecha (opcional)"` (o placeholder personalizado) en lugar de una fecha fantasma.
- **Formato claro en español:** `DD / MM / YYYY` en pantalla, manteniendo formato ISO estricto `YYYY-MM-DD` hacia React y Supabase PostgreSQL (`date`).
- **Inmune a desfases de zona horaria:** `isoToLocalDate()` construye fechas locales al mediodía (`12:00:00`) y valida fechas imposibles (ej. `2026-02-31` → `undefined`).
- **Seguro dentro de modales:** `PopoverContent` usa `z-[70]` y `onClick={(e) => e.stopPropagation()}` para evitar cierres accidentales del modal padre.
- **Botón "Limpiar" integrado** cuando `clearable` está activo y el campo tiene valor.

## 3. Pantallas migradas

| Módulo Admin | Archivo | Campo(s) |
|---|---|---|
| Cupones | `src/routes/admin/cupones.tsx` | `Válido desde (Lima)` y `Válido hasta (inclusive)` (con `minIso`) |
| Configuración | `src/routes/admin/config.tsx` | `Fechas bloqueadas (feriados o días sin reparto)` |
| Popup | `src/routes/admin/popup.tsx` | `Fecha de Expiración (Opcional)` |
| Testimonios / Reseñas | `src/routes/admin/testimonios.tsx` | `Fecha de la reseña` |

> **Nota sobre `/checkout` (`src/routes/checkout.tsx`):** El campo `fecha_entrega` en la tienda pública se mantiene como `<input type="date">` porque siempre nace prellenado con `defaultValues.fecha_entrega = fechaMinima` (nunca vacío, por lo que no sufre el bug de fecha fantasma en Safari) y conserva la rueda nativa ergonómica de iOS/Android para compradores móviles.

## 4. Pruebas y prevención de regresiones

- **Unitarias y guardrail estático:** `tests/unit/admin-date-picker.test.tsx` verifica parsing/formateo de fechas, selección/limpieza interactiva, restricción `minIso` y garantiza que **ningún archivo en `src/routes/admin/` vuelva a usar `type="date"`**.
- **UI interactivo de cupones:** `tests/unit/cupones-admin-form.test.tsx` simula la creación completa de `NAVIDAD10` (10%, compra mínima S/ 99, rango de fechas en calendario visual).
- **Seguridad RLS y E2E:** `npm run test:rls` + `tests/e2e/fase4-cupones.spec.ts` + `tests/e2e/fase2-legales-horarios.spec.ts`.
