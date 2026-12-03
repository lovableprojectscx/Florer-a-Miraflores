---
name: qa-pagespeed-vitals
description: Auditoría y optimización de rendimiento móvil y Core Web Vitals (LCP < 2.5s, CLS < 0.05, INP < 200ms, compresión WebP, headers Edge cache) para Florería Miraflores.
---

# Skill: Optimización de Rendimiento y Core Web Vitals

## Propósito
Asegurar que la tienda cargue ultra rápido en dispositivos móviles 4G (donde se realiza el 85%+ de las compras de flores vía WhatsApp/Instagram).

## Metas Core Web Vitals Móvil
- **LCP (Largest Contentful Paint):** < 2.5 segundos (precarga con `fetchpriority="high"` en la imagen principal).
- **CLS (Cumulative Layout Shift):** < 0.05 (ratios reservados en todos los contenedores de fotos).
- **INP (Interaction to Next Paint):** < 200 milisegundos (drawers y filtros inmediatos).
- **Peso Total de Página Móvil:** < 1.5 MB total (miniaturas WebP optimizadas).

## Protocolo de Auditoría
1. **Auditoría Lighthouse CLI**:
   ```bash
   npx lighthouse https://florer-a-miraflores.vercel.app/ --preset=mobile --output=json,html
   ```
2. **Inspección de Assets Críticos, Nitidez 4K WebP y Storage (`RNF-15`)**:
   - Mantener paridad estricta entre original WebP de alta nitidez (`2048–4096 px` q90 en productos/colecciones y **`3840 px`** q90 en banners desktop 4K, sin downgrades destructivos), `thumbs/960` (q86) y `thumbs/480` (q84) en los buckets `productos`, `categorias`, `banners`, `testimonios` y `popup`. Para banners móvil dedicados (`imagen_mobile_url`), usar **`1080 px`** WebP q88–q90.
   - Asegurar prioridad crítica de LCP único en el Hero (`fetchpriority="high"` solo en slide 0, cero precargas eager debajo del fold como `CategoryShowcase`), carga de fuentes locales `DM Sans` sin bloqueo de renderizado externo y hook opcional `VITE_CDN_IMAGE_BASE_URL` listo para Bunny CDN.
   - Verificar cabeceras reales de S3 (`Cache-Control: public, max-age=31536000`) mediante `GET` y Playwright (`tests/e2e/qa-storage-egress-seo.spec.ts`), asegurando `0` errores HTTP `4xx` en `/thumbs/`, `0` archivos huérfanos y transferencia de catálogo `< 1.2 MB` por lote de 24 tarjetas.
   - Code-splitting verificado: módulos de `/admin` no deben descargarse en el storefront público.
