import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LegalDocumentView } from "@/components/LegalDocumentView";
import {
  createCheckoutSchema,
  getCountdownCorteLima,
  getFechaMinima,
  getHorariosDisponibles,
  isFechaBloqueada,
  resolveHorariosConfig,
} from "@/lib/checkout-schema";
import type { HorariosConfig } from "@/types/database";

const CUSTOM_HORARIOS: HorariosConfig = {
  corte_mismo_dia_hora: 15, // 3:00 pm
  franjas: [
    { value: "manana", label: "Mañana · 9 am – 12 pm", hora_corte: 11, activo: true },
    { value: "tarde", label: "Tarde · 12 pm – 5 pm", hora_corte: 15, activo: true },
    { value: "noche", label: "Noche · 5 pm – 9 pm", hora_corte: 15, activo: false },
  ],
  fechas_bloqueadas: ["2026-12-25"],
  dias_bloqueados: [0], // Domingos bloqueados
};

describe("Fase 2 — LegalDocumentView (Páginas Legales editables)", () => {
  it("renderiza el documento Markdown desde BD y sanitiza enlaces javascript:", () => {
    render(
      <LegalDocumentView
        pagina={{
          slug: "terminos",
          titulo: "Términos Editados",
          ultima_actualizacion: "18 de diciembre de 2026",
          contenido_markdown:
            "## 1. Prueba\n\nTexto **en negrita** con [enlace seguro](/privacidad) y [malo](javascript:alert(1)).",
          updated_at: "2026-12-18T17:00:00Z",
        }}
        fallback={<div>Fallback</div>}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Términos Editados" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/18 de diciembre de 2026/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "enlace seguro" })).toHaveAttribute(
      "href",
      "/privacidad",
    );
    expect(screen.getByRole("link", { name: "malo" })).toHaveAttribute("href", "#");
    expect(screen.queryByText("Fallback")).not.toBeInTheDocument();
  });

  it("muestra el fallback si pagina es null", () => {
    render(<LegalDocumentView pagina={null} fallback={<div>Contenido Fallback</div>} />);
    expect(screen.getByText("Contenido Fallback")).toBeInTheDocument();
  });
});

describe("Fase 2 — Motor configurable de Horarios y Fechas Bloqueadas", () => {
  it("detecta fechas bloqueadas exactas y días de la semana bloqueados (domingos)", () => {
    expect(isFechaBloqueada("2026-12-25", CUSTOM_HORARIOS)).toBe(true); // feriado
    expect(isFechaBloqueada("2026-12-20", CUSTOM_HORARIOS)).toBe(true); // domingo
    expect(isFechaBloqueada("2026-12-21", CUSTOM_HORARIOS)).toBe(false); // lunes
  });

  it("getFechaMinima salta días bloqueados y respeta hora de corte personalizada", () => {
    // Sábado 2026-12-19 a las 16:00 Lima (21:00 UTC) -> ya pasó el corte de 15:00
    // Mañana es domingo 2026-12-20 (bloqueado) -> debe saltar a lunes 2026-12-21
    const sabadoTarde = new Date("2026-12-19T21:00:00Z");
    expect(getFechaMinima(sabadoTarde, CUSTOM_HORARIOS)).toBe("2026-12-21");

    // Jueves 2026-12-24 a las 16:00 Lima -> viernes 25 bloqueado -> salta a sábado 26
    const juevesTarde = new Date("2026-12-24T21:00:00Z");
    expect(getFechaMinima(juevesTarde, CUSTOM_HORARIOS)).toBe("2026-12-26");
  });

  it("getHorariosDisponibles respeta franjas inactivas, hora de corte y fechas bloqueadas", () => {
    // Lunes 2026-12-21 a las 11:30 Lima (16:30 UTC): mañana cerró a las 11, noche inactiva -> solo tarde
    const lunesMediodia = new Date("2026-12-21T16:30:00Z");
    expect(getHorariosDisponibles("2026-12-21", lunesMediodia, CUSTOM_HORARIOS)).toEqual(["tarde"]);

    // Fecha bloqueada -> []
    expect(getHorariosDisponibles("2026-12-25", lunesMediodia, CUSTOM_HORARIOS)).toEqual([]);

    // Fecha futura hábil -> solo franjas activas (manana, tarde)
    expect(getHorariosDisponibles("2026-12-22", lunesMediodia, CUSTOM_HORARIOS)).toEqual([
      "manana",
      "tarde",
    ]);
  });

  it("getCountdownCorteLima retorna aplicaHoy=false en días bloqueados y usa horaCorteLabel", () => {
    const domingoManana = new Date("2026-12-20T15:00:00Z"); // 10:00 am Lima, domingo bloqueado
    const cd = getCountdownCorteLima(domingoManana, CUSTOM_HORARIOS);
    expect(cd.aplicaHoy).toBe(false);
    expect(cd.horaCorteLabel).toBe("3:00 p. m.");
  });

  it("createCheckoutSchema rechaza fechas bloqueadas y franjas desactivadas", () => {
    const schema = createCheckoutSchema(CUSTOM_HORARIOS);
    const res = schema.safeParse({
      nombre: "Carlos Pérez",
      telefono: "987654321",
      email: "carlos@ejemplo.com",
      nombre_destinatario: "Ana Torres",
      distrito_id: "dist-1",
      direccion: "Av. Larco 123",
      fecha_entrega: "2026-12-25",
      hora_entrega: "tarde",
      acepto_terminos: true,
    });
    expect(res.success).toBe(false);
  });

  it("resolveHorariosConfig hace fallback seguro cuando recibe null", () => {
    const def = resolveHorariosConfig(null);
    expect(def.corte_mismo_dia_hora).toBe(17);
    expect(def.franjas).toHaveLength(3);
  });
});
