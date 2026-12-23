# Informe de Entrega Final y Arquitectura Web — Florería Miraflores

**Cliente:** Sofía / Florería Miraflores  
**Sitio web en producción:** `https://floreriamiraflores.com`  
**Fecha de entrega:** 23 de diciembre de 2026  
**Responsable técnico:** Idenza (Jack Franklin)

---

## 1. Resumen Ejecutivo

Se entrega la plataforma e-commerce completa de **Florería Miraflores** en producción, incluyendo tienda pública optimizada para móvil y escritorio, pasarela de pagos en línea (**Izipay**), panel de administración autogestionable, control de inventario/stock, sistema de cupones de descuento, analítica avanzada (**Google Analytics 4 + Meta Pixel + Meta Conversions API**) y blindaje de seguridad de grado producción.

---

## 2. Arquitectura Web e Infraestructura

```mermaid
flowchart LR
    U["Cliente (Móvil / Escritorio)"] --> CF["Cloudflare DNS + SSL + Edge Cache"]
    CF --> WK["Cloudflare Workers (TanStack Start SSR)"]
    WK --> SB["Supabase PostgreSQL + Auth + RLS"]
    WK --> EF["Supabase Edge Functions (Deno)"]
    U --> BN["Bunny CDN (Imágenes WebP)"]
    EF --> IZ["Izipay Krypton V4 + Webhook IPN"]
    EF --> MC["Meta Conversions API (CAPI)"]
    EF --> EM["Correo SMTP (pedidos@floreriamiraflores.com)"]
    U --> PX["Meta Pixel + Google Analytics 4"]
```

### 2.1 Dominio, DNS y Correo

| Componente | Proveedor / Valor actual | Detalle técnico |
|---|---|---|
| **Dominio principal** | `floreriamiraflores.com` | Redirección canónica 301 automática desde `www.floreriamiraflores.com` |
| **Registrador del dominio** | **Name.com** *(cuenta de Sofía)* | Renovación anual del dominio administrada en Name.com |
| **Gestión DNS y SSL** | **Cloudflare** | Nameservers activos: `justin.ns.cloudflare.com` y `paige.ns.cloudflare.com` |
| **Registro MX (Correo)** | `mail.floreriamiraflores.com` (Prioridad `0`) | Correo corporativo operativo (`pedidos@floreriamiraflores.com`) |
| **Registros TXT activos** | SPF de correo + Verificación Meta | `facebook-domain-verification=7s5sv7n0t410qzvzvd1dwulzez0s5s` (verificado) |
| **Seguridad HTTP** | Cloudflare Workers (`src/server.ts`) | HSTS (2 años + preload), CSP estricta, `X-Frame-Options: DENY`, `nosniff` |

### 2.2 Hosting, Caché y Rendimiento

| Capa | Tecnología | Configuración en producción |
|---|---|---|
| **Frontend & SSR** | **TanStack Start + React 19 + Vite 7 + Tailwind CSS v4** | Desplegado en **Cloudflare Workers** (baja latencia global) |
| **Estrategia de Caché** | Edge Cache + revalidación inmediata | Páginas HTML públicas con `Cache-Control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400` (`s-maxage=180` en `/catalogo`) |
| **Purga instantánea** | `POST /api/admin/purge-cache` | Al guardar cambios en `/admin/*`, el servidor limpia automáticamente la caché SSR y Edge para reflejar precios/anuncios al instante |
| **CDN de Imágenes** | **Bunny CDN** (`floreriamiraflores.b-cdn.net`) | Compresión WebP, variantes responsive (`480px`, `960px`, `1920px`) y carga diferida (`loading="lazy"`) |

### 2.3 Base de Datos, Backend y Seguridad

| Capa | Tecnología / Detalle |
|---|---|
| **Base de Datos** | **Supabase (PostgreSQL)** — Proyecto `sdrkiomeesoctsxeidmu` (`https://sdrkiomeesoctsxeidmu.supabase.co`) |
| **Migraciones SQL** | 28 migraciones versionadas en `docs/sql/` (`001` a `028`) |
| **Tablas principales** | `productos`, `categorias`, `pedidos`, `cupones`, `distritos`, `banners`, `colecciones_home`, `ocasiones_home`, `tags`, `testimonios`, `recuerdos`, `popup`, `suscriptores`, `reclamaciones`, `paginas_legales`, `config`, `admins` |
| **Seguridad RLS** | **Row Level Security (RLS)** activa en el 100% de tablas. Usuarios anónimos solo leen catálogo público y crean pedidos/reclamaciones; solo cuentas registradas en `public.admins` pueden administrar |
| **Blindaje Anti-Tampering** | Trigger PostgreSQL `pedidos_integridad_y_precios()` (`SECURITY DEFINER`): recalcula precios reales desde BD (ofertas, variantes, cupones y delivery), valida stock disponible y fuerza estado inicial `pendiente` |
| **Descuento atómico de stock** | Función SQL idempotente `descontar_stock_pedido(uuid)` (`SECURITY DEFINER`) con marca `stock_descontado_at` |

### 2.4 Supabase Edge Functions en Producción (5 funciones activas)

| Edge Function | Propósito |
|---|---|
| `create-izipay-token` | Genera `formToken` oficial de Izipay leyendo el monto real del pedido en BD |
| `verify-izipay-payment` | Valida firma **HMAC-SHA256**, confirma pago, descuenta stock atómicamente y dispara Meta CAPI |
| `izipay-webhook` | Recibe notificaciones **IPN** server-to-server de Izipay (respaldo si el cliente cierra la ventana tras pagar) |
| `send-order-email` | Envía correo transaccional de confirmación con detalle del pedido y datos del destinatario |
| `meta-capi` | Envía evento `Purchase` server-side a **Meta Conversions API** con hash SHA-256 de datos del cliente y deduplicación por `event_id = FM-XXXXXX` |

---

## 3. Alcance Completo de Funcionalidades Entregadas

### 3.1 Tienda Pública (`https://floreriamiraflores.com`)
- **Catálogo y navegación:** Home editable (banners desktop/móvil 4K, ocasiones, colecciones, novedades, recuerdos, reseñas verificadas), buscador, filtros por categoría/subcategoría, paginación incremental (*Ver más*) y URLs amigables (`/producto/<slug>`, `/categoria/<slug>`).
- **Ficha de producto:** Galería cuadrada 1:1, soporte para **precio regular + precio oferta (% OFF)**, **variantes editables** (ej. Estándar / Deluxe / Premium con precio y SKU propios), **delivery gratis por producto o monto mínimo**, cuenta regresiva de corte para entrega el mismo día (hora Lima), **estado Agotado** automático y barra fija inferior sincronizada en móvil y tablet.
- **Checkout y Pagos:** Carrito persistente, campo obligatorio **"Nombre y apellido de quien recibe"**, opción de **envío anónimo**, motor configurable de horarios/días bloqueados, aplicación de **cupones de descuento**, pasarela **Izipay SmartForm (tarjetas de crédito y débito)** con confirmación verificada y respaldo directo por WhatsApp.
- **Páginas legales y cumplimiento:** Libro de Reclamaciones digital con correlativo automático, Términos y Condiciones, Política de Privacidad y Cambios y Devoluciones (editables desde el panel) + aviso de consentimiento de cookies.

### 3.2 Panel Administrador (`https://floreriamiraflores.com/admin-login`)
- **Productos (`/admin/productos`):** CRUD completo, buscador ancho completo por nombre/SKU/slug, columna independiente **SKU**, botón **Generar SKUs** masivo (solo para productos sin código, sin alterar los existentes), **control de stock** (*Stock ilimitado bajo pedido* para flores o *cantidad numérica* con descuento automático para peluches/chocolates/regalos), carga masiva de imágenes y **Exportar CSV** (*Sin imágenes* o *Con URLs de imágenes*).
- **Pedidos (`/admin/pedidos`):** Flujo completo (`Recibido → Pagado → En preparación → En camino → Entregado / Cancelado`), detalle de cliente, destinatario, envío anónimo, cupón aplicado, contacto directo por WhatsApp y exportación CSV.
- **Cupones (`/admin/cupones`):** Porcentaje, monto fijo o delivery gratis, compra mínima, tope máximo, límites de uso globales y por cliente, vigencia en hora Lima con calendario visual cross-browser (compatible con Safari Mac, iOS y Chrome) y restricción por categorías.
- **Gestión total de contenido:** Categorías y subcategorías, Banners desktop/móvil, Colecciones y Ocasiones del Home, Tags/Etiquetas, Testimonios/Reseñas, Recuerdos, Popup promocional con captura de WhatsApp y correo, Suscriptores, Distritos y tarifas de delivery, Reclamaciones, Páginas Legales y Configuración general (barra de anuncios, enlaces WhatsApp, horarios y feriados bloqueados).

### 3.3 Analítica, Publicidad y SEO
- **Meta Pixel (`1571387174798452`) + Meta Conversions API (CAPI):** 100% en producción (código de prueba retirado el 23/12/2026). Mide el embudo completo en `PEN` (`PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Contact`, `Purchase` deduplicado navegador + servidor), con dominio verificado en Meta y persistencia `_fbc` de 90 días para iOS/Safari.
- **Google Analytics 4 (GA4):** Seguimiento de navegación y embudo e-commerce respetando el banner de cookies.
- **SEO Técnico y GEO Lima:** Metadatos dinámicos, Open Graph para WhatsApp/redes, `sitemap.xml` dinámico y datos estructurados **Schema.org** (`Florist`, `Product`, `Offer`, `BreadcrumbList`).

---

## 4. Cuadro de Cuentas y Accesos

> [!IMPORTANT]
> Por seguridad, las contraseñas **no se almacenan** en este documento técnico dentro del repositorio. Completar y compartir las credenciales únicamente por canal privado al momento de la entrega.

### 4.1 Cuentas propias de Sofía (integradas y operativas)

| Plataforma | Enlace de acceso | Usuario / Referencia | Estado |
|---|---|---|---|
| **Name.com** (Dominio) | `https://www.name.com/` | Cuenta titular de Sofía (`floreriamiraflores.com`) | ✅ DNS apuntando a Cloudflare |
| **Izipay — Back Office Vendedor** | `https://secure.micuentaweb.pe/vads-merchant/` | Comercio `500054849` *(solo tarjetas crédito/débito)* | ✅ Conectado en producción |
| **Meta Business / Pixel + CAPI** | `https://business.facebook.com/` | Pixel `1571387174798452` *(junto con Gerardo)* | ✅ Dominio verificado y CAPI en vivo |
| **Correo corporativo (Webmail)** | `https://mail.floreriamiraflores.com` *(Roundcube)* | `pedidos@floreriamiraflores.com` | ✅ Alertas activas |

### 4.2 Accesos nuevos entregados a Sofía

| Plataforma | Enlace de acceso | Usuario | Contraseña |
|---|---|---|---|
| **Panel Administrador Web** | `https://floreriamiraflores.com/admin-login` | `[Completar por privado]` | `[Completar por privado]` |
| **Google Analytics 4 (GA4)** | `https://analytics.google.com/` | `[Correo Google de Sofía]` | Acceso con su cuenta Google |

### 4.3 Infraestructura técnica administrada por Idenza

| Servicio | Función | Enlace / Referencia |
|---|---|---|
| **Cloudflare** | DNS, SSL, Cloudflare Workers y Edge Cache | `https://dash.cloudflare.com/` (`justin` / `paige.ns.cloudflare.com`) |
| **Supabase** | Base de datos PostgreSQL, Auth, Storage y 5 Edge Functions | Proyecto `sdrkiomeesoctsxeidmu` |
| **Bunny CDN** | Optimización y distribución de imágenes WebP | `floreriamiraflores.b-cdn.net` |
| **GitHub** | Repositorio privado de código fuente y control de versiones | `lovableprojectscx/Florer-a-Miraflores` (`master`) |

---

## 5. Guía Rápida de Operación Diaria

1. **Ver y gestionar pedidos:** Entrar a `/admin/pedidos`, abrir el pedido (`FM-XXXXXX`) para ver el detalle de entrega, nombre de quien recibe, dedicatoria y si es **envío anónimo**. Actualizar el estado conforme avanza la preparación y entrega.
2. **Editar precios, ofertas y stock:** Entrar a `/admin/productos`, buscar por nombre o SKU, editar el producto y guardar. Los cambios se reflejan en la tienda pública de inmediato gracias a la purga automática de caché.
   - Para **arreglos florales**: dejar activado **Stock ilimitado (bajo pedido)**.
   - Para **peluches, chocolates o regalos**: desactivar *Stock ilimitado* y escribir la cantidad disponible (se descontará sola al venderse y pasará a **Agotado** al llegar a `0`).
3. **Generar códigos SKU masivos:** En `/admin/productos`, pulsar **Generar SKUs** para asignar códigos únicos a los productos nuevos que aún no tengan código (no modifica los existentes).
4. **Crear cupones de campaña:** En `/admin/cupones` → **Nuevo cupón**, definir código (ej. `NAVIDAD10`), descuento, compra mínima y elegir las fechas directamente en el calendario visual.
5. **Bloquear feriados o cambiar anuncios:** En `/admin/config` puedes actualizar la barra superior de anuncios, el corte horario de entrega el mismo día y bloquear fechas sin reparto.

---

## 6. Garantía de Calidad y Pruebas Verificadas

Todo el sistema fue entregado tras superar pruebas automatizadas y verificación en producción:

- **Pruebas unitarias e integración (Vitest):** 46 archivos · **326 / 326 tests aprobados** (cálculos de precios, ofertas, variantes, cupones, stock, CSV, Meta Pixel, CAPI, caché Edge y calendario cross-browser).
- **Pruebas de seguridad en vivo (RLS):** **19 / 19 tests aprobados** directamente contra Supabase producción (anti-tampering de precios, bloqueo de escritura anónima, protección de `admins`, `cupones` y `pedidos`).
- **Pruebas End-to-End (Playwright):** Verificación automatizada en móvil, tablet (`768×1024`), laptop (`900×768`) y escritorio (`1440px`) sobre catálogo, carrito, checkout, cupones, Meta Pixel y rutas protegidas de `/admin`.
- **Verificación en vivo:** Confirmación real de cabeceras `Cache-Control: public, max-age=0, must-revalidate`, compra real deduplicada en Meta CAPI (`Navegador + Servidor`) y verificación visual en producción.

---

## 7. Recomendaciones Operativas para Campañas Fuertes

- **Cuota de Supabase:** Antes de picos altos de tráfico (Navidad, San Valentín, Día de la Madre), revisar la sección **Billing / Usage** en Supabase (`sdrkiomeesoctsxeidmu`) para evaluar el plan Pro si el tráfico supera la cuota gratuita.
- **Limpieza de pedidos de prueba:** Si desean iniciar el historial de pedidos en limpio, se pueden eliminar los pedidos de prueba realizados durante la puesta en marcha desde Supabase SQL Editor.
- **Renovación anual:** Mantener activa la renovación del dominio `floreriamiraflores.com` en **Name.com** y del servicio de correo corporativo.
