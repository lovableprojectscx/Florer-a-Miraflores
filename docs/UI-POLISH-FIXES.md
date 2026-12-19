# Documentación de Pulido Visual — Selectores y Filtros de Cupones

Fecha: 19 de diciembre de 2026

## 1. Hallazgos detectados en capturas reales en vivo

Durante la revisión de capturas reales del panel `/admin/*` y `/checkout` se identificaron dos detalles visuales menores:

1. **Doble flecha en `<select>` con `<ChevronDown />`:**
   - Visible en `/admin/pedidos` (modal detalle, selector de estado) y reportado en `/checkout` dentro de WebViews/navegadores antiguos.
   - **Causa raíz:** Tailwind v4 compilaba `.appearance-none` únicamente como `appearance: none` sin los prefijos `-webkit-appearance: none`, `-moz-appearance: none`, `background-image: none` ni la regla `::-ms-expand { display: none; }` para navegadores basados en WebKit/Edge/WebView.
   - **Alcance:** afecta a todos los `<select className="... appearance-none">` (`checkout.tsx`, `admin/pedidos.tsx`, `admin/ocasiones.tsx` y `ProductFilters.tsx`).

2. **Chip `Agotados` huérfano en `/admin/cupones`:**
   - En pantallas de escritorio medianas (~960 px efectivos con la barra lateral abierta), el contenedor `md:flex-row` + `md:max-w-xs` forzaba a que el quinto chip de filtro (`Agotados`) saltara solo a una segunda fila.

## 2. Cambios aplicados

| Archivo                        | Cambio realizado                                                                                                                                                                                                                                      |
| :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles.css`               | Se añadió la regla cross-browser `select.appearance-none` (`-webkit-appearance: none`, `-moz-appearance: none`, `appearance: none`, `background-image: none`) y `select.appearance-none::-ms-expand { display: none; }`.                              |
| `src/routes/admin/pedidos.tsx` | Se amplió el padding derecho del selector de estado (`pr-8` → `pr-9`), se agregó `cursor-pointer` y se añadió `whitespace-nowrap` al botón `Guardar cambio`.                                                                                          |
| `src/routes/admin/cupones.tsx` | Se ajustó el layout de la barra de búsqueda y filtros a `lg:flex-row`, ancho máximo `lg:max-w-[260px]` para el buscador y `lg:flex-nowrap shrink-0` con `whitespace-nowrap` en los 5 chips (`Todos`, `Activos`, `Inactivos`, `Vencidos`, `Agotados`). |
| `tests/unit/fase1-config-popup-anonimo.test.tsx` | Se actualizó la aserción de codificación de Walink para usar `encodeWhatsappText(...)` (RFC 3986 `%21` introducido en `0305651`). |

## 3. Pruebas añadidas

- **Unitarias:** `tests/unit/ui-polish-select-cupones.test.ts` — valida el reset cross-browser en `src/styles.css`, el espaciado/clases del `<select>` en `/admin/pedidos` y las clases responsive de los 5 filtros en `/admin/cupones`.
- **E2E (Playwright mobile + desktop):** `tests/e2e/ui-polish-selects.spec.ts` — verifica en navegador real el estilo computado (`appearance: "none"`, `webkitAppearance: "none"`, `backgroundImage: "none"`) en `#distrito_id` y `#hora_entrega`, además de ausencia de scroll horizontal.

## 4. Cómo verificar

```bash
npm run verify
npx playwright test tests/e2e/ui-polish-selects.spec.ts
```

> Nota: al ser un cambio puramente visual/CSS, no requiere migraciones de base de datos ni cambios en políticas RLS.
