import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  AdminDatePicker,
  formatDateDisplay,
  isoToLocalDate,
  localDateToIso,
} from "@/components/AdminDatePicker";

const ADMIN_ROUTES_DIR = path.join(process.cwd(), "src/routes/admin");

describe("AdminDatePicker — Helpers de fecha y prevención de bug Safari macOS", () => {
  afterEach(() => {
    cleanup();
  });

  it("parsea y formatea fechas ISO sin desfase horario y rechaza fechas imposibles", () => {
    const d = isoToLocalDate("2026-12-24");
    expect(d).toBeInstanceOf(Date);
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(11);
    expect(d?.getDate()).toBe(24);
    expect(localDateToIso(d!)).toBe("2026-12-24");
    expect(formatDateDisplay("2026-12-24")).toBe("24 / 12 / 2026");

    // Fechas imposibles o mal formadas
    expect(isoToLocalDate("2026-02-31")).toBeUndefined();
    expect(isoToLocalDate("24/12/2026")).toBeUndefined();
    expect(isoToLocalDate("")).toBeUndefined();
    expect(formatDateDisplay("")).toBe("");
  });

  it("permite abrir calendario en español, elegir fecha, limpiar y nunca renderiza <input type='date'>", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <AdminDatePicker
        id="test_date"
        label="Fecha de prueba"
        value=""
        onChange={onChange}
        placeholder="Sin fecha (opcional)"
      />,
    );

    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0);

    const trigger = screen.getByLabelText("Fecha de prueba");
    expect(trigger).toHaveTextContent("Sin fecha (opcional)");

    fireEvent.click(trigger);
    const dia24 = await screen.findByRole("button", { name: /\b24 de\b/i });
    fireEvent.click(dia24);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-24$/);

    // Al tener valor, muestra formato legible y botón Limpiar
    rerender(
      <AdminDatePicker
        id="test_date"
        label="Fecha de prueba"
        value="2026-12-24"
        onChange={onChange}
      />,
    );
    expect(screen.getByLabelText("Fecha de prueba")).toHaveTextContent("24 / 12 / 2026");
    fireEvent.click(screen.getByRole("button", { name: /Limpiar/i }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("guardrail: ningún archivo en src/routes/admin/ usa <input type='date'> nativo", () => {
    const files = fs
      .readdirSync(ADMIN_ROUTES_DIR)
      .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
    const offenders: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(path.join(ADMIN_ROUTES_DIR, file), "utf8");
      if (/type\s*=\s*["']date["']/.test(content)) {
        offenders.push(file);
      }
    }

    expect(offenders).toEqual([]);
  });
});
