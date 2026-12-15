import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") ||
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !PUBLIC_KEY) {
  throw new Error("Missing server configuration.");
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const auth = createClient(SUPABASE_URL, PUBLIC_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

function cleanUsername(value: unknown) {
  const username = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,40}$/.test(username)) {
    throw new Error("Informe um nome de usuário válido.");
  }
  return username;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (request.method !== "POST") return json({ error: "Use uma requisição POST." }, 405);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4000) return json({ error: "Solicitação muito grande." }, 413);

  try {
    const body = await request.json();
    const username = cleanUsername(body.username);
    const password = String(body.password ?? "");
    if (!password || password.length > 128) {
      return json({ error: "Usuário ou senha incorretos." }, 401);
    }

    const { data: profile, error: profileError } = await admin
      .from("users")
      .select("id, username, grade, name, avatar_url, psswd, is_beta_tester")
      .eq("username", username)
      .maybeSingle();

    if (profileError || !profile) {
      return json({ error: "Usuário ou senha incorretos." }, 401);
    }

    const { data: link, error: linkError } = await admin
      .from("student_auth_links")
      .select("auth_user_id")
      .eq("user_id", profile.id)
      .maybeSingle();

    if (linkError) throw new Error("Authentication lookup failed.");

    // Compatibilidade temporária com contas antigas: senha conferida somente no servidor.
    if (!link) {
      if (!profile.psswd || profile.psswd !== password) {
        return json({ error: "Usuário ou senha incorretos." }, 401);
      }
      return json({
        data: {
          legacy: true,
          profile: {
            id: profile.id,
            username: profile.username,
            grade: profile.grade,
            name: profile.name,
            avatar_url: profile.avatar_url,
            is_beta_tester: Boolean(profile.is_beta_tester)
          }
        }
      });
    }

    const { data: authUserData, error: authUserError } = await admin.auth.admin
      .getUserById(link.auth_user_id);

    if (authUserError || !authUserData?.user?.email) {
      return json({ error: "Usuário ou senha incorretos." }, 401);
    }

    const { data: signInData, error: signInError } = await auth.auth
      .signInWithPassword({ email: authUserData.user.email, password });

    if (signInError) {
      if (
        signInError.code === "email_not_confirmed" ||
        /email not confirmed/i.test(signInError.message || "")
      ) {
        return json({
          error: "Confirme seu e-mail antes de entrar. Verifique também a pasta de spam.",
          code: "email_not_confirmed",
        }, 403);
      }
      return json({ error: "Usuário ou senha incorretos." }, 401);
    }

    if (!signInData?.session) {
      return json({ error: "Usuário ou senha incorretos." }, 401);
    }

    return json({
      data: {
        legacy: false,
        session: signInData.session,
      },
    });
  } catch (error) {
    console.error("Student login failed:", error);
    return json({ error: "Não foi possível autenticar. Tente novamente." }, 500);
  }
});
