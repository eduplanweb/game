// Configurações do Supabase e Apps Script
const SUPABASE_URL = "https://rmsmamzutvxugdbiqsrz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hMNCps2v2Odflpq9zDt_dw_Cgb_Jcxx";
const ACTIVITY_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzNQTAa8CjpqcO58zkc9_Wi3MQv3G3DRHpV9Nt7qodmDN4zQJ5bMD9p3V1MW5Bkl5AvRA/exec";
const DOUBTS_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzJfJuskRk7Q8hNd0O2ia3I0OG8wm4kvVzunKAn4C_FWTRjWL2iUiOnfD0GRlBgY5wo/exec";
let activeAppsScriptUrl = null;
let modeSelectionShown = false;

// Instância com nome 'supabaseClient' para evitar conflito com a biblioteca global
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: window.localStorage,
    storageKey: "eduplan-student-auth-token",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

// Estado da Aplicação
let currentUser = null;
let chatHistoryText = "";
let conversationHistory = []; // Mantém a estrutura de histórico para a IA
let currentAssignmentId = null;

// Elementos DOM
const chatMessagesContainer = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const userInput = document.getElementById("user-input");

userInput.disabled = true;
chatForm.querySelector("button").disabled = true;

// Inicialização
document.addEventListener("DOMContentLoaded", async () => {
  await loadUserData();
  setupMobileKeyboardAdjust();
  setupInputRestrictions(); // <- função de bloqueios chamada aqui
});

// Ajustes de restrição do campo de texto (Anti-cola e Enter)
function setupInputRestrictions() {
  // 1. Previne a ação de colar via atalho (Ctrl+V) ou menu
  userInput.addEventListener("paste", (e) => {
    e.preventDefault();
  });

  // 2. Previne o clique com o botão direito (esconde a opção "Colar")
  userInput.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  // 3. Ajusta o comportamento da tecla Enter e Shift + Enter
  userInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault(); // Evita a quebra de linha normal
      // Dispara o envio do formulário simulando o clique no botão
      chatForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
    // Obs: Se for Shift + Enter, o if é ignorado e a linha quebra naturalmente.
  });
}

// Busca os dados do usuário do cache do navegador
async function loadUserData() {
  const localUser = localStorage.getItem("game_user");

  if (!localUser) return;

  let parsedUser;
  try {
    parsedUser = JSON.parse(localUser);
  } catch (_) {
    localStorage.removeItem("game_user");
    return;
  }

  // Valida o cache no banco para que contas removidas deixem de acessar o Yuki.
  const { data: profile, error } = await supabaseClient
    .from("users")
    .select("id, name, username, avatar_url, grade, is_beta_tester")
    .eq("username", parsedUser.username)
    .maybeSingle();

  if (!error && !profile) {
    localStorage.removeItem("game_user");
    currentUser = null;
    const loginOverlay = document.getElementById("login-overlay");
    if (loginOverlay) loginOverlay.style.display = "flex";
    return;
  }

  // Em falha temporária de rede, mantém o cache para não expulsar o aluno indevidamente.
  currentUser = error ? parsedUser : profile;
  // Normalize cached profiles created before the grade migration.
  currentUser.grade = currentUser.grade
    || (String(currentUser.serie || '').trim() + String(currentUser.team || '').trim().toUpperCase());
  delete currentUser.serie;
  delete currentUser.team;
  currentUser.gradeClass = currentUser.grade || '';
  localStorage.setItem("game_user", JSON.stringify(currentUser));

  console.log("Usuário carregado com sucesso:", currentUser.name);
  showModeSelection();
}

// Exibe a escolha inicial e define qual projeto GAS atenderá a conversa.
function showModeSelection() {
  if (!currentUser || modeSelectionShown) return;
  modeSelectionShown = true;

  const greeting = renderMessage(
    "yuki",
    `Olá ${currentUser.username}! Antes de conversarmos, me conta o que você precisa:`,
    "yuki.png"
  );

  const bubble = greeting.querySelector(".message-bubble");
  const buttons = document.createElement("div");
  buttons.className = "mode-choice-buttons";

  const doubtsButton = document.createElement("button");
  doubtsButton.type = "button";
  doubtsButton.className = "mode-choice-btn";
  doubtsButton.textContent = "Apenas conversar e tirar dúvidas";
  doubtsButton.addEventListener("click", () => selectConversationMode(DOUBTS_APPS_SCRIPT_URL, buttons));

  const activityButton = document.createElement("button");
  activityButton.type = "button";
  activityButton.className = "mode-choice-btn";
  activityButton.textContent = "Concluir uma atividade enviada pelo professor";
  activityButton.addEventListener("click", () => selectConversationMode(ACTIVITY_APPS_SCRIPT_URL, buttons));

  buttons.append(doubtsButton, activityButton);
  bubble.appendChild(buttons);
}

function selectConversationMode(appsScriptUrl, buttons) {
  if (activeAppsScriptUrl) return;
  activeAppsScriptUrl = appsScriptUrl;
  buttons.remove();
  userInput.disabled = false;
  chatForm.querySelector("button").disabled = false;
  userInput.focus();
}

// Ajuste automático de scroll quando o teclado mobile abre
function setupMobileKeyboardAdjust() {
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
    });
  }
}

// Formatação de data/hora [DD/MM/YYYY - HH:mm]
function getFormattedTimestamp() {
  const now = new Date();
  const date = now.toLocaleDateString('pt-BR');
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${date} - ${time}`;
}

// Renderiza a mensagem no chat com suporte a Markdown
function renderMessage(sender, text, avatarUrl) {
  const row = document.createElement("div");
  row.classList.add("message-row", sender);

  const avatarImg = document.createElement("img");
  avatarImg.classList.add("avatar-img");
  avatarImg.src = sender === "yuki" ? "yuki.png" : (avatarUrl || "default-avatar.png");

  const bubble = document.createElement("div");
  bubble.classList.add("message-bubble");
  
  const textContainer = document.createElement("div");
  textContainer.classList.add("message-text");

  // Converte a resposta do Yuki usando marked.js
  if (sender === "yuki" && typeof marked !== "undefined") {
    textContainer.innerHTML = marked.parse(text);
  } else {
    textContainer.innerText = text;
  }

  const timeSpan = document.createElement("span");
  timeSpan.classList.add("message-time");
  timeSpan.innerText = getFormattedTimestamp().split(" - ")[1];

  bubble.appendChild(textContainer);
  bubble.appendChild(timeSpan);

  row.appendChild(avatarImg);
  row.appendChild(bubble);

  chatMessagesContainer.appendChild(row);

  if (sender === "yuki") {
    row.scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
  }

  return row;
}

// Envio de mensagem (apenas envia para a IA e exibe, sem salvar histórico no Drive/Supabase)
chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = userInput.value.trim();
  if (!message || !currentUser) return;

  userInput.value = "";

  // 1. Renderiza mensagem do Aluno
  renderMessage("user", message, currentUser.avatar_url);

  // 2. Registra nas variáveis de histórico local
  const timestamp = getFormattedTimestamp();
  chatHistoryText += `${currentUser.username} [${timestamp}]: ${message}\n`;
  conversationHistory.push({ role: "user", content: message });

  // 3. Renderiza mensagem temporária de digitação do Yuki
  const loadingRow = renderMessage("yuki", "Yuki está digitando...", "yuki.png");

  try {
    // 4. Envia mensagem + histórico ao Apps Script
    const response = await fetch(activeAppsScriptUrl, {
      method: "POST",
      body: JSON.stringify({
        message: message,
        history: conversationHistory,
        userData: {
          name: currentUser.name,
          username: currentUser.username,
          gradeClass: currentUser.gradeClass
        }
      })
    });

    const responseText = await response.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error("O servidor retornou HTML em vez de JSON:", responseText);
      throw new Error("Erro interno no servidor do Apps Script.");
    }

    loadingRow.remove();

    const yukiReply = data.reply || "Ops, tive um probleminha para responder. Pode repetir?";
    const detectedSubject = data.mainSubject || "Geral";

    // 5. Renderiza a resposta do Yuki
    const yukiRow = renderMessage("yuki", yukiReply, "yuki.png");
    
    // 6. Atualiza os históricos locais com a resposta do assistente
    const yukiTimestamp = getFormattedTimestamp();
    chatHistoryText += `YUKI [${yukiTimestamp}]: ${yukiReply}\n`;
    conversationHistory.push({ role: "assistant", content: yukiReply });

    // 7. Verifica se o Yuki parabenizou o aluno para exibir os botões finais
    if (yukiReply.toLowerCase().includes("muito bem") || yukiReply.toLowerCase().includes("você arrasou")) {
      renderCompletionButtons(yukiRow, detectedSubject);
    }

  } catch (error) {
    console.error("Erro na comunicação com a IA:", error);
    loadingRow.remove();
    renderMessage("yuki", "Tive um erro de conexão. Tente novamente!", "yuki.png");
  }
});

// Renderiza os botões de encerramento ou nova pergunta ao concluir a atividade
function renderCompletionButtons(yukiRow, detectedSubject) {
  const bubble = yukiRow.querySelector(".message-bubble");
  if (!bubble || bubble.querySelector(".completion-buttons")) return;

  const buttonContainer = document.createElement("div");
  buttonContainer.classList.add("completion-buttons");
  buttonContainer.style.cssText = "display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap;";

  // Botão Encerrar Chat
  const btnClose = document.createElement("button");
  btnClose.innerText = "Encerrar chat";
  btnClose.className = "chat-action-btn close-btn";
  btnClose.style.cssText = "background: #ef4444; color: white; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: bold;";
  
  btnClose.onclick = async () => {
    btnClose.innerText = "Salvando chat...";
    btnClose.disabled = true;
    btnAnother.disabled = true;
    
    const saved = await saveChatAndRecord(chatHistoryText, detectedSubject || "Encerrado");
    if (!saved) {
      btnClose.innerText = "Tentar salvar novamente";
      btnClose.disabled = false;
      btnAnother.disabled = false;
      return;
    }

    userInput.disabled = true;
    chatForm.querySelector("button").disabled = true;
    buttonContainer.remove();
    renderMessage("yuki", "Chat encerrado com sucesso! Bom descanso.", "yuki.png");
  };

  // Botão Fazer Outra Pergunta
  const btnAnother = document.createElement("button");
  btnAnother.innerText = "Fazer outra pergunta";
  btnAnother.className = "chat-action-btn another-btn";
  btnAnother.style.cssText = "background: #a855f7; color: white; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: bold;";
  
  btnAnother.onclick = async () => {
    btnAnother.innerText = "Salvando chat...";
    btnClose.disabled = true;
    btnAnother.disabled = true;
    
    const saved = await saveChatAndRecord(chatHistoryText, detectedSubject || "Finalizado");
    if (!saved) {
      btnAnother.innerText = "Tentar salvar novamente";
      btnClose.disabled = false;
      btnAnother.disabled = false;
      return;
    }

    chatHistoryText = "";
    conversationHistory = [];
    currentAssignmentId = null;
    buttonContainer.remove();
    renderMessage("yuki", "Legal! Mande sua nova dúvida ou questão para começarmos.", "yuki.png");
  };

  buttonContainer.appendChild(btnClose);
  buttonContainer.appendChild(btnAnother);
  bubble.appendChild(buttonContainer);
}

// Cria o arquivo .txt no Drive via Apps Script e salva o link no Supabase (Executado SOMENTE nos botões)
async function saveChatAndRecord(historyText, mainSubject) {
  try {
    const response = await fetch(activeAppsScriptUrl, {
      method: "POST",
      body: JSON.stringify({
        action: "saveChat",
        chatHistory: historyText,
        mainSubject: mainSubject,
        userData: {
          name: currentUser.name,
          username: currentUser.username,
          gradeClass: currentUser.gradeClass
        }
      })
    });

    const responseText = await response.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (e) {
      console.error("Retorno inválido do Apps Script ao salvar:", responseText);
      alert("O servidor retornou uma resposta inválida. O chat não foi encerrado para que você possa tentar novamente.");
      return false;
    }

    const fileUrl = data.fileUrl || "";
    if (!response.ok || data.success !== true || !fileUrl) {
      console.error("Falha ao salvar no Drive:", data.error || "URL do arquivo ausente.");
      alert(data.error || "Não foi possível salvar o histórico no Google Drive. O chat continua disponível para nova tentativa.");
      return false;
    }

    const payload = {
      chatHistory: fileUrl,
      mainSubject: mainSubject,
      name: currentUser.name,
      gradeClass: currentUser.gradeClass
    };

    if (currentAssignmentId) {
      const { error } = await supabaseClient
        .from("assignments")
        .update(payload)
        .eq("id", currentAssignmentId);
      if (error) console.error("Erro ao atualizar o registro do chat no Supabase:", error);
    } else {
      const { data: insertData, error } = await supabaseClient
        .from("assignments")
        .insert([payload])
        .select("id")
        .single();

      if (error) {
        console.error("Erro ao registrar o chat no Supabase:", error);
      } else if (insertData) {
        currentAssignmentId = insertData.id;
      }
    }

    return true;
  } catch (err) {
    console.error("Erro ao salvar o chat no Drive/Supabase:", err);
    alert("Não foi possível concluir o salvamento. O chat continua disponível para nova tentativa.");
    return false;
  }
}

// ==========================================
// FUNÇÃO PARA BAIXAR CHAT EM .MD (NO DISPOSITIVO)
// ==========================================
const downloadChatBtn = document.getElementById("download-chat-btn");

if (downloadChatBtn) {
  downloadChatBtn.addEventListener("click", () => {
    if (!currentUser) {
      alert("Usuário não identificado. Faça login primeiro.");
      return;
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('pt-BR');
    const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    const formattedChat = chatHistoryText.split('\n').join('\n\n');

    const markdownContent = `# Histórico de Conversa com Yuki

**Aluno(a):** ${currentUser.name}
**Série e Turma:** ${currentUser.gradeClass}
**Data do Download:** ${dateStr} às ${timeStr}

---

## Histórico de Mensagens:

${formattedChat || "*Nenhuma mensagem foi trocada ainda.*"}
`;

    const blob = new Blob([markdownContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    const safeName = currentUser.name.replace(/\s+/g, '_');
    a.download = `Chat_Yuki_${safeName}_${now.getTime()}.md`;
    
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });
}
