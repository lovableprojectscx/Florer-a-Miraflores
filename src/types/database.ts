/**
 * Tipos TypeScript para todas las tablas de Supabase.
 * Refleja exactamente el schema definido en CLAUDE.md sección 11.
 *
 * Convención de nombres:
 *   - Row   → fila que viene de la BD (SELECT)
 *   - Insert → payload para INSERT
 *   - Update → payload para UPDATE (todos los campos opcionales)
 */

// ─── config ───────────────────────────────────────────────────────────────────

export interface AnuncioBarraItem {
  texto: string;
  link?: string | null;
}

export interface HorariosFranjaConfig {
  value: "manana" | "tarde" | "noche";
  label: string;
  hora_corte: number;
  activo: boolean;
}

export interface HorariosConfig {
  corte_mismo_dia_hora: number;
  franjas: HorariosFranjaConfig[];
  fechas_bloqueadas: string[];
  dias_bloqueados: number[];
}

export interface ConfigRow {
  id: string;
  whatsapp: string | null;
  whatsapp_pedidos?: string | null;
  whatsapp_mensaje_contacto?: string | null;
  correo: string | null;
  horario: string | null;
  logo_url: string | null;
  anuncio_barra: string | null;
  anuncio_barra_activo?: boolean;
  anuncio_barra_mensajes?: AnuncioBarraItem[] | null;
  anuncio_barra_bg?: string | null;
  anuncio_barra_color?: string | null;
  horarios_config?: HorariosConfig | null;
  delivery_gratis_desde?: number | null;
  instagram_url: string | null;
  tiktok_url: string | null;
  facebook_url: string | null;
  libro_reclamaciones_activo: boolean;
  google_reviews_url?: string | null;
  google_rating?: number | null;
  google_reviews_count?: number | null;
  mostrar_resenas_home?: boolean;
}

export type ConfigInsert = Omit<ConfigRow, "id">;
export type ConfigUpdate = Partial<ConfigInsert>;

// ─── banners ──────────────────────────────────────────────────────────────────

export interface BannerRow {
  id: string;
  imagen_url: string;
  imagen_mobile_url?: string | null;
  titulo: string | null;
  subtexto: string | null;
  cta_texto: string | null;
  cta_link: string | null;
  orden: number;
  activo: boolean;
  created_at: string;
}

export type BannerInsert = Omit<BannerRow, "id" | "created_at">;
export type BannerUpdate = Partial<BannerInsert>;

// ─── popup ────────────────────────────────────────────────────────────────────

export interface PopupRow {
  id: string;
  imagen_url: string | null;
  texto: string | null;
  activo: boolean;
  fecha_expiracion: string | null; // date → string ISO
}

export type PopupInsert = Omit<PopupRow, "id">;
export type PopupUpdate = Partial<PopupInsert>;

// ─── categorias ───────────────────────────────────────────────────────────────

export interface CategoriaRow {
  id: string;
  nombre: string;
  slug: string;
  descripcion?: string | null;
  imagen_url: string | null;
  parent_id: string | null;
  orden: number;
  activo: boolean;
  mostrar_en_menu?: boolean;
}

export type CategoriaInsert = Omit<CategoriaRow, "id">;
export type CategoriaUpdate = Partial<CategoriaInsert>;

/** Categoría con sus hijas anidadas (resultado de join manual) */
export interface CategoriaConHijas extends CategoriaRow {
  hijas: CategoriaRow[];
}

// ─── productos ────────────────────────────────────────────────────────────────

export type ProductoTag = string;

export interface ProductoVariante {
  id: string;
  nombre: string;
  precio: number;
  sku?: string | null;
  activo: boolean;
}

export interface ProductoRow {
  id: string;
  slug?: string;
  sku?: string | null;
  nombre: string;
  precio: number;
  precio_oferta?: number | null;
  delivery_gratis?: boolean;
  /** NULL = stock ilimitado (bajo pedido); 0 = agotado; >= 1 = inventario limitado */
  stock?: number | null;
  variantes?: ProductoVariante[] | null;
  descripcion: string | null;
  imagenes: string[];
  categoria_id: string | null;
  tags: ProductoTag[];
  activo: boolean;
  orden: number;
  created_at: string;
}

export type ProductoInsert = Omit<ProductoRow, "id" | "created_at">;
export type ProductoUpdate = Partial<ProductoInsert>;

// ─── ocasiones_home ───────────────────────────────────────────────────────────

export interface OcasionHomeRow {
  id: string;
  nombre: string;
  icono: string | null;
  categoria_id: string | null;
  orden: number;
  activo: boolean;
}

export type OcasionHomeInsert = Omit<OcasionHomeRow, "id">;
export type OcasionHomeUpdate = Partial<OcasionHomeInsert>;

// ─── colecciones_home ─────────────────────────────────────────────────────────

export interface ColeccionHomeRow {
  id: string;
  categoria_id: string | null;
  imagen_custom_url: string | null;
  orden: number;
  activo: boolean;
}

export type ColeccionHomeInsert = Omit<ColeccionHomeRow, "id">;
export type ColeccionHomeUpdate = Partial<ColeccionHomeInsert>;

/** Colección con el nombre y slug de la categoría asociada (join) */
export interface ColeccionConCategoria extends ColeccionHomeRow {
  categoria:
    | (Pick<CategoriaRow, "id" | "nombre" | "slug" | "imagen_url" | "parent_id"> & {
        padre?: Pick<CategoriaRow, "slug"> | null;
      })
    | null;
}

// ─── tags ─────────────────────────────────────────────────────────────────────

export interface TagRow {
  id: string;
  clave: string; // 'novedad', 'mas_vendido', etc.
  nombre: string; // 'Lanzamientos especiales'
  descripcion: string | null;
  color_badge: string; // color HEX del badge en la card
  orden: number;
  activo: boolean;
  mostrar_en_home: boolean;
}

export type TagInsert = Omit<TagRow, "id">;
export type TagUpdate = Partial<TagInsert>;

// ─── faqs ─────────────────────────────────────────────────────────────────────

export interface FaqRow {
  id: string;
  pregunta: string;
  respuesta: string;
  orden: number;
  activo: boolean;
}

export type FaqInsert = Omit<FaqRow, "id">;
export type FaqUpdate = Partial<FaqInsert>;

// ─── distritos ────────────────────────────────────────────────────────────────

export interface DistritoRow {
  id: string;
  nombre: string;
  precio_delivery: number;
  activo: boolean;
}

export type DistritoInsert = Omit<DistritoRow, "id">;
export type DistritoUpdate = Partial<DistritoInsert>;

// ─── pedidos ──────────────────────────────────────────────────────────────────

/**
 * Flujo prometido en la cotizacion: Recibido -> En preparacion -> En camino -> Entregado.
 * "pendiente" es el valor en BD para "Recibido" (default de la tabla).
 * "pagado" y "cancelado" son estados auxiliares (IZIPay / gestion interna).
 */
export type EstadoPedido =
  "pendiente" | "pagado" | "en_preparacion" | "en_camino" | "entregado" | "cancelado";

export interface PedidoProducto {
  id: string;
  nombre: string;
  precio: number;
  cantidad: number;
  imagen: string;
  sku?: string | null;
  variante_id?: string | null;
  variante_nombre?: string | null;
}

export interface PedidoRow {
  id: string;
  numero: string | null;
  nombre_cliente: string | null;
  nombre_destinatario?: string | null;
  es_anonimo?: boolean;
  telefono: string | null;
  email: string | null;
  distrito_id: string | null;
  direccion: string | null;
  referencia: string | null;
  fecha_entrega: string | null; // date → string ISO
  hora_entrega: string | null;
  productos: PedidoProducto[]; // jsonb
  subtotal: number | null;
  cupon_codigo?: string | null;
  descuento?: number | null;
  delivery: number | null;
  total: number | null;
  estado: EstadoPedido;
  izi_transaction_id: string | null;
  pago_metodo?: string | null;
  pago_estado_detalle?: string | null;
  pago_autorizacion?: string | null;
  pago_autorizado_at?: string | null;
  canal_origen?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  notas: string | null;
  acepto_terminos?: boolean;
  acepto_terminos_at?: string | null;
  correo_enviado_at?: string | null;
  correo_pago_enviado_at?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  client_user_agent?: string | null;
  meta_capi_sent_at?: string | null;
  created_at: string;
}

export type PedidoInsert = Omit<PedidoRow, "id" | "izi_transaction_id" | "created_at"> & {
  estado?: EstadoPedido;
  acepto_terminos?: boolean;
  acepto_terminos_at?: string | null;
};
export type PedidoUpdate = Partial<Pick<PedidoRow, "estado" | "izi_transaction_id" | "notas">>;

// ─── testimonios ─────────────────────────────────────────────────────────────

export type TestimonioFuente = "google" | "whatsapp" | "facebook" | "directo";

export interface TestimonioRow {
  id: string;
  nombre: string;
  texto: string;
  estrellas: number;
  fecha: string | null; // date → YYYY-MM-DD
  fuente: TestimonioFuente;
  enlace_original: string | null;
  imagen_url: string | null;
  destacado: boolean;
  orden: number;
  activo: boolean;
  created_at: string;
}

export type TestimonioInsert = Omit<TestimonioRow, "id" | "created_at">;
export type TestimonioUpdate = Partial<TestimonioInsert>;

// ─── recuerdos ───────────────────────────────────────────────────────────────

export interface RecuerdoRow {
  id: string;
  titulo: string;
  slug: string;
  resumen: string | null;
  contenido: string;
  imagen_portada_url: string | null;
  autor: string | null;
  categoria_relacionada_id: string | null;
  distrito_id: string | null;
  producto_id: string | null;
  fotos_galeria: string[] | null;
  destacado: boolean;
  orden: number;
  publicado: boolean;
  fecha_publicacion: string | null; // timestamptz → ISO string
  meta_title: string | null;
  meta_description: string | null;
  created_at: string;
  updated_at: string;
}

export type RecuerdoInsert = Omit<RecuerdoRow, "id" | "created_at" | "updated_at">;
export type RecuerdoUpdate = Partial<RecuerdoInsert>;

// Retrocompatibilidad con BlogPost
export type BlogPostRow = RecuerdoRow;
export type BlogPostInsert = RecuerdoInsert;
export type BlogPostUpdate = RecuerdoUpdate;

// ─── suscriptores ─────────────────────────────────────────────────────────────

export interface SuscriptorRow {
  id: string;
  nombre: string;
  telefono: string;
  email?: string | null;
  consentimiento: boolean;
  consentimiento_texto: string;
  origen: string;
  activo: boolean;
  baja_at: string | null;
  created_at: string;
}

export type SuscriptorInsert = Omit<SuscriptorRow, "id" | "created_at" | "baja_at"> & {
  baja_at?: string | null;
  activo?: boolean;
};
export type SuscriptorUpdate = Partial<SuscriptorInsert>;

// ─── paginas_legales ──────────────────────────────────────────────────────────

export type PaginaLegalSlug = "terminos" | "privacidad" | "cambios-y-devoluciones";

export interface PaginaLegalRow {
  slug: PaginaLegalSlug;
  titulo: string;
  contenido_markdown: string;
  ultima_actualizacion: string;
  updated_at: string;
}

export type PaginaLegalInsert = Omit<PaginaLegalRow, "updated_at">;
export type PaginaLegalUpdate = Partial<Omit<PaginaLegalRow, "slug">>;

// ─── cupones ──────────────────────────────────────────────────────────────────

export type CuponTipo = "porcentaje" | "monto_fijo" | "delivery_gratis";

export interface CuponRow {
  id: string;
  codigo: string;
  descripcion: string | null;
  tipo: CuponTipo;
  valor: number;
  monto_minimo: number;
  descuento_maximo: number | null;
  usos_maximos: number | null;
  usos_por_cliente: number | null;
  usos_actuales: number;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  categoria_ids: string[] | null;
  producto_ids: string[] | null;
  activo: boolean;
  created_at: string;
}

export type CuponInsert = Omit<CuponRow, "id" | "usos_actuales" | "created_at">;
export type CuponUpdate = Partial<CuponInsert>;

export interface ValidarCuponResult {
  valido: boolean;
  mensaje: string;
  codigo?: string;
  tipo?: CuponTipo;
  valor?: number;
  descuento?: number;
  delivery_gratis?: boolean;
}

// --- Database (interfaz para el cliente tipado de Supabase) ---

export interface Database {
  public: {
    Tables: {
      config: {
        Row: ConfigRow;
        Insert: ConfigInsert;
        Update: ConfigUpdate;
        Relationships: [];
      };
      banners: {
        Row: BannerRow;
        Insert: BannerInsert;
        Update: BannerUpdate;
        Relationships: [];
      };
      popup: {
        Row: PopupRow;
        Insert: PopupInsert;
        Update: PopupUpdate;
        Relationships: [];
      };
      categorias: {
        Row: CategoriaRow;
        Insert: CategoriaInsert;
        Update: CategoriaUpdate;
        Relationships: [];
      };
      productos: {
        Row: ProductoRow;
        Insert: ProductoInsert;
        Update: ProductoUpdate;
        Relationships: [];
      };
      ocasiones_home: {
        Row: OcasionHomeRow;
        Insert: OcasionHomeInsert;
        Update: OcasionHomeUpdate;
        Relationships: [];
      };
      colecciones_home: {
        Row: ColeccionHomeRow;
        Insert: ColeccionHomeInsert;
        Update: ColeccionHomeUpdate;
        Relationships: [];
      };
      tags: {
        Row: TagRow;
        Insert: TagInsert;
        Update: TagUpdate;
        Relationships: [];
      };
      faqs: {
        Row: FaqRow;
        Insert: FaqInsert;
        Update: FaqUpdate;
        Relationships: [];
      };
      distritos: {
        Row: DistritoRow;
        Insert: DistritoInsert;
        Update: DistritoUpdate;
        Relationships: [];
      };
      pedidos: {
        Row: PedidoRow;
        Insert: PedidoInsert;
        Update: PedidoUpdate;
        Relationships: [];
      };
      testimonios: {
        Row: TestimonioRow;
        Insert: TestimonioInsert;
        Update: TestimonioUpdate;
        Relationships: [];
      };
      recuerdos: {
        Row: RecuerdoRow;
        Insert: RecuerdoInsert;
        Update: RecuerdoUpdate;
        Relationships: [];
      };
      blog_posts: {
        Row: BlogPostRow;
        Insert: BlogPostInsert;
        Update: BlogPostUpdate;
        Relationships: [];
      };
      suscriptores: {
        Row: SuscriptorRow;
        Insert: SuscriptorInsert;
        Update: SuscriptorUpdate;
        Relationships: [];
      };
      paginas_legales: {
        Row: PaginaLegalRow;
        Insert: PaginaLegalInsert;
        Update: PaginaLegalUpdate;
        Relationships: [];
      };
      cupones: {
        Row: CuponRow;
        Insert: CuponInsert;
        Update: CuponUpdate;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}
