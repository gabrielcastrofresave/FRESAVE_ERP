import type { Notification, Vehicle } from "../types";

// Avisos da frota: seguro e inspeção a expirar.
export const DIAS_AVISO_FROTA = 30;
export const PERFIS_AVISO_FROTA = ["administrador", "escritorio"];

const CHAVE_LIDAS = "fresave_frota_lidas";
const CHAVE_OCULTAS = "fresave_frota_ocultas";
const CHAVE_AVISADO = "fresave_frota_avisado"; // { [id]: "AAAA-MM-DD" }

const lerSet = (chave: string): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(chave) || "[]"));
  } catch {
    return new Set();
  }
};
const guardarSet = (chave: string, ids: Set<string>) => {
  try {
    localStorage.setItem(chave, JSON.stringify([...ids].slice(-500)));
  } catch {}
};

export const isAlertaFrota = (id: string) => id.startsWith("frota-");
export const marcarAlertaFrotaLido = (id: string) => {
  const s = lerSet(CHAVE_LIDAS);
  s.add(id);
  guardarSet(CHAVE_LIDAS, s);
};
export const ocultarAlertaFrota = (id: string) => {
  const s = lerSet(CHAVE_OCULTAS);
  s.add(id);
  guardarSet(CHAVE_OCULTAS, s);
};

const DATAS: { campo: "dataSeguro" | "dataInspecao"; nome: string }[] = [
  { campo: "dataSeguro", nome: "Seguro" },
  { campo: "dataInspecao", nome: "Inspeção" },
];

const plural = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;

export function calcularAlertasFrota(vehicles: Vehicle[]): Notification[] {
  const lidas = lerSet(CHAVE_LIDAS);
  const ocultas = lerSet(CHAVE_OCULTAS);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alertas: (Notification & { dias: number })[] = [];

  for (const v of vehicles) {
    for (const { campo, nome } of DATAS) {
      const valor = v[campo];
      if (!valor) continue;
      const data = new Date(valor);
      if (isNaN(data.getTime())) continue;
      data.setHours(0, 0, 0, 0);
      const dias = Math.round((data.getTime() - hoje.getTime()) / 864e5);
      if (dias > DIAS_AVISO_FROTA) continue;

      // O id inclui a data: ao renovar o seguro/inspeção o aviso antigo desaparece
      const id = `frota-${v.id}-${campo}-${String(valor).slice(0, 10)}`;
      if (ocultas.has(id)) continue;

      const quando =
        dias < 0
          ? `expirou há ${plural(-dias)}`
          : dias === 0
            ? "expira hoje"
            : `expira em ${plural(dias)}`;
      const viatura = [v.marca, v.modelo].filter(Boolean).join(" ");

      alertas.push({
        id,
        dias,
        tipo: dias <= 0 ? "erro" : "aviso",
        titulo: `${nome} ${quando}: ${v.matricula}`,
        mensagem: `${nome} da viatura ${v.matricula}${viatura ? ` (${viatura})` : ""} ${quando}, a ${data.toLocaleDateString("pt-PT")}.`,
        timestamp: new Date().toISOString(),
        lida: lidas.has(id),
      });
    }
  }

  alertas.sort((a, b) => a.dias - b.dias);
  return alertas.map(({ dias: _d, ...n }) => n);
}

// Notificação do Windows/telemóvel, no máximo uma vez por dia por aviso
export function avisarSistemaFrota(alertas: Notification[]) {
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  let avisado: Record<string, string> = {};
  try {
    avisado = JSON.parse(localStorage.getItem(CHAVE_AVISADO) || "{}");
  } catch {}
  const hoje = new Date().toISOString().slice(0, 10);
  const novos = alertas.filter((a) => !a.lida && avisado[a.id] !== hoje);
  if (!novos.length) return;

  try {
    if (novos.length === 1) {
      new Notification(novos[0].titulo, {
        body: novos[0].mensagem,
        icon: "/icon-192.png",
        tag: "fresave-frota",
      });
    } else {
      new Notification(`Frota: ${novos.length} datas a expirar`, {
        body: novos.slice(0, 4).map((a) => a.titulo).join("\n"),
        icon: "/icon-192.png",
        tag: "fresave-frota",
      });
    }
  } catch {}
  for (const a of novos) avisado[a.id] = hoje;
  try {
    localStorage.setItem(CHAVE_AVISADO, JSON.stringify(avisado));
  } catch {}
}
