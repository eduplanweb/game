// supabaseClient.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// Substitua pelas suas credenciais reais do Supabase
const supabaseUrl = 'https://rmsmamzutvxugdbiqsrz.supabase.co';
const supabaseKey = 'sb_publishable_hMNCps2v2Odflpq9zDt_dw_Cgb_Jcxx';

// Cliente compartilhado pelo painel administrativo: mantém a chave padrão do Supabase Auth.
export const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
        storage: window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});

// Cliente isolado para a autenticação dos estudantes.
// Evita que o login do aluno substitua a sessão do professor no mesmo navegador.
export const studentAuth = createClient(supabaseUrl, supabaseKey, {
    auth: {
        storageKey: 'eduplan-student-auth-token',
        storage: window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});
