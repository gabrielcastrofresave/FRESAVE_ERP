import { Hono } from "npm:hono@4";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "npm:@supabase/supabase-js@2";

const app = new Hono();

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Authorization", "Content-Type", "X-App-Token", "apikey", "x-client-info"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  }),
);
app.use("*", logger(console.log));

// Tem de ser igual ao nome com que a função está publicada
const BASE = "/make-server-da342d80";

const BUCKET = "viaturas";
const MANAGE_ROLES = ["administrador", "escritorio"]; // quem cria/edita/apaga
const FILE_TYPES = ["livrete", "seguro", "inspecao", "folha_manutencao", "outro"];
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 dias

// Secret necessário: APP_TOKEN_SECRET (Edge Functions > Secrets)

const admin = () =>
  createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

// ---------- Token assinado (HMAC-SHA256) ----------

const enc = new TextEncoder();

const toB64url = (data: ArrayBuffer | Uint8Array) => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64url = (s: string) => {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
};

async function hmacKey() {
  const secret = Deno.env.get("APP_TOKEN_SECRET");
  if (!secret) throw new Error("APP_TOKEN_SECRET não está definido");
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signToken(userId: string) {
  const payload = { sub: userId, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS };
  const body = toB64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(body));
  return `${body}.${toB64url(sig)}`;
}

async function verifyToken(token: string | null): Promise<string | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(),
      fromB64url(sig),
      enc.encode(body),
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (!payload.sub || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload.sub as string;
  } catch {
    return null;
  }
}

// O token vai em X-App-Token (o Authorization fica para a anon key, exigida pelo gateway)
async function getCurrentUser(c: any) {
  const userId = await verifyToken(c.req.header("X-App-Token") ?? null);
  if (!userId) return null;

  const { data } = await admin()
    .from("users")
    .select("id, nome, role, ativo")
    .eq("id", userId)
    .maybeSingle();

  if (!data || data.ativo === false) return null;
  return data as { id: string; nome: string; role: string; ativo: boolean };
}

async function authorize(c: any, needManage: boolean) {
  const user = await getCurrentUser(c);
  if (!user) return { res: c.json({ error: "Não autenticado" }, 401) };
  if (needManage && !MANAGE_ROLES.includes(user.role)) {
    return { res: c.json({ error: "Sem permissão" }, 403) };
  }
  return { user };
}

// ---------- Mapeamento viatura (BD <-> app) ----------

const vehicleToApi = (v: any) => ({
  id: v.id,
  matricula: v.matricula,
  marca: v.marca,
  modelo: v.modelo,
  ano: v.ano,
  status: v.status,
  seguradora: v.seguradora,
  dataSeguro: v.data_seguro,
  dataInspecao: v.data_inspecao,
  especificacoes: v.especificacoes,
});

const FIELD_MAP: Record<string, string> = {
  matricula: "matricula",
  marca: "marca",
  modelo: "modelo",
  ano: "ano",
  status: "status",
  seguradora: "seguradora",
  dataSeguro: "data_seguro",
  dataInspecao: "data_inspecao",
  especificacoes: "especificacoes",
};

const vehicleFromApi = (d: any) => {
  const row: Record<string, any> = {};
  for (const [apiKey, col] of Object.entries(FIELD_MAP)) {
    if (d[apiKey] !== undefined) row[col] = d[apiKey] === "" ? null : d[apiKey];
  }
  return row;
};

// ---------- Rotas ----------

app.get(`${BASE}/health`, (c: any) => c.json({ status: "ok" }));

// ---------- Supabase Auth ----------
// As senhas ficam só no Authentication (encriptadas). A coluna users.senha
// só serve durante a passagem: é esvaziada quando o utilizador passa para o Auth.
// NADA aqui apaga utilizadores, nem em public.users nem em auth.users.

const AUTH_EMAIL_DOMAIN = "fresave.local";

const anonClient = () =>
  createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

const cleanEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();

// Email usado no Authentication: o real quando existe, senão um interno
function authEmailFor(user: any) {
  const real = cleanEmail(user.email);
  if (real && real.includes("@")) return real;
  const numero = String(user.numero ?? "").trim().replace(/[^a-zA-Z0-9._-]/g, "");
  return `${numero || user.id}@${AUTH_EMAIL_DOMAIN}`;
}

// Cria o utilizador no Authentication (se ainda não tiver) e guarda a ligação.
// Devolve o id do utilizador no Auth.
async function ensureAuthUser(user: any, password: string): Promise<string> {
  const sb = admin();
  if (user.auth_user_id) {
    const { data } = await sb.auth.admin.getUserById(user.auth_user_id);
    if (data?.user) return user.auth_user_id;
  }

  const meta = { nome: user.nome, numero: user.numero ?? null };
  const tentar = (email: string) =>
    sb.auth.admin.createUser({
      id: user.id, // tenta manter o mesmo id da tabela users
      email,
      password,
      email_confirm: true,
      user_metadata: meta,
    } as any);

  let { data, error } = await tentar(authEmailFor(user));
  if (error) {
    // Email já usado por outra conta no Auth: usa um email interno único
    ({ data, error } = await tentar(`${user.id}@${AUTH_EMAIL_DOMAIN}`));
  }
  if (error || !data?.user) {
    throw new Error(error?.message ?? "Falha a criar utilizador no Authentication");
  }

  const authId = data.user.id;
  const { error: upErr } = await sb
    .from("users")
    .update({ auth_user_id: authId, senha: null })
    .eq("id", user.id);
  if (upErr) throw upErr;
  return authId;
}

async function findUserByIdentifier(ident: string) {
  const sb = admin();
  let { data: user } = await sb.from("users").select("*").eq("numero", ident).maybeSingle();
  if (!user) {
    ({ data: user } = await sb
      .from("users")
      .select("*")
      .ilike("email", ident)
      .maybeSingle());
  }
  return user;
}

// ----- Login -----
app.post(`${BASE}/auth/login`, async (c: any) => {
  try {
    const body = await c.req.json();
    const ident = String(body.identifier ?? body.numero ?? "").trim();
    const senha = String(body.senha ?? "");
    if (!ident || !senha) return c.json({ error: "Credenciais em falta" }, 400);

    const user = await findUserByIdentifier(ident);
    if (!user) return c.json({ error: "Credenciais inválidas" }, 401);
    if (!user.ativo) return c.json({ error: "Utilizador inativo" }, 403);

    let authUser: any = null;
    if (user.auth_user_id) {
      const { data } = await admin().auth.admin.getUserById(user.auth_user_id);
      authUser = data?.user ?? null;
    }

    if (authUser) {
      // Já está no Authentication: a senha é validada pelo Supabase Auth
      const { error } = await anonClient().auth.signInWithPassword({
        email: authUser.email,
        password: senha,
      });
      if (error) return c.json({ error: "Credenciais inválidas" }, 401);
    } else {
      // Ainda não passou: valida pela coluna antiga e passa-o agora para o Auth
      if (!user.senha || user.senha !== senha) {
        return c.json({ error: "Credenciais inválidas" }, 401);
      }
      try {
        await ensureAuthUser(user, senha);
      } catch (e) {
        console.error("Falha a passar utilizador para o Auth no login:", e);
        // não impede o login: tenta de novo da próxima vez
      }
    }

    const token = await signToken(user.id);
    const { senha: _omit, ...safeUser } = user; // nunca devolver a senha
    return c.json({ token, user: safeUser });
  } catch (error) {
    console.error("Erro no login:", error);
    return c.json({ error: "Falha no login" }, 500);
  }
});

// ----- Utilizadores (criar / mudar senha / passar todos para o Auth) -----
app.post(`${BASE}/users`, async (c: any) => {
  try {
    const me = await getCurrentUser(c);
    if (!me) return c.json({ error: "Não autenticado" }, 401);
    if (me.role !== "administrador") return c.json({ error: "Sem permissão" }, 403);

    const b = await c.req.json();
    const senha = String(b.senha ?? "");
    if (!b.nome || !senha) return c.json({ error: "Nome e senha são obrigatórios" }, 400);

    const { data: user, error } = await admin()
      .from("users")
      .insert({
        nome: b.nome,
        email: cleanEmail(b.email) || null,
        numero: b.numero || null,
        role: b.role,
        nome_contabilidade: b.nome_contabilidade || null,
        ativo: true,
        senha, // fica só até o Auth ser criado (logo a seguir)
      })
      .select()
      .single();
    if (error) return c.json({ error: error.message }, 400);

    try {
      await ensureAuthUser(user, senha);
    } catch (e) {
      // O utilizador fica criado; passa para o Auth no primeiro login
      console.error("Utilizador criado mas sem Auth ainda:", e);
    }

    const { senha: _omit, ...safeUser } = user;
    return c.json({ user: safeUser }, 201);
  } catch (error) {
    console.error("Erro a criar utilizador:", error);
    return c.json({ error: "Falha a criar utilizador" }, 500);
  }
});

app.put(`${BASE}/users/:id/password`, async (c: any) => {
  try {
    const me = await getCurrentUser(c);
    if (!me) return c.json({ error: "Não autenticado" }, 401);
    const id = c.req.param("id");
    if (me.role !== "administrador" && me.id !== id) {
      return c.json({ error: "Sem permissão" }, 403);
    }

    const senha = String((await c.req.json()).senha ?? "");
    if (senha.length < 6) return c.json({ error: "A senha tem de ter pelo menos 6 caracteres" }, 400);

    const sb = admin();
    const { data: user } = await sb.from("users").select("*").eq("id", id).maybeSingle();
    if (!user) return c.json({ error: "Utilizador não encontrado" }, 404);

    let feito = false;
    if (user.auth_user_id) {
      const { data } = await sb.auth.admin.getUserById(user.auth_user_id);
      if (data?.user) {
        const { error } = await sb.auth.admin.updateUserById(user.auth_user_id, { password: senha });
        if (error) return c.json({ error: error.message }, 400);
        await sb.from("users").update({ senha: null }).eq("id", id);
        feito = true;
      }
    }
    if (!feito) await ensureAuthUser(user, senha);

    return c.json({ success: true });
  } catch (error) {
    console.error("Erro a mudar senha:", error);
    return c.json({ error: "Falha a mudar senha" }, 500);
  }
});

// Muda o email na tabela users e no Authentication. Não apaga nada.
app.put(`${BASE}/users/:id/email`, async (c: any) => {
  try {
    const me = await getCurrentUser(c);
    if (!me) return c.json({ error: "Não autenticado" }, 401);
    if (me.role !== "administrador") return c.json({ error: "Sem permissão" }, 403);

    const id = c.req.param("id");
    const novo = cleanEmail((await c.req.json()).email);
    if (novo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novo)) {
      return c.json({ error: "Email inválido" }, 400);
    }

    const sb = admin();
    const { data: user } = await sb.from("users").select("*").eq("id", id).maybeSingle();
    if (!user) return c.json({ error: "Utilizador não encontrado" }, 404);

    if (novo) {
      const { data: outro } = await sb
        .from("users")
        .select("id, nome")
        .ilike("email", novo)
        .neq("id", id)
        .maybeSingle();
      if (outro) return c.json({ error: `Este email já é usado por ${outro.nome}` }, 409);
    }

    // Primeiro o Authentication: se falhar, a tabela fica como estava
    if (user.auth_user_id) {
      const { data } = await sb.auth.admin.getUserById(user.auth_user_id);
      if (data?.user) {
        const emailAuth = authEmailFor({ ...user, email: novo });
        if (cleanEmail(data.user.email) !== emailAuth) {
          const { error } = await sb.auth.admin.updateUserById(user.auth_user_id, {
            email: emailAuth,
            email_confirm: true,
          } as any);
          if (error) {
            return c.json({ error: `Não foi possível mudar no Authentication: ${error.message}` }, 409);
          }
        }
      }
    }

    const { error: upErr } = await sb.from("users").update({ email: novo || null }).eq("id", id);
    if (upErr) return c.json({ error: upErr.message }, 400);

    return c.json({ success: true, email: novo || null });
  } catch (error) {
    console.error("Erro a mudar email:", error);
    return c.json({ error: "Falha a mudar email" }, 500);
  }
});

// Passa para o Authentication todos os que ainda não estão. Pode correr várias vezes.
app.post(`${BASE}/admin/auth-sync`, async (c: any) => {
  try {
    const me = await getCurrentUser(c);
    if (!me) return c.json({ error: "Não autenticado" }, 401);
    if (me.role !== "administrador") return c.json({ error: "Sem permissão" }, 403);

    const { data: users, error } = await admin().from("users").select("*");
    if (error) throw error;

    const criados: string[] = [];
    const jaEstavam: string[] = [];
    const semSenha: string[] = [];
    const erros: { nome: string; erro: string }[] = [];

    for (const u of users ?? []) {
      if (u.auth_user_id) {
        const { data } = await admin().auth.admin.getUserById(u.auth_user_id);
        if (data?.user) {
          jaEstavam.push(u.nome);
          continue;
        }
      }
      if (!u.senha) {
        semSenha.push(u.nome);
        continue;
      }
      try {
        await ensureAuthUser(u, u.senha);
        criados.push(u.nome);
      } catch (e: any) {
        erros.push({ nome: u.nome, erro: e?.message ?? String(e) });
      }
    }

    return c.json({ criados, jaEstavam, semSenha, erros });
  } catch (error) {
    console.error("Erro no auth-sync:", error);
    return c.json({ error: "Falha a passar utilizadores" }, 500);
  }
});

app.get(`${BASE}/auth/me`, async (c: any) => {
  const user = await getCurrentUser(c);
  if (!user) return c.json({ error: "Não autenticado" }, 401);
  return c.json({ user: { id: user.id, nome: user.nome, role: user.role } });
});

// ----- Viaturas -----
app.get(`${BASE}/vehicles`, async (c: any) => {
  try {
    const a = await authorize(c, false);
    if (a.res) return a.res;

    const { data, error } = await admin()
      .from("vehicles")
      .select("*")
      .order("matricula", { ascending: true });
    if (error) throw error;

    return c.json({ vehicles: (data ?? []).map(vehicleToApi) });
  } catch (error) {
    console.error("Erro a listar viaturas:", error);
    return c.json({ error: "Falha a listar viaturas" }, 500);
  }
});

app.post(`${BASE}/vehicles`, async (c: any) => {
  try {
    const a = await authorize(c, true);
    if (a.res) return a.res;

    const body = await c.req.json();
    const row = { ...vehicleFromApi(body), status: body.status || "disponivel" };

    const { data, error } = await admin().from("vehicles").insert(row).select().single();
    if (error) return c.json({ error: error.message }, 400);

    return c.json({ vehicle: vehicleToApi(data) }, 201);
  } catch (error) {
    console.error("Erro a criar viatura:", error);
    return c.json({ error: "Falha a criar viatura" }, 500);
  }
});

app.put(`${BASE}/vehicles/:id`, async (c: any) => {
  try {
    const a = await authorize(c, true);
    if (a.res) return a.res;

    const row = vehicleFromApi(await c.req.json());
    if (Object.keys(row).length === 0) return c.json({ error: "Nada para atualizar" }, 400);

    const { data, error } = await admin()
      .from("vehicles")
      .update(row)
      .eq("id", c.req.param("id"))
      .select()
      .maybeSingle();
    if (error) return c.json({ error: error.message }, 400);
    if (!data) return c.json({ error: "Viatura não encontrada" }, 404);

    return c.json({ vehicle: vehicleToApi(data) });
  } catch (error) {
    console.error("Erro a atualizar viatura:", error);
    return c.json({ error: "Falha a atualizar viatura" }, 500);
  }
});

app.delete(`${BASE}/vehicles/:id`, async (c: any) => {
  try {
    const a = await authorize(c, true);
    if (a.res) return a.res;

    const id = c.req.param("id");
    const sb = admin();

    // A BD apaga as linhas de vehicle_files em cascata, mas não os ficheiros do storage
    const { data: files } = await sb
      .from("vehicle_files")
      .select("storage_path")
      .eq("vehicle_id", id);
    const paths = (files ?? []).map((f: any) => f.storage_path);
    if (paths.length) await sb.storage.from(BUCKET).remove(paths);

    const { error } = await sb.from("vehicles").delete().eq("id", id);
    if (error) return c.json({ error: error.message }, 400);

    return c.json({ success: true });
  } catch (error) {
    console.error("Erro a apagar viatura:", error);
    return c.json({ error: "Falha a apagar viatura" }, 500);
  }
});

// ----- Ficheiros da viatura -----
app.get(`${BASE}/vehicles/:id/files`, async (c: any) => {
  try {
    const a = await authorize(c, false);
    if (a.res) return a.res;

    const sb = admin();
    const { data, error } = await sb
      .from("vehicle_files")
      .select("*")
      .eq("vehicle_id", c.req.param("id"))
      .order("data_upload", { ascending: false });
    if (error) return c.json({ error: error.message }, 500);

    const paths = (data ?? []).map((f: any) => f.storage_path);
    const { data: signed } = paths.length
      ? await sb.storage.from(BUCKET).createSignedUrls(paths, 300) // links válidos 5 min
      : { data: [] as any[] };
    const urlByPath = new Map((signed ?? []).map((s: any) => [s.path, s.signedUrl]));

    return c.json(
      (data ?? []).map((f: any) => ({ ...f, url: urlByPath.get(f.storage_path) ?? null })),
    );
  } catch (error) {
    console.error("Erro a listar ficheiros:", error);
    return c.json({ error: "Falha a listar ficheiros" }, 500);
  }
});

app.post(`${BASE}/vehicles/:id/files`, async (c: any) => {
  try {
    const a = await authorize(c, true);
    if (a.res) return a.res;

    const vehicleId = c.req.param("id");
    const form = await c.req.formData();
    const file = form.get("file") as File | null;
    const tipo = String(form.get("tipo") ?? "");
    const notas = String(form.get("notas") ?? "") || null;

    if (!file) return c.json({ error: "Ficheiro em falta" }, 400);
    if (!FILE_TYPES.includes(tipo)) return c.json({ error: "Tipo inválido" }, 400);
    if (file.size > MAX_FILE_BYTES) {
      return c.json({ error: "Ficheiro demasiado grande (máx. 20 MB)" }, 413);
    }

    const sb = admin();

    const { data: vehicle } = await sb
      .from("vehicles")
      .select("id")
      .eq("id", vehicleId)
      .maybeSingle();
    if (!vehicle) return c.json({ error: "Viatura não encontrada" }, 404);

    const id = crypto.randomUUID();
    const ext = (file.name.split(".").pop() || "bin").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    const storagePath = `${vehicleId}/${id}.${ext || "bin"}`;

    const { error: upErr } = await sb.storage
      .from(BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (upErr) return c.json({ error: upErr.message }, 500);

    const { data, error } = await sb
      .from("vehicle_files")
      .insert({
        id,
        vehicle_id: vehicleId,
        tipo,
        nome_original: file.name,
        storage_path: storagePath,
        mime_type: file.type || null,
        tamanho_bytes: file.size,
        notas,
        uploaded_by: a.user!.id,
      })
      .select()
      .single();

    if (error) {
      await sb.storage.from(BUCKET).remove([storagePath]); // evita ficheiros órfãos
      return c.json({ error: error.message }, 400);
    }
    return c.json(data, 201);
  } catch (error) {
    console.error("Erro a carregar ficheiro:", error);
    return c.json({ error: "Falha a carregar ficheiro" }, 500);
  }
});

app.delete(`${BASE}/vehicles/:id/files/:fileId`, async (c: any) => {
  try {
    const a = await authorize(c, true);
    if (a.res) return a.res;

    const sb = admin();
    const { data: row, error: selErr } = await sb
      .from("vehicle_files")
      .select("storage_path")
      .eq("id", c.req.param("fileId"))
      .eq("vehicle_id", c.req.param("id"))
      .maybeSingle();
    if (selErr) return c.json({ error: selErr.message }, 500);
    if (!row) return c.json({ error: "Ficheiro não encontrado" }, 404);

    await sb.storage.from(BUCKET).remove([row.storage_path]);
    const { error } = await sb
      .from("vehicle_files")
      .delete()
      .eq("id", c.req.param("fileId"));
    if (error) return c.json({ error: error.message }, 500);

    return c.json({ success: true });
  } catch (error) {
    console.error("Erro a apagar ficheiro:", error);
    return c.json({ error: "Falha a apagar ficheiro" }, 500);
  }
});

Deno.serve(app.fetch);