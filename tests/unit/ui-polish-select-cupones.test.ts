import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

describe("Pulido visual — select.appearance-none y barra de filtros en /admin/cupones", () => {
  it("src/styles.css define reset cross-browser para evitar doble flecha en select.appearance-none", () => {
    const css = fs.readFileSync(path.join(ROOT, "src/styles.css"), "utf8");
    expect(css).toContain("select.appearance-none");
    expect(css).toContain("-webkit-appearance: none;");
    expect(css).toContain("-moz-appearance: none;");
    expect(css).toContain("appearance: none;");
    expect(css).toContain("background-image: none;");
    expect(css).toContain("select.appearance-none::-ms-expand");
    expect(css).toContain("display: none;");
  });

  it("/admin/pedidos mantiene appearance-none, pr-9 y cursor-pointer junto al icono ChevronDown", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/routes/admin/pedidos.tsx"), "utf8");
    expect(src).toMatch(/<select[\s\S]*?pl-3 pr-9[\s\S]*?appearance-none cursor-pointer/);
    expect(src).toContain("whitespace-nowrap");
  });

  it("/admin/cupones evita el wrap huérfano del filtro Agotados en escritorio mediano", () => {
    const src = fs.readFileSync(path.join(ROOT, "src/routes/admin/cupones.tsx"), "utf8");
    expect(src).toContain("flex flex-col lg:flex-row gap-3 lg:items-center justify-between");
    expect(src).toContain("flex flex-wrap lg:flex-nowrap gap-1.5 shrink-0");
    expect(src).toContain("whitespace-nowrap");
    expect(src).toContain('"Todos"');
    expect(src).toContain('"Activos"');
    expect(src).toContain('"Inactivos"');
    expect(src).toContain('"Vencidos"');
    expect(src).toContain('"Agotados"');
  });
});
