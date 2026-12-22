import { useState, useEffect } from "react";
import { trackingAPI } from "../api";
import { OrderStatusView } from "../components/OrderStatusView";
import { Loader2, PackageX, ArrowLeft } from "lucide-react";
import image_logo from "@/imports/logo.png";
import image_fundo from "@/imports/login-fundo.jpg";

// Página pública de rastreio: sempre em escuro, com o fundo do login desfocado.
export function TrackingPublicPage({ code }: { code: string }) {
  const [job, setJob] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    trackingAPI
      .getByCode(code)
      .then((data) => {
        if (!data) setNotFound(true);
        else setJob(data);
      })
      .catch((err) => {
        console.error("Erro ao consultar estado:", err);
        setNotFound(true);
      })
      .finally(() => setLoading(false));
  }, [code]);

  return (
    <div className="dark relative min-h-screen overflow-hidden bg-black text-white antialiased">
      {/* Fundo: fotografia desfocada + véu escuro */}
      <div className="pointer-events-none fixed inset-0" aria-hidden="true">
        <img
          src={image_fundo}
          alt=""
          className="h-full w-full scale-110 object-cover blur-2xl"
        />
        <div className="absolute inset-0 bg-black/70" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/60" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-xl flex-col px-4 py-8 sm:py-12">
        {/* Marca */}
        <header className="mb-8 flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-[13px] bg-white shadow-lg shadow-black/30">
            <img src={image_logo} alt="Fresave" className="h-full w-full scale-[1.3] object-cover" />
          </div>
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-[0.18em]">FRESAVE</p>
            <p className="text-[12px] text-white/60">Rastreio de encomenda</p>
          </div>
        </header>

        <main className="flex-1 animate-[rastreioUp_0.5s_ease-out_both]">
          <style>{`@keyframes rastreioUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }`}</style>
          {loading ? (
            <div className="flex min-h-64 items-center justify-center rounded-[24px] border border-white/10 bg-white/[0.06] text-sm text-white/60 backdrop-blur-2xl">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />A consultar o estado…
            </div>
          ) : notFound ? (
            <div className="flex flex-col items-center gap-3 rounded-[24px] border border-white/10 bg-white/[0.06] px-6 py-16 text-center backdrop-blur-2xl">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10">
                <PackageX className="h-7 w-7 text-white/60" />
              </div>
              <p className="text-lg font-semibold">Código não encontrado</p>
              <p className="max-w-xs text-sm text-white/55">
                Confirme que o código de 8 dígitos foi copiado corretamente e tente novamente.
              </p>
            </div>
          ) : (
            <div className="[&>div>div]:backdrop-blur-2xl">
              <OrderStatusView job={job} />
            </div>
          )}
        </main>

        <footer className="mt-8 flex flex-col items-center gap-3 text-center">
          <a
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white/85 backdrop-blur-xl transition-all hover:bg-white/15 active:scale-[0.98]"
          >
            <ArrowLeft className="h-4 w-4" />
            Consultar outro código
          </a>
          <p className="text-xs text-white/40">Fresave · Máquinas e ferramentas industriais</p>
        </footer>
      </div>
    </div>
  );
}
