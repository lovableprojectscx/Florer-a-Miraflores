# Informe Técnico de Auditoría y Mejoras — 22 de Diciembre de 2026

**Proyecto:** Florería Miraflores (`https://floreriamiraflores.com`)  
**Commits desplegados en `master`:** `adeb231` y `f6f8c3b`  
**Alcance:** Resolución de 5 hallazgos funcionales/UX reportados en revisión de producción + auditoría profunda de código y seguridad + verificación automatizada y en vivo.

---

## 1. Resumen de los 5 hallazgos resueltos

### 1.1 Precio real en la barra fija inferior de compra (`ProductDetailView`)
- **Problema:** La barra sticky inferior (`< 1024px`) mostraba `product.precio * cantidad` incluso cuando el producto tenía `precio_oferta` vigente o una variante más cara seleccionada.
- **Solución:** ([ProductDetailView.tsx](../src/components/ProductDetailView.tsx))
  - Usa `pricing.precioFinal * cantidad` (oferta vigente o precio de variante seleccionada).
  - Muestra el precio regular tachado (`pricing.precioOriginal * cantidad`) cuando aplica oferta.
  - Muestra `nombreConVariante` y deshabilita el botón como **`Agotado`** cuando `stock === 0`.
  - Agrega `pb-20 lg:pb-0` en el contenedor raíz para que la barra fija nunca tape la parte inferior del footer.

### 1.2 Botones flotantes WhatsApp y Teléfono sin solapar «Comprar ahora» en tablet y laptop chica
- **Problema:** En viewports de `640px` a `1023px`, la clase `sm:bottom-6` de `WhatsappFab` sobrescribía `bottom-20` por especificidad CSS, haciendo que los botones flotantes taparan el botón «Comprar ahora» de la barra fija (`lg:hidden`).
- **Solución:** ([WhatsappFab.tsx](../src/components/WhatsappFab.tsx), [ProductDetailView.tsx](../src/components/ProductDetailView.tsx))
  - Se integró `cn()` (`tailwind-merge`) en `WhatsappFab` y se aplicó `bottom-24 sm:bottom-24 lg:bottom-6`.
  - Verificado en producción real: **~28 px de separación libre** en tablet (`768×1024`) y laptop chica (`900×768`).

### 1.3 Generación masiva de códigos SKU únicos en `/admin/productos`
- **Problema:** Los códigos SKU solo se podían generar uno por uno editando cada producto.
- **Solución:** ([producto-pricing.ts](../src/lib/producto-pricing.ts), [productos.tsx](../src/routes/admin/productos.tsx))
  - Helper puro `generarSkusFaltantes()` que recolecta todos los SKUs existentes (productos y variantes) y genera códigos únicos `FM-XXXX-NNN` únicamente para productos sin SKU.
  - Botón **Generar SKUs (N)** en `/admin/productos` con modal de confirmación y barra de progreso en lotes de 20.
  - Filtro SQL `.or("sku.is.null,sku.eq.").select("id")` que garantiza a nivel de base de datos que jamás se sobrescriba un SKU ya asignado y contabiliza solo filas realmente actualizadas.

### 1.4 Corrección de caché de 4 horas (`max-age=14400`) y purga automática al guardar en Admin
- **Problema:** Las respuestas HTML públicas no declaraban `max-age=0, must-revalidate`, por lo que Cloudflare aplicaba su *Browser Cache TTL* por defecto de 4 horas (`max-age=14400`), mostrando precios o anuncios desactualizados a clientes.
- **Solución:** ([server.ts](../src/server.ts), [queries.ts](../src/lib/queries.ts), [popup.tsx](../src/routes/admin/popup.tsx), [legales.tsx](../src/routes/admin/legales.tsx))
  - `resolveEdgeCacheControl` ahora responde `public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400` (`s-maxage=180` en `/catalogo`, `s-maxage=3600` en `/sitemap.xml`).
  - Nuevo endpoint autenticado `POST /api/admin/purge-cache` en Cloudflare Worker: valida `Authorization: Bearer <jwt>` contra `/auth/v1/user` + `public.admins(user_id)`, limpia `clearQueryCache()` en memoria SSR y borra `caches.default` para las rutas públicas principales + slug canónico del recurso editado.
  - Invocación automática y no bloqueante (`purgeEdgeCache`) desde `clearQueryCache`, `invalidateProductCache(id, slug)` e `invalidateCategoryCache`.

### 1.5 Acceso directo a rutas internas del Panel Admin (ej. `/admin/config`)
- **Problema:** Al abrir directamente `/admin/config`, el guard SSR redirigía a `/admin-login` descartando la ruta original y luego enviaba al usuario a `/admin/dashboard`.
- **Solución:** ([admin.tsx](../src/routes/admin.tsx), [admin-login.tsx](../src/routes/admin-login.tsx))
  - El guard `beforeLoad` y la expiración de sesión en `AdminLayout` preservan `?redirect=/admin/...`.
  - `/admin-login` valida el parámetro con `resolveSafeAdminRedirect()` (regex estricto `^\/admin\/...`, bloqueando `..`, `//`, dominios externos y open-redirects) y navega con `navigate({ href: targetAfterLogin, replace: true })` (soporta query strings y evita bucle con el botón Atrás).

---

## 2. Hallazgos adicionales corregidos por la Auditoría de Seguridad y Código (`f6f8c3b`)

1. **Crítico — Autenticación de `POST /api/admin/purge-cache`:** Se corrigió la consulta contra `public.admins` para usar `select=user_id&user_id=eq.<user.id>` en lugar de `id`/`email` (en cumplimiento con la migración `016`, que solo otorga `SELECT (user_id)`).
2. **Seguridad Same-Origin en `purge-cache`:** Se rechazan rutas con `//` o `\` y se valida `target.origin === url.origin` dentro de `try/catch`.
3. **Purga por slug canónico:** `invalidateProductCache(id, slug)` purga `/producto/<slug>` (la ruta realmente cacheada en Edge) además del UUID.
4. **Concurrencia en SKUs masivos:** `.or("sku.is.null,sku.eq.").select("id")` + sincronización garantizada en `finally` si hubo actualizaciones parciales.

---

## 3. Evidencia de verificación y pruebas

| Capa de verificación | Alcance | Resultado |
|---|---|---|
| **ESLint + Prettier** | Todos los archivos modificados | ✅ 0 errores · 0 warnings |
| **Vitest (suite completa)** | 46 archivos (incl. `gerardo-fixes.test.tsx` y `cloudflare-server-headers.test.ts`) | ✅ **326 / 326 passed** |
| **RLS en vivo (Supabase)** | `npm run test:rls` contra producción | ✅ **19 / 19 passed** |
| **Playwright E2E (fixes)** | `gerardo-auditoria.spec.ts` (tablet `768×1024`, laptop `900×768`, `/admin/config`) + `fase3` | ✅ **10 / 10 passed** |
| **Playwright E2E (suite total)** | 210 tests (`mobile` + `desktop`) | ✅ **188 passed** · 13 skipped · 9 legacy preexistentes |
| **Build de producción** | `npm run build` (Vite + Cloudflare Worker) | ✅ OK |
| **Verificación en vivo** | `curl -sI https://floreriamiraflores.com/` + Agente QA en navegador | ✅ `Cache-Control: public, max-age=0, must-revalidate, s-maxage=300...`, 0 solapamiento en tablet/laptop, `?redirect=%2Fadmin%2Fconfig` preservado |
