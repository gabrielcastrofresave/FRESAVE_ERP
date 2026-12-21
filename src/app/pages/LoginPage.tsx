import image_logo_1 from "@/imports/logo.png";
import image_fundo from "@/imports/login-fundo.jpg";
import { useState } from "react";
import { useApp } from "../AppContext";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Search,
  Package,
  Hash,
  Lock,
} from "lucide-react";

export default function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [senha, setSenha] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [trackingCode, setTrackingCode] = useState("");
  const { login } = useApp();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const success = await login(identifier.trim(), senha);

      if (success) {
        if (rememberMe) {
          localStorage.setItem("rememberMe", "true");
        } else {
          localStorage.removeItem("rememberMe");
        }
      } else {
        setError("Nº de funcionário/email ou senha incorretos");
      }
    } catch (err) {
      setError("Erro ao fazer login");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingCode.trim()) return;
    window.location.href = `/?rastreio=${encodeURIComponent(
      trackingCode.trim().toUpperCase(),
    )}`;
  };

  const campo =
    "h-12 w-full rounded-xl border border-white/15 bg-white/[0.08] pl-11 pr-4 text-[15px] text-white placeholder:text-white/40 outline-none transition-all duration-200 focus:border-red-500/60 focus:bg-white/[0.12] focus:ring-4 focus:ring-red-600/20 disabled:opacity-60";

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-black text-white antialiased">
      {/* Fundo: fotografia + escurecimento */}
      <img
        src={image_fundo}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full scale-105 object-cover animate-[loginZoom_24s_ease-out_forwards]"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/30" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
      <style>{`
        @keyframes loginZoom { from { transform: scale(1.12); } to { transform: scale(1.02); } }
        @keyframes loginUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
      `}</style>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col px-5 py-6 sm:px-10 lg:flex-row lg:items-center lg:gap-16 lg:py-10">
        {/* Lado esquerdo: marca e mensagem */}
        <section className="flex flex-1 flex-col justify-between gap-10 lg:min-h-[640px] lg:py-4 animate-[loginUp_0.6s_ease-out_both]">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-[14px] bg-white shadow-lg shadow-black/30">
              <img
                src={image_logo_1}
                alt="Fresave"
                className="h-full w-full scale-[1.3] object-cover"
              />
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-semibold tracking-[0.18em]">
                FRESAVE
              </p>
              <p className="text-[12px] text-white/60">
                Sistema de Gestão
              </p>
            </div>
          </div>

          <div className="hidden max-w-xl lg:block">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white/80 backdrop-blur-xl">
              <ShieldCheck className="h-3.5 w-3.5 text-red-500" />
              Área reservada à equipa
            </div>
            <h1 className="text-5xl font-semibold leading-[1.05] tracking-[-0.03em] xl:text-6xl">
              A produção da Fresave,
              <br />
              <span className="text-white/55">num só lugar.</span>
            </h1>
            <p className="mt-6 max-w-md text-[17px] leading-7 text-white/70">
              Trabalhos, horas, stock e custos de cada máquina,
              sempre atualizados.
            </p>
          </div>

          <div className="hidden gap-3 lg:flex">
            {[
              ["Trabalhos", "Prazos e fases"],
              ["Stock", "Levantamentos por projeto"],
              ["Custos", "Horas e materiais"],
            ].map(([title, description]) => (
              <div
                key={title}
                className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 backdrop-blur-xl"
              >
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-0.5 text-xs text-white/55">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Cartão de login em vidro */}
        <section className="mt-10 w-full lg:mt-0 lg:w-[420px]">
          <div className="login-card animate-[loginUp_0.7s_0.1s_ease-out_both] rounded-[28px] border border-white/15 bg-white/[0.08] p-7 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-2xl sm:p-9">
            <div className="mb-8">
              <h2 className="text-[28px] font-semibold tracking-[-0.02em]">
                Bem-vindo
              </h2>
              <p className="mt-1.5 text-[15px] text-white/60">
                Entre com o seu número ou email.
              </p>
            </div>

            <form className="space-y-3.5" onSubmit={handleSubmit}>
              <label className="relative block">
                <span className="sr-only">Nº de funcionário ou email</span>
                <Hash className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                <input
                  id="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className={campo}
                  placeholder="Nº de funcionário ou email"
                  autoComplete="username"
                  disabled={loading}
                  required
                />
              </label>

              <label className="relative block">
                <span className="sr-only">Palavra-passe</span>
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
                <input
                  id="senha"
                  type={showPassword ? "text" : "password"}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className={`${campo} pr-12`}
                  placeholder="Palavra-passe"
                  autoComplete="current-password"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                  disabled={loading}
                  aria-label={showPassword ? "Esconder palavra-passe" : "Mostrar palavra-passe"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </label>

              {/* Interruptor estilo iOS */}
              <button
                type="button"
                role="switch"
                aria-checked={rememberMe}
                onClick={() => setRememberMe(!rememberMe)}
                disabled={loading}
                className="flex w-full items-center justify-between py-1.5 text-[15px] text-white/75"
              >
                <span>Lembrar-me neste dispositivo</span>
                <span
                  className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300 ${
                    rememberMe ? "bg-red-600" : "bg-white/20"
                  }`}
                >
                  <span
                    className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-md transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      rememberMe ? "translate-x-[22px]" : "translate-x-[2px]"
                    }`}
                  />
                </span>
              </button>

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/15 px-4 py-3 text-[13px] leading-5 text-red-100">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-[16px] font-semibold text-white shadow-[0_10px_30px_-8px_rgba(220,38,38,0.7)] transition-all duration-200 hover:bg-red-500 active:scale-[0.98] disabled:opacity-70"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <span>Entrar</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="my-7 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/15" />
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/40">
                ou
              </span>
              <div className="h-px flex-1 bg-white/15" />
            </div>

            <form onSubmit={handleTrack}>
              <p className="mb-2.5 flex items-center gap-2 text-[13px] font-medium text-white/70">
                <Package className="h-4 w-4 text-red-500" />
                Consultar estado de encomenda
              </p>
              <div className="flex gap-2">
                <input
                  value={trackingCode}
                  onChange={(e) =>
                    setTrackingCode(e.target.value.toUpperCase())
                  }
                  placeholder="Código de rastreio"
                  inputMode="numeric"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-4 font-mono text-[15px] tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-white/40 outline-none transition-all focus:border-red-500/60 focus:ring-4 focus:ring-red-600/20"
                />
                <button
                  type="submit"
                  aria-label="Consultar"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition-all hover:bg-white/20 active:scale-95"
                >
                  <Search className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>

          <p className="mt-6 text-center text-xs text-white/40">
            Fresave · Máquinas e ferramentas industriais
          </p>
        </section>
      </div>
    </div>
  );
}
