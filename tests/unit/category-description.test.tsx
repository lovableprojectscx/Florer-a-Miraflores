import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CategoryDescription } from "@/components/CategoryDescription";
import { buildCategoriaMetaDescription } from "@/lib/categorias-utils";

afterEach(() => {
  cleanup();
});

describe("buildCategoriaMetaDescription", () => {
  it("usa fallback estándar para categoría padre sin descripción", () => {
    expect(buildCategoriaMetaDescription("Arreglos Fúnebres", null)).toBe(
      "Explora Arreglos Fúnebres en Florería Miraflores. Delivery en Lima.",
    );
    expect(buildCategoriaMetaDescription("Arreglos Fúnebres", "   ")).toBe(
      "Explora Arreglos Fúnebres en Florería Miraflores. Delivery en Lima.",
    );
  });

  it("usa fallback estándar para subcategoría sin descripción", () => {
    expect(buildCategoriaMetaDescription("Coronas Fúnebres", "", "Arreglos Fúnebres")).toBe(
      "Coronas Fúnebres en Florería Miraflores. Delivery en Lima.",
    );
  });

  it("normaliza saltos de línea y espacios en descripciones cortas", () => {
    const desc = "  Coronas fúnebres\n\nen Lima   con entrega el mismo día. ";
    expect(buildCategoriaMetaDescription("Coronas Fúnebres", desc)).toBe(
      "Coronas fúnebres en Lima con entrega el mismo día.",
    );
  });

  it("trunca limpiamente descripciones largas a <= 160 caracteres con elipsis", () => {
    const longDesc =
      "Coronas fúnebres elegantes elaboradas con flores frescas del día en Florería Miraflores. Entrega rápida en velatorios de Miraflores, Surco, San Borja, San Isidro y todo Lima Metropolitana.";
    const result = buildCategoriaMetaDescription("Coronas Fúnebres", longDesc);
    expect(result.length).toBeLessThanOrEqual(160);
    expect(result.endsWith("…")).toBe(true);
    expect(result).toContain("Coronas fúnebres elegantes");
  });
});

describe("CategoryDescription", () => {
  it("no renderiza nada cuando la descripción es null o vacía", () => {
    const { container: c1 } = render(<CategoryDescription descripcion={null} />);
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(<CategoryDescription descripcion={"   \n  "} />);
    expect(c2.firstChild).toBeNull();
  });

  it("renderiza descripción corta sin botón Ver más", () => {
    render(
      <CategoryDescription descripcion="Coronas fúnebres elaboradas con flores frescas del día en Lima." />,
    );
    expect(screen.getByTestId("category-description")).toBeInTheDocument();
    expect(screen.getByText(/Coronas fúnebres elaboradas/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ver más/i })).not.toBeInTheDocument();
  });

  it("renderiza descripción larga con recorte inicial y alterna Ver más / Ver menos manteniendo todo el texto en el DOM", () => {
    const longDesc =
      "Coronas fúnebres elegantes elaboradas con flores frescas del día en Florería Miraflores. Entrega rápida y respetuosa en velatorios de Miraflores, Surco, San Borja, San Isidro, Barranco y todo Lima Metropolitana con atención personalizada las 24 horas.";
    render(<CategoryDescription descripcion={longDesc} />);

    // El texto completo está en el DOM SSR para indexación de Google
    expect(screen.getByText(longDesc)).toBeInTheDocument();

    const toggleBtn = screen.getByRole("button", { name: /ver más/i });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggleBtn);
    expect(screen.getByRole("button", { name: /ver menos/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
