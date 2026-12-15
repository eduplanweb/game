// auth.js
import { supabase, studentAuth } from './supabaseClient.js';
import { showLoader, hideLoader } from './loader.js';

// Bloqueia submissões simultâneas, inclusive cliques muito rápidos.
let authInProgress = false;

function beginAuth(form, grade = null) {
    if (authInProgress) return false;
    authInProgress = true;
    const submitButton = form?.querySelector('button[type="submit"]');
    if (submitButton) {
        submitButton.disabled = true;
        submitButton.dataset.originalText = submitButton.textContent;
        submitButton.textContent = 'Aguarde...';
    }
    showLoader(grade);
    return true;
}

function endAuth(form) {
    authInProgress = false;
    const submitButton = form?.querySelector('button[type="submit"]');
    if (submitButton) {
        submitButton.disabled = false;
        if (submitButton.dataset.originalText) {
            submitButton.textContent = submitButton.dataset.originalText;
            delete submitButton.dataset.originalText;
        }
    }
    hideLoader();
}

export function validateUsername(username) {
    const regex = /^[a-z0-9\-\_\.]+$/;
    if (!regex.test(username)) {
        return { valid: false, message: "O usuário deve conter apenas letras minúsculas, números, -, _ ou ." };
    }
    return { valid: true };
}

export function validatePassword(password) {
    const regex = /^(?=.{6,128}$)(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])[!-~]+$/;
    if (!regex.test(password)) {
        return { valid: false, message: "A senha deve ter pelo menos 6 caracteres, incluindo maiúscula, minúscula, número e símbolo. Não use espaços." };
    }
    return { valid: true };
}

async function getFunctionErrorMessage(error) {
    let message = error?.message || "Não foi possível concluir a solicitação.";
    const response = error?.context;
    if (response && typeof response.clone === "function") {
        try {
            const details = await response.clone().json();
            if (details?.error) message = details.error;
        } catch (_) {}
    }
    return message;
}

export function saveSession(userData) {
    localStorage.setItem('studentSession', JSON.stringify(userData));
}

export function clearSession() {
    localStorage.removeItem('studentSession');
}

export function getSession() {
    return JSON.parse(localStorage.getItem('studentSession'));
}

export async function handleRegister(event) {
    event.preventDefault();

    const form = event.currentTarget;
    if (authInProgress) return;

    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const username = document.getElementById('reg-username').value.trim().toLowerCase();
    const psswd = document.getElementById('reg-password').value;
    const serie = document.getElementById('reg-serie').value.trim();
    const team = document.getElementById('reg-team').value.trim().toUpperCase();
    const grade = serie + team;

    const userValidation = validateUsername(username);
    if (!userValidation.valid) return alert(userValidation.message);

    const passValidation = validatePassword(psswd);
    if (!passValidation.valid) return alert(passValidation.message);

    if (!email) return alert("Informe um e-mail válido para receber a confirmação da conta.");
    if (!beginAuth(form, grade)) return;

    try {
        // Impede duplicidade exata antes de chamar o Supabase Auth.
        // A função SQL também valida nomes equivalentes sem diferenciar maiúsculas.
        const { data: existingUser, error: lookupError } = await supabase
            .from('users')
            .select('id')
            .eq('username', username)
            .limit(1)
            .maybeSingle();

        if (lookupError) throw lookupError;
        if (existingUser) {
            alert("Este nome de usuário já está em uso. Escolha outro.");
            return;
        }

        const { data, error: signUpError } = await studentAuth.auth.signUp({
            email,
            password: psswd,
            options: {
                emailRedirectTo: window.location.origin + "/",
                data: {
                    account_type: "student",
                    name,
                    username,
                    grade
                }
            }
        });

        if (signUpError) {
            const message = signUpError.message || "";
            if (signUpError.code === "email_address_not_authorized") {
                throw new Error("O SMTP padrão do Supabase só envia mensagens para e-mails autorizados na equipe do projeto. Este endereço ainda não pode receber a confirmação.");
            }
            if (signUpError.code === "over_email_send_rate_limit") {
                throw new Error("O limite de envio de e-mails do Supabase foi atingido. Tente novamente mais tarde.");
            }
            if (/already registered|user already exists/i.test(message)) {
                throw new Error("Este e-mail já possui uma conta. Confira o endereço ou use a recuperação de acesso.");
            }
            if (/STUDENT_PROFILE_USERNAME_ALREADY_EXISTS/i.test(message)) {
                throw new Error("Este nome de usuário já está em uso. Escolha outro.");
            }
            throw signUpError;
        }

        if (data?.user?.identities?.length === 0) {
            throw new Error("Não foi possível concluir o cadastro. Verifique o e-mail informado ou tente outro endereço.");
        }

        // Com a confirmação habilitada, o Auth não cria uma sessão até o usuário validar o e-mail.
        if (data?.session) {
            await studentAuth.auth.signOut({ scope: "local" });
            throw new Error("O Supabase está aceitando cadastros sem confirmação de e-mail. Ative “Confirm email” nas configurações de Authentication antes de liberar novos cadastros.");
        }

        alert("Cadastro iniciado! Enviamos um e-mail de confirmação para " + email + ". Abra a mensagem e confirme seu endereço. Depois, entre no EduPlan usando seu nome de usuário e senha.");
        document.getElementById('register-form').reset();
        document.getElementById('register-box').classList.add('hidden');
        document.getElementById('login-form').parentElement.classList.remove('hidden');

    } catch (error) {
        console.error("Erro no cadastro:", error);
        alert(error?.message || "Ocorreu um erro ao tentar cadastrar. Tente novamente.");
    } finally {
        endAuth(form);
    }
}

export async function handleLogin(event) {
    event.preventDefault();

    const form = event.currentTarget;
    if (authInProgress || !beginAuth(form)) return;

    const username = document.getElementById('login-username').value.trim().toLowerCase();
    const psswd = document.getElementById('login-password').value;

    try {
        // A Edge Function identifica contas novas sem revelar o e-mail cadastrado.
        const { data: authResult, error: authError } = await supabase.functions.invoke('student-login', {
            body: { username, password: psswd }
        });

        if (authError) {
            alert(await getFunctionErrorMessage(authError));
            return;
        }

        const loginData = authResult?.data ?? authResult;
        let profile = null;
        let tcsSessionToken = null;

        if (loginData?.legacy && loginData?.profile) {
            // Compatibilidade temporária com contas anteriores, validadas no servidor.
            profile = loginData.profile;

            try {
                const { data: gameSession, error: gameSessionError } = await supabase.functions.invoke('the-city-sleeps', {
                    body: { action: 'create_session', username: profile.username, password: psswd }
                });
                if (!gameSessionError && gameSession?.data?.sessionToken) tcsSessionToken = gameSession.data.sessionToken;
            } catch (gameSessionError) {
                console.warn('The City Sleeps session will be created when the game is opened:', gameSessionError);
            }
        } else if (loginData?.session?.access_token && loginData?.session?.refresh_token) {
            const { error: sessionError } = await studentAuth.auth.setSession({
                access_token: loginData.session.access_token,
                refresh_token: loginData.session.refresh_token
            });
            if (sessionError) throw sessionError;

            const { data, error } = await supabase
                .from('users')
                .select('username, grade, name, avatar_url')
                .eq('username', username)
                .maybeSingle();

            if (error || !data) {
                await studentAuth.auth.signOut({ scope: "local" });
                throw new Error("A conta foi autenticada, mas o perfil pedagógico não foi encontrado. Entre em contato com o professor.");
            }
            profile = data;

            try {
                const { data: gameSession, error: gameSessionError } = await supabase.functions.invoke('the-city-sleeps', {
                    body: {
                        action: 'create_session',
                        username: profile.username,
                        authAccessToken: loginData.session.access_token
                    }
                });
                if (!gameSessionError && gameSession?.data?.sessionToken) tcsSessionToken = gameSession.data.sessionToken;
                else if (gameSessionError) console.warn('The City Sleeps session could not be created:', gameSessionError);
            } catch (gameSessionError) {
                console.warn('The City Sleeps session will be created when the game is opened:', gameSessionError);
            }
        } else {
            alert("Usuário ou senha incorretos!");
            return;
        }

        showLoader(profile.grade);

        saveSession({
            username: profile.username,
            grade: profile.grade,
            name: profile.name,
            avatar_url: profile.avatar_url,
            tcsSessionToken
        });
        window.location.reload();

    } catch (error) {
        console.error("Erro no login:", error);
        alert(error?.message || "Ocorreu um erro ao tentar fazer login.");
    } finally {
        endAuth(form);
    }
}
