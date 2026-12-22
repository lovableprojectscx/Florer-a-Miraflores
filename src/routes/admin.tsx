import { useState, useEffect } from "react";
import { createFileRoute, Outlet, Link, redirect, useNavigate } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Package,
  FolderTree,
  Image,
  Megaphone,
  LayoutGrid,
  HelpCircle,
  Tag,
  MapPin,
  ShoppingBag,
  Settings,
  LogOut,
  ChevronRight,
  Menu,
  X,
  Star,
  Camera,
  BookOpen,
  Users,
  FileText,
  TicketPercent,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import logoImg from "@/assets/logo-miraflores.webp";

// Auth guard — corre ANTES que los loaders de rutas hijas (import dinámico para no arrastrar admin-auth al root bundle)
export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ location }) => {
    const { ensureAdminSession } = await import("@/lib/admin-auth");
    const status = await ensureAdminSession();
    if (!status.ok) {
      const target = `${location.pathname}${location.searchStr || ""}`;
      const isValidDeepLink = target.startsWith("/admin/") && target !== "/admin/dashboard";
      throw redirect({
        to: "/admin-login",
        search: isValidDeepLink ? { redirect: target } : {},
      });
    }
  },
  component: AdminLayout,
});

// Sidebar items

const NAV_ITEMS = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/productos", label: "Productos", icon: Package },
  { to: "/admin/categorias", label: "Categorias", icon: FolderTree },
  { to: "/admin/banners", label: "Banners", icon: Image },
  { to: "/admin/testimonios", label: "Testimonios", icon: Star },
  { to: "/admin/recuerdos", label: "Recuerdos", icon: Camera },
  { to: "/admin/popup", label: "Popup", icon: Megaphone },
  { to: "/admin/suscriptores", label: "Suscriptores", icon: Users },
  { to: "/admin/colecciones-home", label: "Colecciones Home", icon: LayoutGrid },
  { to: "/admin/distritos", label: "Distritos", icon: MapPin },
  { to: "/admin/tags", label: "Tags", icon: Tag },
  { to: "/admin/pedidos", label: "Pedidos", icon: ShoppingBag },
  { to: "/admin/cupones", label: "Cupones", icon: TicketPercent },
  { to: "/admin/reclamaciones", label: "Reclamaciones", icon: HelpCircle },
  { to: "/admin/legales", label: "Páginas Legales", icon: FileText },
  { to: "/admin/config", label: "Configuracion", icon: Settings },
] as const;

// Layout

function AdminLayout() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const redirectToLoginPreservingPath = () => {
      const target = `${window.location.pathname}${window.location.search}`;
      const isValidDeepLink = target.startsWith("/admin/") && target !== "/admin/dashboard";
      navigate({
        to: "/admin-login",
        search: isValidDeepLink ? { redirect: target } : {},
        replace: true,
      });
    };

    // 1. Obtener email inicial verificado
    import("@/lib/admin-auth").then(({ ensureAdminSession }) =>
      ensureAdminSession().then((status) => {
        if (status.ok && status.email) {
          setEmail(status.email);
        } else {
          redirectToLoginPreservingPath();
        }
      }),
    );

    // 2. Suscribirse a eventos de autenticación de Supabase
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event: string, session: { user?: { email?: string } } | null) => {
        if (event === "SIGNED_OUT" || !session) {
          setEmail("");
          redirectToLoginPreservingPath();
        } else if (session?.user?.email) {
          setEmail(session.user.email);
        }
      },
    );

    // 3. Auto-refresco al reactivar la pestaña o ventana (evita caída por laptop suspendida)
    const handleRevalidate = async () => {
      if (document.visibilityState === "visible") {
        const { ensureAdminSession } = await import("@/lib/admin-auth");
        const status = await ensureAdminSession();
        if (!status.ok) {
          redirectToLoginPreservingPath();
        } else if (status.email) {
          setEmail(status.email);
        }
      }
    };

    document.addEventListener("visibilitychange", handleRevalidate);
    window.addEventListener("focus", handleRevalidate);

    return () => {
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", handleRevalidate);
      window.removeEventListener("focus", handleRevalidate);
    };
  }, [navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/admin-login" });
  };

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden flex flex-col md:flex-row bg-[#FDFAF6]">
      {/* Mobile Header */}
      <header className="md:hidden h-16 bg-[#2C2420] text-white flex items-center justify-between px-4 border-b border-white/10 z-40 sticky top-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            aria-label="Abrir menú"
          >
            <Menu className="h-6 w-6" strokeWidth={1.5} />
          </button>
          <img
            src={logoImg}
            alt="Miraflores Admin"
            className="h-10 w-auto object-contain invert brightness-200"
          />
          <span className="text-[8px] tracking-widest uppercase font-body font-light text-white/50 bg-white/15 px-1.5 py-0.5 rounded ml-2">
            admin
          </span>
        </div>
      </header>

      {/* Mobile Menu Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 w-64 bg-[#2C2420] flex flex-col z-50 transform transition-transform duration-300 md:relative md:translate-x-0 md:z-auto ${
          isMobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } flex-shrink-0 h-screen md:h-full`}
      >
        {/* Logo */}
        <div className="px-6 py-7 border-b border-white/10 flex items-center justify-between">
          <div className="flex flex-col">
            <img
              src={logoImg}
              alt="Miraflores Admin"
              className="h-11 w-auto object-contain invert brightness-200 self-start"
            />
            <p className="mt-2 text-[9px] tracking-widest uppercase font-body font-light text-white/50">
              panel admin
            </p>
          </div>
          {/* Close button only on mobile */}
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Navegacion */}
        <nav className="flex-1 py-4 overflow-y-auto">
          <ul className="space-y-0.5 px-3">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  activeProps={{ className: "bg-white/15 text-white" }}
                  inactiveProps={{ className: "text-white/60 hover:bg-white/10 hover:text-white" }}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-body font-light transition-colors w-full"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="h-3 w-3 opacity-40" strokeWidth={1.5} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Footer sidebar */}
        <div className="px-3 py-4 border-t border-white/10">
          {email && (
            <div className="px-3 mb-3">
              <p className="text-[10px] tracking-widest uppercase font-body font-light text-white/40 mb-0.5">
                Sesion activa
              </p>
              <p className="font-body text-xs text-white/70 truncate">{email}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-white/60 hover:bg-white/10 hover:text-white text-sm font-body font-light transition-colors"
          >
            <LogOut className="h-4 w-4 flex-shrink-0" strokeWidth={1.5} />
            <span>Cerrar sesion</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
