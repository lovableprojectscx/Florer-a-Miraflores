import { useState, useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";
import { ensureAdminSession } from "@/lib/admin-auth";
import logoImg from "@/assets/logo-miraflores.webp";

const SAFE_ADMIN_REDIRECT_RE = /^\/admin\/[a-zA-Z0-9/_-]+(\?[a-zA-Z0-9_=&%-]*)?$/;

function resolveSafeAdminRedirect(raw?: string): string {
  if (!raw || typeof raw !== "string") return "/admin/dashboard";
  const trimmed = raw.trim();
  if (!SAFE_ADMIN_REDIRECT_RE.test(trimmed) || trimmed.includes("..") || trimmed.includes("//")) {
    return "/admin/dashboard";
  }
  return trimmed;
}

export const Route = createFileRoute("/admin-login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [{ title: "Admin Login | Florería Miraflores" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const { redirect: redirectParam } = Route.useSearch();
  const targetAfterLogin = resolveSafeAdminRedirect(redirectParam);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  // Si ya hay sesión admin verificada → ir a la ruta solicitada (ej. /admin/config) o al dashboard
  useEffect(() => {
    ensureAdminSession().then((status) => {
      if (status.ok) {
        navigate({ href: targetAfterLogin, replace: true });
      } else {
        setChecking(false);
      }
    });
  }, [navigate, targetAfterLogin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (authError) {
      setLoading(false);
      setError("Credenciales incorrectas. Verifica tu email y contraseña.");
      return;
    }

    const adminStatus = await ensureAdminSession();
    setLoading(false);

    if (!adminStatus.ok) {
      await supabase.auth.signOut().catch(() => {});
      setError(adminStatus.error ?? "Tu cuenta no tiene permisos de administrador.");
      return;
    }

    navigate({ href: targetAfterLogin, replace: true });
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#FDFAF6] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#C4956A] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FDFAF6] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-10 flex flex-col items-center">
          <img src={logoImg} alt="Florería Miraflores" className="h-14 w-auto object-contain" />
          <p className="mt-2 text-[9px] tracking-widest uppercase font-body font-light text-[#8A7A6E]">
            panel de administración
          </p>
        </div>

        {/* Card */}
        <div className="bg-white border border-[#E8DDD0] p-8">
          <h1 className="font-display text-2xl text-[#2C2420] mb-6">Iniciar sesión</h1>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@floreriamiraflores.com"
                className="w-full h-11 px-4 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/50 outline-none focus:border-[#C4956A] transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block font-body text-xs tracking-widest uppercase text-[#8A7A6E] mb-2"
              >
                Contraseña
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-4 bg-[#FDFAF6] border border-[#E8DDD0] font-body text-sm text-[#2C2420] placeholder:text-[#8A7A6E]/50 outline-none focus:border-[#C4956A] transition-colors"
              />
            </div>

            {error && (
              <p className="font-body text-xs text-red-500 bg-red-50 border border-red-200 px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !email || !password}
              className="w-full h-11 bg-[#2C2420] hover:bg-[#2C2420]/80 disabled:opacity-50 text-white text-[11px] tracking-widest uppercase font-body font-medium transition-colors"
            >
              {loading ? "Ingresando…" : "Ingresar"}
            </button>
          </form>
        </div>

        <p className="text-center mt-6 font-body text-xs text-[#8A7A6E]">
          <a
            href="/"
            className="hover:text-[#C4956A] transition-colors underline underline-offset-2"
          >
            ← Volver a la tienda
          </a>
        </p>
      </div>
    </div>
  );
}
