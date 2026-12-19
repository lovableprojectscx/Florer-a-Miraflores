# Exportación CSV / Excel en el Panel Admin

Fecha: 19 de diciembre de 2026

## 1. Objetivo

Permitir que el equipo de Florería Miraflores exporte en formato **CSV compatible con Microsoft Excel en español** (UTF-8 con BOM `\uFEFF`, saltos CRLF y protección contra inyección de fórmulas Excel vía `sanitizeCsvCell`) **todas las bases de datos operativas** desde cada módulo y también en 1 clic desde el **Dashboard**.

## 2. Arquitectura centralizada

- **`src/lib/csv-export.ts`**:
  - `buildCsvContent(headers, rows)`: genera CSV RFC 4180 con BOM UTF-8 y sanitización de cada celda (`=`, `+`, `-`, `@`, `\t`, `\r` neutralizados incluso con espacios iniciales).
  - `downloadCsv(baseName, headers, rows)`: descarga `${baseName}_YYYY-MM-DD.csv` usando la fecha en zona horaria `America/Lima`.
  - Mappers tipados por módulo para garantizar columnas consistentes tanto en la vista individual como en el Dashboard.

## 3. Pantallas con botón `Exportar CSV`

| Módulo Admin                          | Archivo                              | Qué exporta                                                                                                                                                                                                    |
| :------------------------------------ | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard (Centro de Exportación)** | `src/routes/admin/dashboard.tsx`     | 8 botones de descarga directa (Pedidos, Productos, Cupones, Suscriptores, Reclamaciones, Distritos, Categorías y Testimonios).                                                                                 |
| **Pedidos**                           | `src/routes/admin/pedidos.tsx`       | Pedidos filtrados con número, fecha, estado, cliente, destinatario, envío anónimo, distrito resuelto por nombre, productos con `[SKU]`, subtotal, cupón, descuento, delivery (`0.00 (GRATIS)`), total y notas. |
| **Productos**                         | `src/routes/admin/productos.tsx`     | Catálogo completo con SKU, nombre, slug, categoría por nombre, precio regular, precio oferta, delivery gratis, resumen de variantes, tags, estado y orden.                                                     |
| **Cupones**                           | `src/routes/admin/cupones.tsx`       | Cupones filtrados con código, descripción, tipo, valor, compra mínima, tope, usos actuales/máximos/por cliente, vigencia Lima y estado.                                                                        |
| **Suscriptores**                      | `src/routes/admin/suscriptores.tsx`  | Suscriptores activos con nombre, teléfono, correo, origen, estado y fecha.                                                                                                                                     |
| **Reclamaciones**                     | `src/routes/admin/reclamaciones.tsx` | Hojas filtradas del Libro de Reclamaciones (número, fecha, motivo, tipo, consumidor, documento, contacto, domicilio, monto, detalle y pedido).                                                                 |
| **Distritos**                         | `src/routes/admin/distritos.tsx`     | Distritos con tarifa de delivery y estado activo.                                                                                                                                                              |
| **Categorías**                        | `src/routes/admin/categorias.tsx`    | Categorías con slug, categoría padre resuelta por nombre, visibilidad en menú, estado y orden.                                                                                                                 |
| **Testimonios**                       | `src/routes/admin/testimonios.tsx`   | Reseñas con nombre, fuente, estrellas, texto, destacado, activo y fecha.                                                                                                                                       |

## 4. Seguridad y pruebas

- **Sin cambios de RLS ni SQL:** las exportaciones se ejecutan exclusivamente bajo sesión autenticada de administrador en `/admin/*`.
- **Anti-CSV Injection:** todas las celdas pasan por `sanitizeCsvCell()`.
- **Pruebas unitarias:** `tests/unit/csv-export.test.ts` (BOM, CRLF, inyección de fórmulas, lista vacía, fecha Lima y los 8 mappers).
