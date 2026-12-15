// supabaseClient.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// Substitua pelas suas credenciais reais do Supabase
const supabaseUrl = 'https://rmsmamzutvxugdbiqsrz.supabase.co';
const supabaseKey = 'sb_publishable_hMNCps2v2Odflpq9zDt_dw_Cgb_Jcxx';

// O painel (/adm) mantém a sessão atual dos professores.
// No restante do EduPlan, o mesmo cliente usa um armazenamento exclusivo dos estudantes.
const isAdminAuthContext = /(^|\/)adm(?:\/|$)/.test(window.location.pathname);
const authOptions = {
    storage: window.localStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
};

if (!isAdminAuthContext) {
    authOptions.storageKey = 'eduplan-student-auth-token';
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: authOptions
});

// Mantém um nome explícito no código de autenticação estudantil, sem criar
// uma segunda sessão concorrente no mesmo domínio.
export const studentAuth = supabase;
