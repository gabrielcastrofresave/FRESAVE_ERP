// src/app/components/OrderStatusView.tsx
// Estado de uma encomenda (página pública de rastreio e pesquisa no Dashboard).

import { Check, CalendarClock, CircleCheckBig, Package } from "lucide-react";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

export function OrderStatusView({ job }: { job: any }) {
  const checklist: any[] = job.checklist || [];
  const doneCount = checklist.filter((c) => c.checked).length;
  const total = checklist.length;
  const concluido = job.status === "concluido";
  const pct = concluido ? 100 : total ? Math.round((doneCount / total) * 100) : 0;
  const atual = concluido ? -1 : checklist.findIndex((c) => !c.checked);

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="rounded-[24px] border border-zinc-200/80 bg-white/80 p-6 text-center shadow-sm dark:border-white/10 dark:bg-white/[0.06] sm:p-8">
        <div
          className={`mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl ${
            concluido
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-red-600/15 text-red-600 dark:text-red-500"
          }`}
        >
          {concluido ? (
            <CircleCheckBig className="h-7 w-7" />
          ) : (
            <Package className="h-7 w-7" />
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            concluido
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "bg-red-600/15 text-red-700 dark:text-red-300"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${concluido ? "bg-emerald-500" : "bg-red-500 animate-pulse"}`}
          />
          {concluido ? "Concluído" : "Em produção"}
        </span>

        <h2 className="mx-auto mt-4 max-w-md text-[22px] font-semibold leading-snug tracking-[-0.02em] text-zinc-900 dark:text-white sm:text-2xl">
          {job.title}
        </h2>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-zinc-500 dark:text-white/60">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4" />
            {concluido
              ? `Concluído a ${job.completed_at ? formatDate(job.completed_at) : "-"}`
              : `Previsão: ${formatDate(job.due_date)}`}
          </span>
          {job.tracking_code && (
            <span className="font-mono tracking-wider">#{job.tracking_code}</span>
          )}
        </div>

        {(total > 0 || concluido) && (
          <div className="mx-auto mt-6 max-w-sm">
            <div className="mb-1.5 flex justify-between text-xs font-medium text-zinc-500 dark:text-white/55">
              <span>Progresso</span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-700 ease-out ${concluido ? "bg-emerald-500" : "bg-red-600"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Fases */}
      {total > 0 && (
        <div className="rounded-[24px] border border-zinc-200/80 bg-white/80 p-6 shadow-sm dark:border-white/10 dark:bg-white/[0.06] sm:p-7">
          <p className="mb-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-white/45">
            {doneCount} de {total} fases concluídas
          </p>
          <ol>
            {checklist.map((item, index) => {
              const feito = item.checked || concluido;
              const emCurso = index === atual;
              const ultimo = index === total - 1;
              return (
                <li key={item.item_key} className="relative flex gap-4 pb-6 last:pb-0">
                  {!ultimo && (
                    <span
                      className={`absolute left-[15px] top-9 bottom-1 w-0.5 rounded-full ${
                        feito ? "bg-emerald-500/70" : "bg-zinc-200 dark:bg-white/10"
                      }`}
                    />
                  )}
                  <span
                    className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                      feito
                        ? "bg-emerald-500 text-white"
                        : emCurso
                          ? "bg-red-600 text-white ring-4 ring-red-600/20"
                          : "border-2 border-zinc-300 text-zinc-300 dark:border-white/20 dark:text-white/30"
                    }`}
                  >
                    {feito ? (
                      <Check className="h-4 w-4" strokeWidth={3} />
                    ) : emCurso ? (
                      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                    ) : (
                      <span className="text-xs font-semibold">{index + 1}</span>
                    )}
                  </span>
                  <div className="min-w-0 pt-1">
                    <p
                      className={`text-[15px] font-medium ${
                        feito || emCurso
                          ? "text-zinc-900 dark:text-white"
                          : "text-zinc-400 dark:text-white/40"
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-white/50">
                      {item.checked && item.checked_at
                        ? `Concluída a ${formatDate(item.checked_at)}`
                        : emCurso
                          ? "Em curso"
                          : feito
                            ? "Concluída"
                            : "Por iniciar"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
