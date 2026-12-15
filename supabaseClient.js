// supabaseClient.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// Substitua pelas suas credenciais reais do Supabase
const supabaseUrl = 'https://rmsmamzutvxugdbiqsrz.supabase.co';
const supabaseKey = 'sb_publishable_hMNCps2v2Odflpq9zDt_dw_Cgb_Jcxx';

// A sessão do professor fica persistida no armazenamento local do navegador.
// O refresh token é renovado automaticamente; a senha nunca é armazenada aqui.
export const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
        storageKey: 'eduplan-student-auth-token',
        storage: window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
    }
});
