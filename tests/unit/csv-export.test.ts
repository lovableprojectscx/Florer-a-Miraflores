import { describe, it, expect } from "vitest";
import {
  buildCsvContent,
  CATEGORIAS_CSV_HEADERS,
  CUPONES_CSV_HEADERS,
  DISTRITOS_CSV_HEADERS,
  downloadCsv,
  getLimaDateStamp,
  mapCategoriasToCsvRows,
  mapCuponesToCsvRows,
  mapDistritosToCsvRows,
  mapPedidosToCsvRows,
  mapProductosToCsvRows,
  mapReclamacionesToCsvRows,
  mapSuscriptoresToCsvRows,
  mapTestimoniosToCsvRows,
  PEDIDOS_CSV_HEADERS,
  PRODUCTOS_CSV_HEADERS,
  RECLAMACIONES_CSV_HEADERS,
  SUSCRIPTORES_CSV_HEADERS,
  TESTIMONIOS_CSV_HEADERS,
} from "@/lib/csv-export";
import type {
  CategoriaRow,
  CuponRow,
  DistritoRow,
  PedidoRow,
  ProductoRow,
  SuscriptorRow,
  TestimonioRow,
} from "@/types/database";

describe("Exportación CSV segura del Panel Admin (src/lib/csv-export.ts)", () => {
  it("buildCsvContent antepone BOM UTF-8, usa CRLF y neutraliza inyección de fórmulas Excel", () => {
    const csv = buildCsvContent(
      ["Nombre", "Nota"],
      [
        ['=HYPERLINK("http://evil.com")', 'Hola, "mundo"'],
        ["  +123456789", "@cmd"],
        ["Normal", null],
      ],
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe('"Nombre","Nota"');
    expect(lines[1]).toContain("'=HYPERLINK");
    expect(lines[1]).toContain('"Hola, ""mundo"""');
    expect(lines[2]).toContain("'  +123456789");
    expect(lines[2]).toContain("'@cmd");
    expect(lines[3]).toBe('"Normal",""');
  });

  it("downloadCsv retorna false cuando no hay filas para exportar", () => {
    expect(downloadCsv("vacio", ["Col"], [])).toBe(false);
  });

  it("getLimaDateStamp devuelve formato YYYY-MM-DD válido", () => {
    expect(getLimaDateStamp(new Date("2026-12-19T12:00:00Z"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("mapPedidosToCsvRows incluye SKU, cupón, envío anónimo y delivery GRATIS", () => {
    const pedido: PedidoRow = {
      id: "p1",
      numero: "FM-123456",
      nombre_cliente: "María",
      nombre_destinatario: "Ana",
      es_anonimo: true,
      telefono: "987654321",
      email: "maria@test.com",
      distrito_id: "d1",
      direccion: "Av. Larco 123",
      referencia: "Piso 2",
      fecha_entrega: "2026-12-20",
      hora_entrega: "tarde",
      productos: [
        {
          id: "prod-1",
          nombre: "Ramo 24 Rosas",
          precio: 200,
          cantidad: 1,
          imagen: "",
          sku: "FM-ROSA-24",
        },
      ],
      subtotal: 200,
      cupon_codigo: "FLORES15",
      descuento: 30,
      delivery: 0,
      total: 170,
      estado: "pagado",
      izi_transaction_id: null,
      notas: "Feliz día",
      created_at: "2026-12-19T10:00:00Z",
    };

    const rows = mapPedidosToCsvRows([pedido], { d1: "Miraflores" });
    expect(rows[0]).toHaveLength(PEDIDOS_CSV_HEADERS.length);
    expect(rows[0][0]).toBe("FM-123456");
    expect(rows[0][7]).toBe("Sí");
    expect(rows[0][8]).toBe("Miraflores");
    expect(rows[0][13]).toContain("[FM-ROSA-24]");
    expect(rows[0][15]).toBe("FLORES15");
    expect(rows[0][17]).toBe("0.00 (GRATIS)");
    expect(rows[0][18]).toBe("170.00");
  });

  it("mapProductosToCsvRows incluye SKU, oferta, delivery gratis y variantes", () => {
    const prod: ProductoRow = {
      id: "pr1",
      slug: "ramo-deluxe",
      nombre: "Ramo Deluxe",
      precio: 220,
      precio_oferta: 180,
      sku: "FM-DLX-01",
      delivery_gratis: true,
      variantes: [{ id: "v1", nombre: "24 rosas", precio: 250, sku: "FM-DLX-24", activo: true }],
      descripcion: null,
      imagenes: [],
      tags: ["ofertas"],
      categoria_id: "c1",
      activo: true,
      orden: 1,
      created_at: "2026-12-19T00:00:00Z",
    };

    const rows = mapProductosToCsvRows([prod], { c1: "Ramos" });
    expect(rows[0]).toHaveLength(PRODUCTOS_CSV_HEADERS.length);
    expect(rows[0][0]).toBe("FM-DLX-01");
    expect(rows[0][3]).toBe("Ramos");
    expect(rows[0][5]).toBe("180.00");
    expect(rows[0][6]).toBe("Sí");
    expect(rows[0][7]).toBe("Ilimitado");
    expect(rows[0][8]).toContain("24 rosas: S/ 250.00 [FM-DLX-24]");
  });

  it("mapea correctamente cupones, suscriptores, reclamaciones, distritos, categorías y testimonios", () => {
    const cupon: CuponRow = {
      id: "cu1",
      codigo: "FLORES15",
      descripcion: "Promo",
      tipo: "porcentaje",
      valor: 15,
      monto_minimo: 100,
      descuento_maximo: 50,
      usos_maximos: 100,
      usos_por_cliente: 1,
      usos_actuales: 3,
      fecha_inicio: "2026-12-18",
      fecha_fin: "2026-12-31",
      categoria_ids: null,
      producto_ids: null,
      activo: true,
      created_at: "2026-12-18T00:00:00Z",
    };
    expect(mapCuponesToCsvRows([cupon])[0]).toHaveLength(CUPONES_CSV_HEADERS.length);

    const susc: SuscriptorRow = {
      id: "s1",
      nombre: "Ana",
      telefono: "999888777",
      email: "ana@test.com",
      consentimiento: true,
      consentimiento_texto: "ok",
      origen: "popup_home",
      activo: true,
      baja_at: null,
      created_at: "2026-12-18T00:00:00Z",
    };
    expect(mapSuscriptoresToCsvRows([susc])[0]).toHaveLength(SUSCRIPTORES_CSV_HEADERS.length);

    expect(
      mapReclamacionesToCsvRows([
        {
          numero: 7,
          fecha: "2026-12-18T00:00:00Z",
          nombre: "Luis",
          documento: "12345678",
          email: "luis@test.com",
          telefono: "999111222",
          tipo: "Producto",
          motivo: "Reclamo",
          detalle: "Detalle",
          pedido: "Reembolso",
        },
      ])[0],
    ).toHaveLength(RECLAMACIONES_CSV_HEADERS.length);

    const dist: DistritoRow = { id: "d1", nombre: "Miraflores", precio_delivery: 0, activo: true };
    expect(mapDistritosToCsvRows([dist])[0]).toHaveLength(DISTRITOS_CSV_HEADERS.length);

    const cats: CategoriaRow[] = [
      {
        id: "c1",
        nombre: "Ramos",
        slug: "ramos",
        imagen_url: null,
        parent_id: null,
        orden: 1,
        activo: true,
      },
      {
        id: "c2",
        nombre: "Rosas",
        slug: "rosas",
        imagen_url: null,
        parent_id: "c1",
        orden: 2,
        activo: true,
      },
    ];
    const catRows = mapCategoriasToCsvRows(cats);
    expect(catRows[1]).toHaveLength(CATEGORIAS_CSV_HEADERS.length);
    expect(catRows[1][2]).toBe("Ramos");

    const testRow: TestimonioRow = {
      id: "t1",
      nombre: "Sofía",
      texto: "Hermoso arreglo",
      estrellas: 5,
      fecha: "2026-12-18",
      fuente: "google",
      enlace_original: null,
      imagen_url: null,
      destacado: true,
      orden: 1,
      activo: true,
      created_at: "2026-12-18T00:00:00Z",
    };
    expect(mapTestimoniosToCsvRows([testRow])[0]).toHaveLength(TESTIMONIOS_CSV_HEADERS.length);
  });
});
