import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { Route } from "@/routes/admin/cupones";

const CuponesAdminPage = Route.options.component!;

const mockCreateCupon = vi.fn();
const mockGetAdminCupones = vi.fn();

vi.mock("@/lib/queries", () => ({
  getAdminCupones: (...args: unknown[]) => mockGetAdminCupones(...args),
  createCupon: (...args: unknown[]) => mockCreateCupon(...args),
  updateCupon: vi.fn(),
  deleteCupon: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  },
}));

describe("Auditoría /admin/cupones — Creación de NAVIDAD10 sin bug de fechas en Safari", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminCupones.mockResolvedValue([]);
    mockCreateCupon.mockImplementation(async (payload) => ({
      id: "00000000-0000-0000-0000-000000000099",
      usos_actuales: 0,
      created_at: "2026-12-20T12:00:00Z",
      ...payload,
    }));
  });

  afterEach(() => {
    cleanup();
  });

  it("no usa <input type='date'> nativo (evita texto fantasma de Safari) y permite crear NAVIDAD10 con fechas elegidas en el calendario visual", async () => {
    render(<CuponesAdminPage />);

    // Abrir modal "Nuevo cupón"
    const btnNuevo = await screen.findByRole("button", { name: /Nuevo cupón/i });
    fireEvent.click(btnNuevo);

    // 1. Verificar que NO existen <input type="date"> nativos
    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0);

    // 2. Completar los datos exactos de Gerardo (NAVIDAD10, 10%, min S/ 99)
    fireEvent.change(screen.getByLabelText(/Código \*/i), {
      target: { value: "navidad10" },
    });
    fireEvent.change(screen.getByLabelText(/Descripción interna/i), {
      target: { value: "Primera compra" },
    });
    fireEvent.change(screen.getByLabelText(/Porcentaje \(%\) \*/i), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByLabelText(/Compra mínima \(S\/\)/i), {
      target: { value: "99" },
    });

    // 3. Seleccionar fecha de inicio (día 20) y fecha fin (día 24) en el calendario visual
    const btnDesde = screen.getByLabelText(/Válido desde \(Lima\)/i);
    expect(btnDesde).toHaveTextContent(/Sin fecha \(opcional\)/i);
    fireEvent.click(btnDesde);
    const dia20 = await screen.findByRole("button", { name: /\b20 de\b/i });
    fireEvent.click(dia20);
    expect(btnDesde.textContent).toMatch(/^20 \/ \d{2} \/ \d{4}$/);

    const btnHasta = screen.getByLabelText(/Válido hasta \(inclusive\)/i);
    fireEvent.click(btnHasta);
    const dia24 = await screen.findByRole("button", { name: /\b24 de\b/i });
    fireEvent.click(dia24);
    expect(btnHasta.textContent).toMatch(/^24 \/ \d{2} \/ \d{4}$/);

    // 4. Guardar cupón
    fireEvent.click(screen.getByRole("button", { name: /Guardar cupón/i }));

    await waitFor(() => {
      expect(mockCreateCupon).toHaveBeenCalledTimes(1);
    });

    const sentPayload = mockCreateCupon.mock.calls[0][0];
    expect(sentPayload).toMatchObject({
      codigo: "NAVIDAD10",
      descripcion: "Primera compra",
      tipo: "porcentaje",
      valor: 10,
      monto_minimo: 99,
      descuento_maximo: null,
      usos_maximos: null,
      usos_por_cliente: null,
      categoria_ids: null,
      producto_ids: null,
      activo: true,
    });
    expect(sentPayload.fecha_inicio).toMatch(/^\d{4}-\d{2}-20$/);
    expect(sentPayload.fecha_fin).toMatch(/^\d{4}-\d{2}-24$/);
  });

  it("muestra error controlado en español cuando el código es inválido y permite limpiar fechas", async () => {
    render(<CuponesAdminPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo cupón/i }));

    // Seleccionar fecha y limpiarla
    const btnDesde = screen.getByLabelText(/Válido desde \(Lima\)/i);
    fireEvent.click(btnDesde);
    fireEvent.click(await screen.findByRole("button", { name: /\b20 de\b/i }));
    expect(btnDesde.textContent).toMatch(/^20 \//);

    fireEvent.click(screen.getByRole("button", { name: /Limpiar/i }));
    expect(btnDesde).toHaveTextContent(/Sin fecha \(opcional\)/i);

    // Intentar guardar con código demasiado corto ("AB") -> error claro en el modal
    fireEvent.change(screen.getByLabelText(/Código \*/i), { target: { value: "AB" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cupón/i }));

    expect(
      await screen.findByText(/El código debe tener entre 3 y 32 caracteres/i),
    ).toBeInTheDocument();
    expect(mockCreateCupon).not.toHaveBeenCalled();
  });
});
