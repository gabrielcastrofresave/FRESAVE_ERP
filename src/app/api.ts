// src/app/api.ts (COMPLETO)
import { createClient } from "@supabase/supabase-js";
import {
  TIPOS_REFERENCIA,
  montarCodigo,
  montarReferencia,
  type TipoReferencia,
} from "./referencias";
import {
  projectId,
  publicAnonKey,
} from "../../utils/supabase/info";

const supabaseUrl = `https://${projectId}.supabase.co`;
const API_BASE = `${supabaseUrl}/functions/v1/make-server-da342d80`;
const TOKEN_KEY = "fresave_token";

export const supabase = createClient(
  supabaseUrl,
  publicAnonKey,
  {
    auth: {
      persistSession: true,
      storage: window.localStorage,
      autoRefreshToken: true,
      detectSessionInUrl: true, // ✅ Obrigatório para ler o link do email
    },
  },
);

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
  if (token) {
    localStorage.setItem("authToken", token);
  } else {
    localStorage.removeItem("authToken");
  }
}

export function getAuthToken() {
  if (!authToken) {
    authToken = localStorage.getItem("authToken");
  }
  return authToken;
}

export const documentosEntregaAPI = {
  getAll: async () => [],
  upload: async () => null,
  delete: async () => true,
};
// Auth API - Completo com Supabase Auth
export const authAPI = {
  signup: async (data: {
    email: string;
    senha: string;
    nome: string;
    numero: string;
    role: string;
  }) => {
    const { data: user, error } = await supabase
      .from("users")
      .insert([
        {
          nome: data.nome,
          email: data.email || null,
          numero: data.numero,
          senha: data.senha,
          role: data.role,
          ativo: true,
        },
      ])
      .select()
      .single();

    if (error) throw new Error(error.message);
    return { user };
  },

  // Login por número OU email + senha (agora validado na edge function)
  login: async (data: {
    identifier: string;
    senha: string;
  }) => {
    const body = await callApi("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        identifier: data.identifier,
        senha: data.senha,
      }),
    });
    tokenStore.set(body.token);
    // access_token continua a ser o id do utilizador, como antes
    return { access_token: body.user.id, user: body.user };
  },

  logout: async () => {
    setAuthToken(null);
    tokenStore.clear();
  },

  updateUser: async (
    userId: string,
    data: {
      nome?: string;
      numero?: string;
      role?: string;
      ativo?: boolean;
      nome_contabilidade?: string | null;
    },
  ) => {
    const { error } = await supabase
      .from("users")
      .update(data)
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return true;
  },

  deleteUser: async (userId: string) => {
    const { error } = await supabase
      .from("users")
      .delete()
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return true;
  },
};

// Users API
export const usersAPI = {
  async updatePassword(userId: string, newPassword: string) {
    const { data, error } =
      await supabase.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
    if (error) throw error;
    return data;
  },

  getAll: async () => {
    const { data, error } = await supabase
      .from("users")
      .select("*");
    if (error) throw error;
    return { users: data || [] };
  },

  update: async (id: string, data: any) => {
    const { error } = await supabase
      .from("users")
      .update(data)
      .eq("id", id);
    if (error) throw error;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("users")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (
  fn: (() => void) | null,
) => {
  onUnauthorized = fn;
};

// Authorization = anon key (exigida pelo gateway do Supabase)
// X-App-Token   = token da sessão própria (é este que a edge function valida)
async function callApi(
  path: string,
  init: RequestInit = {},
  isJson = true,
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${publicAnonKey}`,
    "X-App-Token": tokenStore.get() ?? "",
  };
  if (isJson) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  const body = await res.json().catch(() => ({}));

  if (res.status === 401) tokenStore.clear(); // sessão expirada/inválida
  if (!res.ok)
    throw new Error(body.error ?? `Erro ${res.status}`);
  return body;
}

export const vehiclesAPI = {
  getAll: () => callApi("/vehicles"), // { vehicles }
  create: async (data: any) =>
    (
      await callApi("/vehicles", {
        method: "POST",
        body: JSON.stringify(data),
      })
    ).vehicle,
  update: (id: string, data: Partial<any>) =>
    callApi(`/vehicles/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    callApi(`/vehicles/${id}`, { method: "DELETE" }),
};

export const vehicleFilesAPI = {
  list: (vehicleId: string) =>
    callApi(`/vehicles/${vehicleId}/files`),
  upload: (
    vehicleId: string,
    file: File,
    tipo: string,
    notas?: string,
  ) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("tipo", tipo);
    if (notas) fd.append("notas", notas);
    // sem Content-Type: o browser define-o com o boundary
    return callApi(
      `/vehicles/${vehicleId}/files`,
      { method: "POST", body: fd },
      false,
    );
  },
  remove: (vehicleId: string, fileId: string) =>
    callApi(`/vehicles/${vehicleId}/files/${fileId}`, {
      method: "DELETE",
    }),
};

// Equipment API
export const equipmentAPI = {
  getAll: async () => {
    const { data, error } = await supabase
      .from("equipment")
      .select("*");
    if (error) throw error;
    const equipment = (data || []).map((item: any) => ({
      id: item.id,
      identificacao: item.identificacao || "",
      nome: item.nome,
      tipo: item.tipo,
      marca: item.marca,
      numeroSerie: item.numero_serie || "",
      categoria: item.categoria || "",
      status: item.status,
      observacoes: item.observacoes || "",
    }));
    return { equipment };
  },

  create: async (data: any) => {
    const payload = {
      identificacao: data.identificacao,
      nome: data.nome,
      tipo: data.tipo,
      marca: data.marca,
      categoria: data.categoria,
      numero_serie: data.numeroSerie,
      observacoes: data.observacoes,
      status: data.status || "disponivel",
    };
    const { error } = await supabase
      .from("equipment")
      .insert([payload]);
    if (error) throw error;
  },

  update: async (id: string, data: any) => {
    const payload: any = {};
    if (data.identificacao !== undefined)
      payload.identificacao = data.identificacao;
    if (data.nome) payload.nome = data.nome;
    if (data.tipo) payload.tipo = data.tipo;
    if (data.marca) payload.marca = data.marca;
    if (data.categoria) payload.categoria = data.categoria;
    if (data.numeroSerie !== undefined)
      payload.numero_serie = data.numeroSerie;
    if (data.observacoes !== undefined)
      payload.observacoes = data.observacoes;
    if (data.status) payload.status = data.status;

    const { error } = await supabase
      .from("equipment")
      .update(payload)
      .eq("id", id);
    if (error) throw error;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("equipment")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

// Colar no src/app/api.ts, a seguir ao  vehicleFilesAPI
export const pushAPI = {
  subscribe: (subscription: any) =>
    callApi("/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ subscription }),
    }),
  unsubscribe: (endpoint: string) =>
    callApi("/push/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint }),
    }),
  test: () => callApi("/push/test", { method: "POST" }),
};

// Calendar Events API
export const calendarAPI = {
  getAll: async () => {
    const { data, error } = await supabase
      .from("calendar_events")
      .select("*");
    if (error) throw error;

    const events = (data || []).map((event: any) => ({
      id: event.id,
      titulo: event.titulo,
      data: event.data,
      hora: event.hora,
      itemId: event.recurso_id,
      utilizador: event.utilizador,
      local: event.local,
      tipo: event.tipo,
    }));

    return { events };
  },

  create: async (data: any) => {
    const payload = {
      id: `event-${Date.now()}`,
      titulo: data.titulo,
      data: data.data,
      hora: data.hora,
      recurso_id: data.itemId,
      utilizador: data.utilizador,
      local: data.local,
      tipo: data.tipo || "event",
    };
    const { error } = await supabase
      .from("calendar_events")
      .insert([payload]);
    if (error) throw error;
  },

  update: async (id: string, data: any) => {
    const payload: any = {};
    if (data.titulo) payload.titulo = data.titulo;
    if (data.data) payload.data = data.data;
    if (data.hora) payload.hora = data.hora;
    if (data.itemId) payload.recurso_id = data.itemId;
    if (data.utilizador) payload.utilizador = data.utilizador;
    if (data.local) payload.local = data.local;
    if (data.tipo) payload.tipo = data.tipo;

    const { error } = await supabase
      .from("calendar_events")
      .update(payload)
      .eq("id", id);
    if (error) throw error;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("calendar_events")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

// Equipment Schedules API
export const equipmentSchedulesAPI = {
  async create(data: any) {
    // 🔥 DEBUG: Ver o que chega realmente à API
    console.log(
      "🔥 API create recebeu:",
      JSON.stringify(data, null, 2),
    );

    // ✅ CORREÇÃO: Aceitar equipmentId (React) OU equipment_id (BD)
    const equipmentId = data.equipmentId || data.equipment_id;
    const userId = data.userId || data.user_id;
    const dataInicio = data.dataInicio || data.data_inicio;
    const dataFim = data.dataFim || data.data_fim;

    // Validação usando as variáveis resolvidas
    if (!equipmentId) {
      console.error(
        "❌ Falha: ID do equipamento não encontrado nos dados:",
        data,
      );
      throw new Error("equipmentId é obrigatório");
    }
    if (!userId) {
      throw new Error("userId é obrigatório");
    }
    if (!dataInicio) {
      throw new Error("dataInicio é obrigatório");
    }

    const mappedData = {
      equipment_id: equipmentId, // Usa a variável resolvida
      user_id: userId,
      data_inicio: dataInicio,
      data_fim: data.indefinido ? null : dataFim,
      indefinido: Boolean(data.indefinido),
      notas: data.notas || null,
      destinatario: data.destinatario || null,
      status: data.status || "ativo",
    };

    console.log(
      "📤 Enviando equipment schedule para BD:",
      JSON.stringify(mappedData, null, 2),
    );

    const { data: result, error } = await supabase
      .from("equipment_schedule")
      .insert([mappedData])
      .select();

    if (error) {
      console.error(
        "❌ Error adding equipment schedule:",
        JSON.stringify(error, null, 2),
      );
      throw error;
    }

    console.log("✅ Equipment schedule criado:", result);
    return result;
  },

  async update(id: string, data: any) {
    const mappedData: any = {};

    if (data.userId !== undefined)
      mappedData.user_id = data.userId;
    if (data.user_id !== undefined)
      mappedData.user_id = data.user_id;

    if (data.dataInicio !== undefined)
      mappedData.data_inicio = data.dataInicio;
    if (data.data_inicio !== undefined)
      mappedData.data_inicio = data.data_inicio;

    if (data.dataFim !== undefined)
      mappedData.data_fim = data.dataFim;
    if (data.data_fim !== undefined)
      mappedData.data_fim = data.data_fim; // ✅ ADICIONA ISTO

    if (data.indefinido !== undefined)
      mappedData.indefinido = data.indefinido;
    if (data.notas !== undefined) mappedData.notas = data.notas;
    if (data.destinatario !== undefined)
      mappedData.destinatario = data.destinatario;
    if (data.status !== undefined)
      mappedData.status = data.status;

    console.log(
      "📤 Atualizando equipment schedule:",
      JSON.stringify(mappedData, null, 2),
    );

    const { data: result, error } = await supabase
      .from("equipment_schedule")
      .update(mappedData)
      .eq("id", id)
      .select();

    if (error) {
      console.error(
        "❌ Error updating equipment schedule:",
        JSON.stringify(error, null, 2),
      );
      throw error;
    }

    console.log("✅ Equipment schedule atualizado:", result);
    return result;
  },

  async getAll() {
    try {
      console.log("📥 Buscando equipment schedules...");

      const { data, error } = await supabase
        .from("equipment_schedule")
        .select("*");

      if (error) {
        console.error(
          "❌ Error fetching equipment schedules:",
          error,
        );
        throw error;
      }

      console.log(
        "📥 Dados recebidos:",
        JSON.stringify(data, null, 2),
      );

      const schedules = (data || []).map((schedule: any) => ({
        id: schedule.id,
        equipment_id: schedule.equipment_id,
        user_id: schedule.user_id,
        data_inicio: schedule.data_inicio,
        data_fim: schedule.data_fim,
        indefinido: schedule.indefinido,
        notas: schedule.notas,
        destinatario: schedule.destinatario,
        status: schedule.status,
      }));

      console.log(
        `✅ ${schedules.length} equipment schedules carregados`,
      );
      return schedules;
    } catch (error) {
      console.error(
        "❌ Error fetching equipment schedules:",
        error,
      );
      return [];
    }
  },

  async delete(id: string) {
    try {
      console.log("📤 Deletando equipment schedule:", id);

      const { error } = await supabase
        .from("equipment_schedule")
        .delete()
        .eq("id", id);

      if (error) {
        console.error(
          "❌ Error deleting equipment schedule:",
          error,
        );
        throw error;
      }

      console.log("✅ Equipment schedule deletado com sucesso");
    } catch (error) {
      console.error(
        "❌ Error deleting equipment schedule:",
        error,
      );
      throw error;
    }
  },
};

// Inspections API
export const inspectionsAPI = {
  getAll: async () => {
    const { data, error } = await supabase
      .from("inspections")
      .select("*");
    if (error) throw error;

    const inspections = (data || []).map((insp: any) => ({
      id: insp.id,
      truckId: insp.truck_id,
      truckName: insp.truck_name,
      tipoInspecao: insp.tipo_inspecao,
      dataRealizacao: insp.data_realizacao,
      proximaInspecao: insp.proxima_inspecao,
      resultado: insp.resultado,
      observacoes: insp.observacoes,
      realizado: insp.realizado,
    }));
    return { inspections };
  },

  create: async (data: any) => {
    const payload = {
      id: `inspection-${Date.now()}`,
      truck_id: data.truckId,
      truck_name: data.truckName,
      tipo_inspecao: data.tipoInspecao,
      data_realizacao: data.dataRealizacao,
      proxima_inspecao: data.proximaInspecao,
      resultado: data.resultado,
      observacoes: data.observacoes || "",
      realizado: data.realizado || false,
    };
    const { error } = await supabase
      .from("inspections")
      .insert([payload]);
    if (error) throw error;
  },

  update: async (id: string, data: any) => {
    const payload: any = {};
    if (data.tipoInspecao)
      payload.tipo_inspecao = data.tipoInspecao;
    if (data.dataRealizacao)
      payload.data_realizacao = data.dataRealizacao;
    if (data.proximaInspecao)
      payload.proxima_inspecao = data.proximaInspecao;
    if (data.resultado) payload.resultado = data.resultado;
    if (data.observacoes !== undefined)
      payload.observacoes = data.observacoes;
    if (data.realizado !== undefined)
      payload.realizado = data.realizado;

    const { error } = await supabase
      .from("inspections")
      .update(payload)
      .eq("id", id);
    if (error) throw error;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("inspections")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

// Insurances API
export const insurancesAPI = {
  getAll: async () => {
    const { data, error } = await supabase
      .from("insurances")
      .select("*");
    if (error) throw error;

    const insurances = (data || []).map((ins: any) => ({
      id: ins.id,
      truckId: ins.truck_id,
      truckName: ins.truck_name,
      segurado: ins.segurado,
      numeroApolice: ins.numero_apolice,
      dataInicio: ins.data_inicio,
      dataFim: ins.data_fim,
      preco: ins.preco,
      descricao: ins.descricao,
    }));
    return { insurances };
  },

  create: async (data: any) => {
    const payload = {
      id: `insurance-${Date.now()}`,
      truck_id: data.truckId,
      truck_name: data.truckName,
      segurado: data.segurado,
      numero_apolice: data.numeroApolice,
      data_inicio: data.dataInicio,
      data_fim: data.dataFim,
      preco: data.preco,
      descricao: data.descricao || "",
    };
    const { error } = await supabase
      .from("insurances")
      .insert([payload]);
    if (error) throw error;
  },

  update: async (id: string, data: any) => {
    const payload: any = {};
    if (data.segurado) payload.segurado = data.segurado;
    if (data.numeroApolice)
      payload.numero_apolice = data.numeroApolice;
    if (data.dataInicio) payload.data_inicio = data.dataInicio;
    if (data.dataFim) payload.data_fim = data.dataFim;
    if (data.preco !== undefined) payload.preco = data.preco;
    if (data.descricao !== undefined)
      payload.descricao = data.descricao;

    const { error } = await supabase
      .from("insurances")
      .update(payload)
      .eq("id", id);
    if (error) throw error;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("insurances")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

// --- FUNÇÕES DO CALENDÁRIO DE PRODUÇÃO ---

export const getProductionTasks = async (userId: string) => {
  const { data, error } = await supabase
    .from("production_tasks")
    .select(`*, production_task_images (*)`)
    .eq("user_id", userId);
  if (error) throw error;
  return data;
};

export const addProductionTask = async (taskData: any) => {
  const { data, error } = await supabase
    .from("production_tasks")
    .insert([taskData])
    .select("id")
    .single();
  if (error) throw error;
  return data;
};

export const updateProductionTask = async (
  taskId: string,
  taskData: any,
) => {
  const { error } = await supabase
    .from("production_tasks")
    .update(taskData)
    .eq("id", taskId);
  if (error) throw error;
};

export const deleteProductionTask = async (taskId: string) => {
  // 1. Primeiro, procuramos se existem imagens associadas a esta tarefa
  const { data: images } = await supabase
    .from("production_task_images")
    .select("imagem_url")
    .eq("task_id", taskId);

  // 2. Se existirem, vamos apagá-las do bucket físico
  if (images && images.length > 0) {
    // O Supabase precisa do caminho exato ('production-tasks/nome-do-ficheiro.jpg')
    const filePaths = images
      .map((img) => {
        const parts = img.imagem_url.split(
          "/production-attachments/",
        );
        return parts.length > 1 ? parts[1] : null;
      })
      .filter(Boolean) as string[];

    if (filePaths.length > 0) {
      const { error: storageError } = await supabase.storage
        .from("production-attachments")
        .remove(filePaths);

      if (storageError)
        console.error(
          "Erro ao apagar imagens do bucket:",
          storageError,
        );
    }
  }

  // 3. Por fim, apagamos a tarefa da base de dados (o CASCADE trata de apagar os registos da tabela de imagens)
  const { error } = await supabase
    .from("production_tasks")
    .delete()
    .eq("id", taskId);

  if (error) throw error;
};

export const uploadProductionTaskImage = async (
  taskId: string,
  file: File,
) => {
  const fileExt = file.name.split(".").pop();
  const fileName = `${taskId}-${Date.now()}.${fileExt}`;
  const filePath = `production-tasks/${fileName}`;

  // ✅ Alterado de "production-images" para "production-attachments"
  const { error: uploadError } = await supabase.storage
    .from("production-attachments")
    .upload(filePath, file);

  if (uploadError) throw uploadError;

  const { data: publicData } = supabase.storage
    .from("production-attachments")
    .getPublicUrl(filePath);

  const { error: dbError } = await supabase
    .from("production_task_images")
    .insert([
      {
        task_id: taskId,
        imagem_url: publicData.publicUrl,
        descricao: file.name,
      },
    ]);

  if (dbError) throw dbError;
};

// ==================== STOCK E MOVIMENTOS API ====================
export const stockAPI = {
  // Retorna { data: StockItem[], total: number }
  // Usa range() do Supabase para paginação server-side
  getItems: async (params?: {
    page?: number;
    limit?: number;
  }) => {
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 1000;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await supabase
      .from("stock_items")
      .select("*", { count: "exact" })
      .order("nome", { ascending: true })
      .range(from, to);

    if (error) throw error;
    return { data: data ?? [], total: count ?? 0 };
  },

  addItem: async (item: any) => {
    const { data, error } = await supabase
      .from("stock_items")
      .insert([
        {
          nome: item.nome,
          identificacao: item.identificacao,
          referencia_contabilidade:
            item.referencia_contabilidade || null,
          descricao: item.descricao || null,
          preco_unitario: item.preco_unitario || null,
          estoque_minimo: item.estoque_minimo || null,
          quantidade: item.quantidade,
          data_aquisicao: item.data_aquisicao,
          unidade_medida: item.unidade_medida || "un",
        },
      ])
      .select();

    if (error) throw error;
    return { data };
  },

  updateItem: async (id: string, item: any) => {
    const updateData: any = { ...item };
    // valor_inventario é calculado pela BD — nunca enviar
    delete updateData.valor_inventario;
    delete updateData.tag;

    const { data, error } = await supabase
      .from("stock_items")
      .update(updateData)
      .eq("id", id)
      .select();

    if (error) throw error;
    return data;
  },

  deleteItem: async (id: string) => {
    const { error } = await supabase
      .from("stock_items")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return true;
  },

  getMovements: async () => {
    const { data, error } = await supabase
      .from("stock_movements")
      .select(
        `
      *,
      stock_items ( nome ),
      users ( nome )
    `,
      )
      .order("data", { ascending: false });
    if (error) throw error;
    return { data: data || [] };
  },

  addMovement: async (movement: any) => {
    const { data, error } = await supabase
      .from("stock_movements")
      .insert([movement])
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  deleteMovement: async (id: string) => {
    const { error } = await supabase
      .from("stock_movements")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return true;
  },
};

// ==================== JOBS API ====================

// Nomes das fases
export const CHECKLIST_LABELS: Record<string, string> = {
  projeto: "Projeto",
  montagem: "Montagem",
  testagem: "Testagem",
  planning: "Planeamento",
  setup: "Preparação",
  execution: "Execução",
  inspection: "Inspeção",
  packaging: "Embalagem",
  delivery: "Entrega",
  documentation: "Documentação",
};

// Fases de cada departamento (null = sem fases, conclui diretamente)
export const DEPARTMENT_CHECKLIST_MAP: Record<
  string,
  string[] | null
> = {
  FABRICA: [
    "planning",
    "setup",
    "execution",
    "inspection",
    "packaging",
    "delivery",
    "documentation",
  ],
  OFICINA: [
    "planning",
    "setup",
    "execution",
    "inspection",
    "packaging",
    "delivery",
    "documentation",
  ],
  LOJA: [
    "planning",
    "setup",
    "execution",
    "inspection",
    "packaging",
    "delivery",
    "documentation",
  ],
  MAQUINACAO: ["projeto", "montagem", "testagem"],
  ASSISTENCIA: null,
};

// Fases que um departamento exige (lista vazia = nenhuma)
export const getChecklistKeys = (
  department?: string | null,
): string[] =>
  (department && DEPARTMENT_CHECKLIST_MAP[department]) || [];

// Mantido por compatibilidade, caso outras páginas o importem
export const JOB_CHECKLIST_ITEMS = [
  { key: "pre_projeto", label: "Pré-projeto" },
  { key: "projeto", label: "Projeto" },
  { key: "maquinagem", label: "Maquinagem" },
  { key: "montagem", label: "Montagem" },
  { key: "pintura", label: "Pintura" },
  {
    key: "eletricidade_automacao",
    label: "Eletricidade/Automação",
  },
  { key: "testagem", label: "Testagem" },
] as const;

export type JobStatusFilter =
  "em_curso" | "atrasados" | "concluido" | "todos";

export type JobFilters = {
  status?: JobStatusFilter;
  search?: string;
  referenceType?: string;
  referenceYear?: string;
  referenceNumber?: string;
  department?: string;
  assigneeId?: string;
};

const JOB_SELECT = `
  *,
  job_assignees ( user_id, users ( nome ) ),
  job_checklist_items ( id, item_key, label, checked, checked_at )
`;

const mapJob = (job: any) => ({
  ...job,
  assignees: (job.job_assignees || []).map((ja: any) => ({
    id: ja.user_id,
    nome: ja.users?.nome,
  })),
  checklist: job.job_checklist_items || [],
});
// Valores distintos de uma coluna (sem nulos nem vazios)
const getDistinctColumn = async (
  column: string,
): Promise<string[]> => {
  const { data, error } = await supabase
    .from("jobs")
    .select(column)
    .is("deleted_at", null)
    .not(column, "is", null);
  if (error) throw error;

  const values = new Set(
    (data || [])
      .map((row: any) => row[column])
      .filter((v) => v !== null && String(v).trim() !== ""),
  );
  return Array.from(values).map((v) => String(v));
};

// Próximo número livre para o tipo (e ano, quando o tipo usa ano).
// Não filtra os eliminados, para nunca reutilizar um número.
export async function proximoNumeroReferencia(
  tipo: TipoReferencia,
  ano: number,
): Promise<number> {
  let q = supabase
    .from("jobs")
    .select("wintouch_numdoc")
    .eq("wintouch_tipo", tipo);
  if (TIPOS_REFERENCIA[tipo].comAno) {
    q = q.eq("wintouch_serie", String(ano));
  }
  const { data, error } = await q;
  if (error) throw error;

  const maior = (data ?? []).reduce((max: number, r: any) => {
    const n = parseInt(
      String(r.wintouch_numdoc ?? "").trim(),
      10,
    );
    return Number.isNaN(n) ? max : Math.max(max, n);
  }, 0);

  return maior + 1;
}

export const jobsAPI = {
  // Todos os trabalhos ativos (sem os eliminados)
  getAll: async () => {
    const { data, error } = await supabase
      .from("jobs")
      .select(JOB_SELECT)
      .is("deleted_at", null)
      .order("due_date", { ascending: true });
    if (error) throw error;
    return (data || []).map(mapJob);
  },

  getPage: async (
    page: number,
    pageSize: number,
    filters: JobFilters = {},
  ) => {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const status = filters.status ?? "em_curso";

    const select = filters.assigneeId
      ? `${JOB_SELECT}, filtro_funcionario:job_assignees!inner ( user_id )`
      : JOB_SELECT;

    let query = supabase
      .from("jobs")
      .select(select, { count: "exact" })
      .is("deleted_at", null);

    if (status === "em_curso") {
      query = query.eq("status", "em_curso");
    } else if (status === "atrasados") {
      query = query
        .eq("status", "em_curso")
        .lt("due_date", new Date().toISOString());
    } else if (status === "concluido") {
      query = query.eq("status", "concluido");
    }

    if (filters.referenceType) {
      query = query.eq("wintouch_tipo", filters.referenceType);
    }

    if (filters.referenceYear) {
      query = query.eq("wintouch_serie", filters.referenceYear);
    }

    if (filters.referenceNumber) {
      query = query.eq(
        "wintouch_numdoc",
        filters.referenceNumber.trim(),
      );
    }

    if (filters.department && filters.department !== "todos") {
      query = query.eq("department", filters.department);
    }

    if (filters.assigneeId) {
      query = query.eq(
        "filtro_funcionario.user_id",
        filters.assigneeId,
      );
    }

    // Tira caracteres que partem a sintaxe do filtro .or() do Supabase
    const search = (filters.search ?? "")
      .replace(/[,()%*\\]/g, " ")
      .trim();
    if (search) {
      const term = `%${search}%`;
      query = query.or(
        `title.ilike.${term},reference.ilike.${term},tracking_code.ilike.${term},department.ilike.${term}`,
      );
    }

    query =
      status === "concluido"
        ? query.order("completed_at", { ascending: false })
        : query.order("due_date", { ascending: true });

    const { data, error, count } = await query.range(from, to);
    if (error) throw error;

    return {
      jobs: (data || []).map(mapJob),
      total: count ?? 0,
    };
  },

  // Números dos cartões do topo (sem os eliminados)
  getCounts: async () => {
    const now = new Date().toISOString();
    const base = () =>
      supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);

    const [active, overdue, completed] = await Promise.all([
      base().eq("status", "em_curso"),
      base().eq("status", "em_curso").lt("due_date", now),
      base().eq("status", "concluido"),
    ]);
    if (active.error) throw active.error;
    if (overdue.error) throw overdue.error;
    if (completed.error) throw completed.error;

    return {
      active: active.count ?? 0,
      overdue: overdue.count ?? 0,
      completed: completed.count ?? 0,
    };
  },

  getAllReferenceTypes: async () => {
    const values = await getDistinctColumn("wintouch_tipo");
    return values.sort((a, b) => a.localeCompare(b, "pt"));
  },

  getAllReferenceYears: async () => {
    const values = await getDistinctColumn("wintouch_serie");
    return values.sort((a, b) =>
      b.localeCompare(a, "pt", { numeric: true }),
    );
  },

  create: async (job: {
    tipo: TipoReferencia;
    title: string;
    department?: string;
    assigneeIds?: string[];
    description?: string;
    dueDate: string;
    maxHours?: number | null;
    nonStandard?: boolean;
  }) => {
    const ano = new Date().getFullYear();
    const cfg = TIPOS_REFERENCIA[job.tipo];

    // Se outro utilizador gravar o mesmo número ao mesmo tempo, o índice
    // único falha (23505) e tentamos de novo com o número seguinte
    let data: any = null;
    for (
      let tentativa = 0;
      tentativa < 3 && !data;
      tentativa++
    ) {
      const numero = await proximoNumeroReferencia(
        job.tipo,
        ano,
      );
      const codigo = montarCodigo(job.tipo, numero, ano);

      const res = await supabase
        .from("jobs")
        .insert([
          {
            codigo,
            reference: montarReferencia(job.tipo, numero, ano),
            wintouch_tipo: job.tipo,
            wintouch_serie: cfg.comAno ? String(ano) : null,
            wintouch_numdoc: String(numero),
            title: job.title,
            department: job.department || null,
            non_standard: job.nonStandard ?? false,
            description: job.description || null,
            due_date: job.dueDate,
            max_hours: job.maxHours ?? null,
            status: "em_curso",
          },
        ])
        .select()
        .single();

      if (!res.error) data = res.data;
      else if (res.error.code !== "23505") throw res.error;
    }
    if (!data)
      throw new Error(
        "Não foi possível gerar um código único. Tenta novamente.",
      );

    if (job.assigneeIds && job.assigneeIds.length > 0) {
      const payload = job.assigneeIds.map((userId) => ({
        job_id: data.id,
        user_id: userId,
      }));
      const { error: assigneesError } = await supabase
        .from("job_assignees")
        .insert(payload);
      if (assigneesError) throw assigneesError;
    }

    const keys = getChecklistKeys(job.department);
    if (keys.length > 0) {
      const checklistPayload = keys.map((key) => ({
        job_id: data.id,
        item_key: key,
        label: CHECKLIST_LABELS[key] || key,
        checked: false,
      }));
      const { error: checklistError } = await supabase
        .from("job_checklist_items")
        .insert(checklistPayload);
      if (checklistError) throw checklistError;
    }

    return data;
  },

  // Edição de um trabalho já existente (campos + reatribuição de funcionários)
  update: async (
    id: string,
    job: {
      title?: string;
      department?: string;
      description?: string;
      dueDate?: string;
      maxHours?: number | null;
      assigneeIds?: string[];
      nonStandard?: boolean;
    },
  ) => {
    const payload: any = {};
    if (job.title !== undefined) payload.title = job.title;
    if (job.department !== undefined)
      payload.department = job.department;
    if (job.description !== undefined)
      payload.description = job.description;
    if (job.dueDate !== undefined)
      payload.due_date = job.dueDate;
    if (job.maxHours !== undefined)
      payload.max_hours = job.maxHours;
    if (job.nonStandard !== undefined)
      payload.non_standard = job.nonStandard;

    if (Object.keys(payload).length > 0) {
      const { error } = await supabase
        .from("jobs")
        .update(payload)
        .eq("id", id);
      if (error) throw error;
    }

    if (job.assigneeIds !== undefined) {
      const { error: delError } = await supabase
        .from("job_assignees")
        .delete()
        .eq("job_id", id);
      if (delError) throw delError;

      if (job.assigneeIds.length > 0) {
        const insertPayload = job.assigneeIds.map((userId) => ({
          job_id: id,
          user_id: userId,
        }));
        const { error: insError } = await supabase
          .from("job_assignees")
          .insert(insertPayload);
        if (insError) throw insError;
      }
    }
  },

  // Marca/desmarca uma fase, gravando quando e por quem
  toggleStage: async (
    jobId: string,
    stageKey: string,
    checked: boolean,
    userId?: string,
  ) => {
    const label = CHECKLIST_LABELS[stageKey];
    if (!label)
      throw new Error(`Fase desconhecida: ${stageKey}`);

    const { error } = await supabase
      .from("job_checklist_items")
      .upsert(
        {
          job_id: jobId,
          item_key: stageKey,
          label,
          checked,
          checked_at: checked ? new Date().toISOString() : null,
          checked_by: checked ? (userId ?? null) : null,
        },
        { onConflict: "job_id,item_key" },
      );
    if (error) throw error;
  },

  complete: async (
    id: string,
    report: {
      wentWell: string;
      wentWrong: string;
      conclusion: string;
      delayReason?: string;
    },
  ) => {
    // Fases exigidas pelo departamento deste trabalho
    const { data: jobRow, error: jobError } = await supabase
      .from("jobs")
      .select("department")
      .eq("id", id)
      .single();
    if (jobError) throw jobError;

    const required = getChecklistKeys(jobRow?.department);

    if (required.length > 0) {
      const { data: rows, error: rowsError } = await supabase
        .from("job_checklist_items")
        .select("item_key, checked")
        .eq("job_id", id);
      if (rowsError) throw rowsError;

      const done = new Set(
        (rows ?? [])
          .filter((r: any) => r.checked)
          .map((r: any) => r.item_key),
      );
      if (!required.every((key) => done.has(key))) {
        throw new Error("Há fases por concluir.");
      }
    }

    const { error } = await supabase
      .from("jobs")
      .update({
        status: "concluido",
        completed_at: new Date().toISOString(),
        report_went_well: report.wentWell,
        report_went_wrong: report.wentWrong,
        report_conclusion: report.conclusion,
        report_delay_reason: report.delayReason || null,
      })
      .eq("id", id);
    if (error) throw error;
  },

  // Finalização rápida (cargo produção): conclui sem relatório nem verificação de fases
  finish: async (id: string) => {
    const { error } = await supabase
      .from("jobs")
      .update({
        status: "concluido",
        completed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "em_curso");
    if (error) throw error;
  },

  // Soft delete: o trabalho fica na base de dados, só deixa de aparecer
  delete: async (id: string) => {
    const { error } = await supabase
      .from("jobs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
  },

  // Igual ao delete (mantido para páginas que usem este nome)
  deleteJob: async (jobId: string) => {
    const { error } = await supabase
      .from("jobs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", jobId);
    if (error) throw error;
    return { success: true };
  },
};

// ==================== CÁLCULO DE HORAS ====================

// Pausas de lanche (minutos desde a meia-noite) que não contam
const PAUSAS_LANCHE: [number, number][] = [
  [10 * 60 + 30, 10 * 60 + 40], // 10:30–10:40
  [16 * 60, 16 * 60 + 10], // 16:00–16:10
];

function toMin(t?: string | null): number | null {
  if (!t) return null;
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}

// Horas líquidas (sem pausas de lanche nem almoço), arredondadas a 2 casas.
// Usado SÓ ao gravar um registo.
function netHours(
  inicio?: string | null,
  fim?: string | null,
  almocoMin?: number | null,
): number | null {
  const a = toMin(inicio);
  const b = toMin(fim);
  if (a === null || b === null || b <= a) return null;
  const pausas = PAUSAS_LANCHE.reduce(
    (acc, [p1, p2]) =>
      acc + Math.max(0, Math.min(b, p2) - Math.max(a, p1)),
    0,
  );
  const mins = Math.max(0, b - a - pausas - (almocoMin ?? 0));
  return Math.round((mins / 60) * 100) / 100;
}

// Leitura de horas de uma linha: usa o valor guardado; se não houver
// (registos antigos / Wintouch), mantém o cálculo antigo (bruto)
function rowHours(r: any): number {
  if (r.horas_liquidas != null) return Number(r.horas_liquidas);
  const a = toMin(r.hora_inicio);
  const b = toMin(r.hora_fim);
  if (a === null || b === null) return 0;
  return Math.max(0, (b - a) / 60);
}

// ==================== PRODUCTION TASKS API ====================
// getAll() devolve uma linha por ATRIBUIÇÃO (assignee), já com os dados
// do registo "pai" juntos.
export const productionTasksAPI = {
  getAll: async (from?: string, to?: string) => {
    const buildQuery = () => {
      let q = supabase
        .from("production_task_assignees")
        .select(
          `
    id, task_id, user_id, hora_inicio, hora_fim, almoco_minutos, horas_liquidas,
    wintouch_custo, wintouch_nome,
    users ( nome ),
    production_tasks!inner (
      tipo, job_id, titulo, descricao, cliente_obra, local, data, created_by, origem_wintouch,
      jobs ( title, reference )
    )
  `,
        )
        .is("deleted_at", null);
      if (from) q = q.gte("production_tasks.data", from);
      if (to) q = q.lte("production_tasks.data", to);
      return q.order("data", {
        referencedTable: "production_tasks",
        ascending: false,
      });
    };

    // O Supabase devolve no máximo 1000 linhas por pedido: pagina até acabar
    const PAGE = 1000;
    const all: any[] = [];
    for (let inicio = 0; ; inicio += PAGE) {
      const { data, error } = await buildQuery().range(
        inicio,
        inicio + PAGE - 1,
      );
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }

    return all.map((row: any) => ({
      id: row.id,
      task_id: row.task_id,
      user_id: row.user_id,
      hora_inicio: row.hora_inicio,
      hora_fim: row.hora_fim,
      almoco_minutos: row.almoco_minutos,
      horas_liquidas: row.horas_liquidas,
      wintouch_custo: row.wintouch_custo,
      wintouch_nome: row.wintouch_nome,
      users: row.users,
      tipo: row.production_tasks?.tipo,
      job_id: row.production_tasks?.job_id,
      titulo:
        row.production_tasks?.titulo ||
        row.production_tasks?.jobs?.title ||
        "(sem título)",
      trabalho: row.production_tasks?.jobs?.title || null,
      codigo_trabalho:
        row.production_tasks?.jobs?.reference || null,
      descricao: row.production_tasks?.descricao ?? "",
      cliente_obra: row.production_tasks?.cliente_obra,
      local: row.production_tasks?.local,
      data: row.production_tasks?.data,
      created_by: row.production_tasks?.created_by,
      origem_wintouch: row.production_tasks?.origem_wintouch,
    }));
  },

  create: async (task: {
    jobId?: string | null;
    titulo: string;
    descricao?: string;
    clienteObra?: string;
    local?: string;
    data: string;
    createdBy: string;
    assigneeIds: string[];
    horaInicio?: string;
    horaFim?: string;
    almocoMinutos?: number;
  }) => {
    const { data: created, error } = await supabase
      .from("production_tasks")
      .insert([
        {
          tipo: task.jobId ? "producao" : "manutencao",
          job_id: task.jobId || null,
          titulo: task.titulo || null,
          descricao: task.descricao?.trim() || null,
          cliente_obra: task.clienteObra || null,
          local: task.local || null,
          data: task.data,
          created_by: task.createdBy,
        },
      ])
      .select()
      .single();
    if (error) throw error;

    if (task.assigneeIds.length > 0) {
      const payload = task.assigneeIds.map((userId) => ({
        task_id: created.id,
        user_id: userId,
        hora_inicio: task.horaInicio || null,
        hora_fim: task.horaFim || null,
        almoco_minutos: task.almocoMinutos ?? null,
        horas_liquidas: netHours(
          task.horaInicio,
          task.horaFim,
          task.almocoMinutos,
        ),
        status: "concluido",
      }));
      const { error: assigneesError } = await supabase
        .from("production_task_assignees")
        .insert(payload);
      if (assigneesError) throw assigneesError;
    }
    return created;
  },

  // Atualiza o registo "pai" (título, trabalho, data)
  updateTask: async (
    taskId: string,
    data: {
      titulo?: string;
      descricao?: string;
      jobId?: string | null;
      data?: string;
    },
  ) => {
    const payload: any = {};
    if (data.titulo !== undefined)
      payload.titulo = data.titulo || null;
    if (data.descricao !== undefined)
      payload.descricao = data.descricao.trim() || null;
    if (data.jobId !== undefined)
      payload.job_id = data.jobId || null;
    if (data.data !== undefined) payload.data = data.data;

    const { error } = await supabase
      .from("production_tasks")
      .update(payload)
      .eq("id", taskId);
    if (error) throw error;
  },

  // Atualiza horas e almoço da atribuição e recalcula as horas líquidas
  updateAssignee: async (
    assigneeId: string,
    data: {
      horaInicio?: string;
      horaFim?: string;
      almocoMinutos?: number;
    },
  ) => {
    const payload: any = {};
    if (data.horaInicio !== undefined)
      payload.hora_inicio = data.horaInicio;
    if (data.horaFim !== undefined)
      payload.hora_fim = data.horaFim;
    if (data.almocoMinutos !== undefined)
      payload.almoco_minutos = data.almocoMinutos;
    if (
      data.horaInicio !== undefined &&
      data.horaFim !== undefined
    ) {
      payload.horas_liquidas = netHours(
        data.horaInicio,
        data.horaFim,
        data.almocoMinutos,
      );
    }

    const { error } = await supabase
      .from("production_task_assignees")
      .update(payload)
      .eq("id", assigneeId);
    if (error) throw error;
  },

  deleteAssignee: async (assigneeId: string) => {
    const { error } = await supabase
      .from("production_task_assignees")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", assigneeId);
    if (error) throw error;
  },

  deleteTask: async (taskId: string) => {
    const { data, error } = await supabase
      .from("production_task_assignees")
      .update({ deleted_at: new Date().toISOString() })
      .eq("task_id", taskId)
      .is("deleted_at", null)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0)
      throw new Error(
        "Nada foi apagado (sem permissão ou já apagado).",
      );
  },
};

// Horas consumidas por um trabalho: soma das horas de todas as atribuições
// ligadas a ele. Só lê o valor guardado (ou o cálculo antigo se não houver).
export function calcJobHoursConsumed(
  job: { id: string },
  allAssignees: any[],
): number {
  return allAssignees
    .filter(
      (t: any) =>
        t.job_id === job.id && t.hora_inicio && t.hora_fim,
    )
    .reduce((sum: number, t: any) => sum + rowHours(t), 0);
}

// ==================== CONTABILIDADE ====================

export const accountingAPI = {
  // Custo de peças: soma de levantamentos de stock atribuídos a este job
  getPartsForJob: async (jobId: string) => {
    const { data, error } = await supabase
      .from("stock_movements")
      .select("*, stock_items ( nome, preco_unitario )")
      .eq("job_id", jobId)
      .eq("tipo", "levantamento");
    if (error) throw error;
    return (data || []).map((m: any) => ({
      id: m.id,
      item_nome: m.stock_items?.nome || "Artigo removido",
      quantidade: m.quantidade,
      preco_unitario: m.stock_items?.preco_unitario || 0,
      subtotal:
        (m.stock_items?.preco_unitario || 0) * m.quantidade,
      data: m.data,
    }));
  },

  // Linhas de horas: atribuições de produção ligadas a este job + a taxa gravada (se existir)
  getHourLinesForJob: async (jobId: string) => {
    const { data, error } = await supabase
      .from("production_task_assignees")
      .select(
        `
      id, user_id, hora_inicio, hora_fim, horas_liquidas,
      users ( nome ),
      production_tasks!inner ( job_id, data ),
      job_hour_rates ( rate_per_hour )
    `,
      )
      .eq("production_tasks.job_id", jobId)
      .not("hora_inicio", "is", null)
      .not("hora_fim", "is", null);
    if (error) throw error;

    return (data || []).map((r: any) => {
      const hours = rowHours(r);
      const rateRaw = r.job_hour_rates;
      const rate =
        Number(
          Array.isArray(rateRaw)
            ? rateRaw[0]?.rate_per_hour
            : rateRaw?.rate_per_hour,
        ) || 0;
      return {
        id: r.id,
        user_nome: r.users?.nome || "-",
        data: r.production_tasks?.data,
        hours,
        rate,
        subtotal: hours * rate,
      };
    });
  },

  saveHourRate: async (
    taskAssigneeId: string,
    ratePerHour: number,
  ) => {
    const { error } = await supabase
      .from("job_hour_rates")
      .upsert(
        {
          task_assignee_id: taskAssigneeId,
          rate_per_hour: ratePerHour,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "task_assignee_id" },
      );
    if (error) throw error;
  },

  getExtraCosts: async (jobId: string) => {
    const { data, error } = await supabase
      .from("job_extra_costs")
      .select("*")
      .eq("job_id", jobId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data || [];
  },

  addExtraCost: async (
    jobId: string,
    descricao: string,
    categoria: string,
    valor: number,
  ) => {
    const { error } = await supabase
      .from("job_extra_costs")
      .insert([
        {
          job_id: jobId,
          descricao,
          categoria: categoria || null,
          valor,
        },
      ]);
    if (error) throw error;
  },

  deleteExtraCost: async (id: string) => {
    const { error } = await supabase
      .from("job_extra_costs")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

// Consulta pública por código de rastreio — não depende de sessão/login
export const trackingAPI = {
  getByCode: async (code: string) => {
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 8) return null;

    const { data, error } = await supabase
      .from("jobs")
      .select(
        `
        title, status, due_date, completed_at, tracking_code,
        job_checklist_items ( item_key, label, checked, checked_at )
      `,
      )
      .eq("tracking_code", digits)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const order = JOB_CHECKLIST_ITEMS.map((i) => i.key);
    return {
      ...data,
      checklist: (data.job_checklist_items || []).sort(
        (a: any, b: any) =>
          order.indexOf(a.item_key) - order.indexOf(b.item_key),
      ),
    };
  },
};

// Adiciona este objeto exportado
export const wintouchAPI = {
  // Ler stock real
  getStock: async (token: string) => {
    const response = await fetch(
      `${WINTOUCH_BASE_URL}/inventories`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-current-enterprise": WINTOUCH_ENTERPRISE,
          Accept: "application/json",
        },
      },
    );
    return response.json();
  },
};

// ==================== PLANEAMENTOS (TEMAS POR TRABALHO) ====================
// Um tema pertence a UM trabalho; um trabalho pode ter VÁRIOS temas.

export type ScheduleStatusFilter = "em_curso" | "concluido" | "todos";

export type ScheduleFilters = {
  status?: ScheduleStatusFilter; // estado do TRABALHO
  search?: string;
  referenceType?: string;
  referenceYear?: string;
  referenceNumber?: string;
};

// Coluna do CLIENTE na tabela jobs (ex.: "client_name", "cliente"). Deixa null se não existir.
export const JOB_CLIENT_COLUMN: string | null = null;

const SCHEDULE_SELECT = `
  id, job_id, titulo, created_at,
  job:jobs!inner ( id, title, description, reference, tracking_code, department, status${
    JOB_CLIENT_COLUMN ? `, ${JOB_CLIENT_COLUMN}` : ""
  } )
`;

const scheduleError = (error: any) =>
  error?.code === "23505"
    ? new Error("Já existe um tema com esse nome neste trabalho.")
    : error;

export const schedulesAPI = {
  async getPage(
    page: number,
    size: number,
    f: ScheduleFilters = {},
  ) {
    let q = supabase
      .from("schedules")
      .select(SCHEDULE_SELECT, { count: "exact" })
      .is("deleted_at", null)
      .is("job.deleted_at", null);

    if (f.status && f.status !== "todos")
      q = q.eq("job.status", f.status);
    if (f.referenceType)
      q = q.eq("job.wintouch_tipo", f.referenceType);
    if (f.referenceYear)
      q = q.eq("job.wintouch_serie", f.referenceYear);
    if (f.referenceNumber)
      q = q.eq("job.wintouch_numdoc", f.referenceNumber.trim());

    // Pesquisa livre: referência (PROD_2026_123 ou PROD-2026-123), cliente,
    // nome/descrição do trabalho, rastreio, ou nome do tema
    const termo = (f.search ?? "")
      .replace(/[,()%*\\]/g, " ")
      .trim();
    if (termo) {
      const like = `%${termo}%`;
      const likeRef = `%${termo.replace(/[_\s/]+/g, "-")}%`;
      const jobConds = [
        `title.ilike.${like}`,
        `description.ilike.${like}`,
        `reference.ilike.${like}`,
        `reference.ilike.${likeRef}`,
        `tracking_code.ilike.${like}`,
      ];
      if (JOB_CLIENT_COLUMN)
        jobConds.push(`${JOB_CLIENT_COLUMN}.ilike.${like}`);

      let jq = supabase
        .from("jobs")
        .select("id")
        .is("deleted_at", null)
        .or(jobConds.join(","));
      if (f.status && f.status !== "todos")
        jq = jq.eq("status", f.status);
      const { data: jobsFound, error: jobsError } =
        await jq.limit(1000);
      if (jobsError) throw jobsError;

      const ids = (jobsFound ?? []).map((j: any) => j.id);
      const jobPart = ids.length
        ? `job_id.in.(${ids.join(",")}),`
        : "";
      q = q.or(`${jobPart}titulo.ilike.${like}`);
    }

    const from = (page - 1) * size;
    const { data, count, error } = await q
      .order("job_id")
      .order("titulo")
      .range(from, from + size - 1);
    if (error) throw error;
    return { schedules: data ?? [], total: count ?? 0 };
  },

  // Vários temas de uma vez para o mesmo trabalho
  async create(p: { jobId: string; temas: string[] }) {
    const { error } = await supabase
      .from("schedules")
      .insert(p.temas.map((titulo) => ({ job_id: p.jobId, titulo })));
    if (error) throw scheduleError(error);
  },

  async update(id: string, p: { jobId: string; titulo: string }) {
    const { error } = await supabase
      .from("schedules")
      .update({ job_id: p.jobId, titulo: p.titulo })
      .eq("id", id);
    if (error) throw scheduleError(error);
  },

  // Soft delete
  async delete(id: string) {
    const { error } = await supabase
      .from("schedules")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
  },

  // Para a MyActivityPage: todos os temas de trabalhos em curso
  async getForPicker() {
    const { data, error } = await supabase
      .from("schedules")
      .select(SCHEDULE_SELECT)
      .is("deleted_at", null)
      .is("job.deleted_at", null)
      .eq("job.status", "em_curso")
      .order("titulo")
      .limit(1000);
    if (error) throw error;
    return data ?? [];
  },
};
// src/app/api.ts - adiciona ao final do ficheiro existente

export interface ServiceReport {
  id: string;
  job_id: string | null;
  service_number: string;
  report_date: string;
  service_type: 'avaria' | 'preventiva' | 'garantia';
  client_name: string;
  start_date: string;
  end_date: string;
  expenses_text: string;
  anomalies: string;
  work_performed: string;
  observations: string;
  document_name: string | null;
  document_url: string | null;
  document_path: string | null;
  /** Ids dos utilizadores que foram à assistência (coluna technician_ids). */
  technician_ids?: string[] | null;
  /** Ficheiros anexados (tabela service_report_documents). Pode vir vazio se a migração 003 ainda não foi executada. */
  documents?: ServiceDocument[];
  status: 'terminado' | 'por_terminar';
  created_at: string;
  updated_at: string;
  days: ServiceDay[];
  job?: any;
}

export interface ServiceDocument {
  id: string;
  report_id: string;
  name: string;
  path: string;
  url: string;
  size: number | null;
  created_at: string;
}

const AT_SELECT_BASE = `
  *,
  days:service_days(*),
  job:jobs(*)
`;
const AT_SELECT_FULL = `${AT_SELECT_BASE}, documents:service_report_documents(*)`;

// A migração 003 pode ainda não ter sido executada: nesse caso a app continua a funcionar sem os ficheiros múltiplos.
const isMissingNewSchema = (error: any) =>
  /service_report_documents|technician_ids|relationship|schema cache/i.test(
    `${error?.message ?? ''} ${error?.details ?? ''} ${error?.hint ?? ''}`
  );

function sortDocuments<T extends { documents?: ServiceDocument[] }>(rows: T[]): T[] {
  rows.forEach(r => {
    if (Array.isArray(r.documents)) {
      r.documents.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    }
  });
  return rows;
}

export interface ServiceDay {
  id: string;
  report_id: string;
  day_date: string;
  travel_hours: number;
  presence_hours: number;
  kms: number;
  accommodation: string;
  materials: string;
}

export const serviceReportsAPI = {
  async getAll(): Promise<ServiceReport[]> {
    const run = (cols: string) =>
      supabase.from('service_reports').select(cols).order('created_at', { ascending: false });
    let { data, error } = await run(AT_SELECT_FULL);
    if (error && isMissingNewSchema(error)) ({ data, error } = await run(AT_SELECT_BASE));

    if (error) throw error;
    return sortDocuments((data as any[]) || []);
  },

  async getPage(
    page: number,
    pageSize: number,
    filters?: {
      search?: string;
      status?: 'terminado' | 'por_terminar' | 'todos';
      serviceType?: 'avaria' | 'preventiva' | 'garantia' | 'todos';
      jobId?: string;
      technicianId?: string;
      /** Assistências cujo período toca o intervalo [dateFrom, dateTo] (AAAA-MM-DD). */
      dateFrom?: string;
      dateTo?: string;
      withDocuments?: boolean;
    }
  ) {
    const build = (cols: string) => {
    let query = supabase
      .from('service_reports')
      .select(cols, { count: 'exact' });

    if (filters?.search) {
      const search = filters.search.replace(/[,()%*\\]/g, ' ').trim();
      if (search) {
        query = query.or(
          `service_number.ilike.%${search}%,client_name.ilike.%${search}%,observations.ilike.%${search}%`
        );
      }
    }

    if (filters?.status && filters.status !== 'todos') {
      query = query.eq('status', filters.status);
    }

    if (filters?.serviceType && filters.serviceType !== 'todos') {
      query = query.eq('service_type', filters.serviceType);
    }

    if (filters?.jobId) {
      query = query.eq('job_id', filters.jobId);
    }

    if (filters?.technicianId) {
      query = query.contains('technician_ids', [filters.technicianId]);
    }

    if (filters?.dateFrom) {
      query = query.gte('end_date', filters.dateFrom);
    }

    if (filters?.dateTo) {
      query = query.lte('start_date', filters.dateTo);
    }

    return query
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    };

    let { data, error, count } = await build(AT_SELECT_FULL);
    if (error && isMissingNewSchema(error) && !filters?.technicianId) {
      ({ data, error, count } = await build(AT_SELECT_BASE));
    }

    if (error) throw error;

    return {
      reports: sortDocuments(((data as any[]) || []) as ServiceReport[]),
      total: count || 0
    };
  },

  async getById(id: string): Promise<ServiceReport | null> {
    const run = (cols: string) =>
      supabase.from('service_reports').select(cols).eq('id', id).single();
    let { data, error } = await run(AT_SELECT_FULL);
    if (error && isMissingNewSchema(error)) ({ data, error } = await run(AT_SELECT_BASE));

    if (error) throw error;
    return data ? sortDocuments([data as any])[0] : null;
  },

  async create(report: {
    jobId?: string;
    clientName: string;
    startDate: string;
    endDate: string;
    expensesText: string;
    serviceType: 'avaria' | 'preventiva' | 'garantia';
    reportDate: string;
    anomalies: string;
    workPerformed: string;
    observations: string;
    status: 'terminado' | 'por_terminar';
    /** Ids dos utilizadores que foram à assistência */
    technicianIds?: string[];
    days: Array<{
      dayDate: string;
      travelHours: number;
      presenceHours: number;
      kms: number;
      accommodation: string;
      materials: string;
    }>;
    /** Um ou vários ficheiros */
    documents?: File[];
    document?: File | null;
  }): Promise<ServiceReport> {
    // Gera número do relatório (formato: AT-YYYY-NNN) a partir do maior número já usado nesse ano
    const year = new Date(report.reportDate).getFullYear();
    const prefix = `AT-${year}-`;
    const nextNumber = async (skip: number) => {
      const { data } = await supabase
        .from('service_reports')
        .select('service_number')
        .like('service_number', `${prefix}%`);
      const max = (data || []).reduce((m: number, row: any) => {
        const n = parseInt(String(row.service_number).slice(prefix.length), 10);
        return Number.isFinite(n) && n > m ? n : m;
      }, 0);
      return `${prefix}${String(max + 1 + skip).padStart(3, '0')}`;
    };

    const insertPayload: Record<string, unknown> = {
      job_id: report.jobId || null,
      service_number: '',
      report_date: report.reportDate,
      client_name: report.clientName.trim(),
      start_date: report.startDate,
      end_date: report.endDate,
      expenses_text: report.expensesText.trim(),
      service_type: report.serviceType,
      anomalies: report.anomalies,
      work_performed: report.workPerformed,
      observations: report.observations,
      status: report.status
    };
    if (report.technicianIds && report.technicianIds.length > 0) {
      insertPayload.technician_ids = report.technicianIds;
    }

    let reportData: any = null;
    let reportError: any = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      insertPayload.service_number = await nextNumber(attempt);
      ({ data: reportData, error: reportError } = await supabase
        .from('service_reports')
        .insert(insertPayload)
        .select()
        .single());
      // 23505 = número já usado (alguém gravou ao mesmo tempo): tenta o seguinte
      if (!reportError || reportError.code !== '23505') break;
    }

    if (reportError) throw reportError;

    const newFiles = [...(report.documents ?? []), ...(report.document ? [report.document] : [])];
    for (const file of newFiles) {
      await this.uploadDocument(reportData.id, file);
    }

    // Insere os dias
    if (report.days.length > 0) {
      const { error: daysError } = await supabase
        .from('service_days')
        .insert(
          report.days.map(day => ({
            report_id: reportData.id,
            day_date: day.dayDate,
            travel_hours: day.travelHours,
            presence_hours: day.presenceHours,
            kms: day.kms,
            accommodation: day.accommodation,
            materials: day.materials
          }))
        );

      if (daysError) {
        // Não deixa uma assistência a meio (sem datas): desfaz o registo
        try {
          await this.delete(reportData.id);
        } catch (cleanupError) {
          console.error('Não foi possível desfazer o registo incompleto:', cleanupError);
        }
        throw daysError;
      }
    }

    return await this.getById(reportData.id) as ServiceReport;
  },

  async update(
    id: string,
    updates: {
      jobId?: string | null;
      serviceType?: 'avaria' | 'preventiva' | 'garantia';
      reportDate?: string;
      clientName?: string;
      startDate?: string;
      endDate?: string;
      expensesText?: string;
      anomalies?: string;
      workPerformed?: string;
      observations?: string;
      status?: 'terminado' | 'por_terminar';
      technicianIds?: string[];
      /** Ficheiros novos a acrescentar (os que já existem ficam, a não ser que sejam removidos) */
      documents?: File[];
      /** Ids de ficheiros existentes a remover ("legacy" = o ficheiro antigo guardado na própria assistência) */
      removeDocumentIds?: string[];
      document?: File | null;
      removeDocument?: boolean;
      days?: Array<{
        id?: string;
        dayDate: string;
        travelHours: number;
        presenceHours: number;
        kms: number;
        accommodation: string;
        materials: string;
      }>;
    }
  ): Promise<ServiceReport> {
    const payload: Record<string, unknown> = {};
    if (updates.jobId !== undefined) payload.job_id = updates.jobId || null;
    if (updates.serviceType !== undefined) payload.service_type = updates.serviceType;
    if (updates.reportDate !== undefined) payload.report_date = updates.reportDate;
    if (updates.clientName !== undefined) payload.client_name = updates.clientName.trim();
    if (updates.startDate !== undefined) payload.start_date = updates.startDate;
    if (updates.endDate !== undefined) payload.end_date = updates.endDate;
    if (updates.expensesText !== undefined) payload.expenses_text = updates.expensesText.trim();
    if (updates.anomalies !== undefined) payload.anomalies = updates.anomalies;
    if (updates.workPerformed !== undefined) payload.work_performed = updates.workPerformed;
    if (updates.observations !== undefined) payload.observations = updates.observations;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.technicianIds !== undefined) payload.technician_ids = updates.technicianIds;

    let { error: reportError } = await supabase
      .from('service_reports')
      .update(payload)
      .eq('id', id);

    // Migração 003 ainda não executada: guarda o resto e avisa na consola
    if (reportError && 'technician_ids' in payload && isMissingNewSchema(reportError)) {
      console.warn('Coluna technician_ids em falta — execute a migração 003 no Supabase.');
      delete payload.technician_ids;
      ({ error: reportError } = await supabase
        .from('service_reports')
        .update(payload)
        .eq('id', id));
    }

    if (reportError) throw reportError;

    if (updates.removeDocument) {
      await this.removeDocument(id);
    }
    if (updates.removeDocumentIds && updates.removeDocumentIds.length > 0) {
      await this.removeDocumentsByIds(id, updates.removeDocumentIds);
    }
    // "document" (um só) mantém o comportamento antigo: substitui o que lá estava
    if (updates.document) {
      await this.removeDocument(id);
    }
    const addFiles = [...(updates.documents ?? []), ...(updates.document ? [updates.document] : [])];
    for (const file of addFiles) {
      await this.uploadDocument(id, file);
    }

    // Atualiza os dias se fornecidos
    if (updates.days) {
      // Remove dias existentes
      await supabase
        .from('service_days')
        .delete()
        .eq('report_id', id);

      // Insere novos dias
      if (updates.days.length > 0) {
        const { error: daysError } = await supabase
          .from('service_days')
          .insert(
            updates.days.map(day => ({
              report_id: id,
              day_date: day.dayDate,
              travel_hours: day.travelHours,
              presence_hours: day.presenceHours,
              kms: day.kms,
              accommodation: day.accommodation,
              materials: day.materials
            }))
          );

        if (daysError) throw daysError;
      }
    }

    return await this.getById(id) as ServiceReport;
  },

  async delete(id: string): Promise<void> {
    await this.removeDocument(id);
    const { error } = await supabase
      .from('service_reports')
      .delete()
      .eq('id', id);

    if (error) throw error;
  },

  async uploadDocument(reportId: string, file: File): Promise<void> {
    const extension = file.name.includes('.')
      ? `.${file.name.split('.').pop()?.toLowerCase()}`
      : '';
    const safeName = file.name
      .replace(/\.[^/.]+$/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'documento';
    const path = `${reportId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}${extension}`;

    const { error: uploadError } = await supabase.storage
      .from('service-documents')
      .upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || undefined,
      });
    if (uploadError) throw uploadError;

    const { data: publicData } = supabase.storage
      .from('service-documents')
      .getPublicUrl(path);

    const { error: insertError } = await supabase
      .from('service_report_documents')
      .insert({
        report_id: reportId,
        name: file.name,
        path,
        url: publicData.publicUrl,
        size: file.size,
      });

    if (insertError) {
      if (!isMissingNewSchema(insertError)) {
        await supabase.storage.from('service-documents').remove([path]);
        throw insertError;
      }
      // Sem a tabela nova (migração 003 por executar): só cabe um ficheiro, no próprio registo
      console.warn('Tabela service_report_documents em falta — a guardar só um ficheiro. Execute a migração 003.');
    }

    await this.syncLegacyDocument(reportId, {
      name: file.name,
      path,
      url: publicData.publicUrl,
    }, !!insertError);
  },

  /** Mantém as colunas document_* (antigas) iguais ao primeiro ficheiro, para o que ainda as lê. */
  async syncLegacyDocument(
    reportId: string,
    fallback?: { name: string; path: string; url: string },
    force = false
  ): Promise<void> {
    let first: { name: string; path: string; url: string } | null = null;
    if (!force) {
      const { data, error } = await supabase
        .from('service_report_documents')
        .select('name,path,url,created_at')
        .eq('report_id', reportId)
        .order('created_at', { ascending: true })
        .limit(1);
      if (!error && data && data.length > 0) first = data[0];
      else if (error && !isMissingNewSchema(error)) throw error;
    } else {
      first = fallback ?? null;
    }

    const { error: updateError } = await supabase
      .from('service_reports')
      .update({
        document_name: first?.name ?? null,
        document_path: first?.path ?? null,
        document_url: first?.url ?? null,
      })
      .eq('id', reportId);
    if (updateError) throw updateError;
  },

  async removeDocumentsByIds(reportId: string, ids: string[]): Promise<void> {
    const realIds = ids.filter(x => x !== 'legacy');

    if (realIds.length > 0) {
      const { data: rows, error } = await supabase
        .from('service_report_documents')
        .select('id,path')
        .eq('report_id', reportId)
        .in('id', realIds);
      if (error) throw error;

      const paths = (rows ?? []).map(r => r.path).filter(Boolean);
      if (paths.length > 0) {
        const { error: storageError } = await supabase.storage
          .from('service-documents')
          .remove(paths);
        if (storageError) throw storageError;
      }
      const { error: delError } = await supabase
        .from('service_report_documents')
        .delete()
        .eq('report_id', reportId)
        .in('id', realIds);
      if (delError) throw delError;
    }

    if (ids.includes('legacy')) {
      const { data } = await supabase
        .from('service_reports')
        .select('document_path')
        .eq('id', reportId)
        .maybeSingle();
      if (data?.document_path) {
        await supabase.storage.from('service-documents').remove([data.document_path]);
      }
      await supabase
        .from('service_reports')
        .update({ document_name: null, document_path: null, document_url: null })
        .eq('id', reportId);
      return;
    }

    await this.syncLegacyDocument(reportId);
  },

  /** Remove TODOS os ficheiros da assistência. */
  async removeDocument(reportId: string): Promise<void> {
    const paths: string[] = [];

    const { data: rows, error: rowsError } = await supabase
      .from('service_report_documents')
      .select('path')
      .eq('report_id', reportId);
    if (rowsError && !isMissingNewSchema(rowsError)) throw rowsError;
    (rows ?? []).forEach(r => r.path && paths.push(r.path));

    const { data, error } = await supabase
      .from('service_reports')
      .select('document_path')
      .eq('id', reportId)
      .maybeSingle();
    if (error) throw error;
    if (data?.document_path && !paths.includes(data.document_path)) paths.push(data.document_path);

    if (paths.length > 0) {
      const { error: storageError } = await supabase.storage
        .from('service-documents')
        .remove(paths);
      if (storageError) throw storageError;
    }

    if (!rowsError) {
      const { error: delError } = await supabase
        .from('service_report_documents')
        .delete()
        .eq('report_id', reportId);
      if (delError) throw delError;
    }

    const { error: clearError } = await supabase
      .from('service_reports')
      .update({
        document_name: null,
        document_path: null,
        document_url: null,
      })
      .eq('id', reportId);
    if (clearError) throw clearError;
  }
};
