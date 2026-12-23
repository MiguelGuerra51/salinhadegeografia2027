import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  increment
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyCLxPdVbJipY4POflZMSTbm5ZgW2SnViog",
  authDomain: "salinhadegeografia2027.firebaseapp.com",
  projectId: "salinhadegeografia2027",
  storageBucket: "salinhadegeografia2027.firebasestorage.app",
  messagingSenderId: "953871366365",
  appId: "1:953871366365:web:b27df790205438ebd4c334",
  measurementId: "G-VBE80L0RTW"
};

// 4 turmas principais
export const TURMAS_FIXAS = [
  { id: "1ª Etapa", label: "1ª Etapa (PSC/SIS)" },
  { id: "2ª Etapa", label: "2ª Etapa (PSC/SIS)" },
  { id: "3ª Etapa", label: "3ª Etapa (PSC/SIS)" },
  { id: "Geral", label: "Geral (Vestibulares)" }
];

// Bancas clicáveis (múltipla escolha) para quem é da turma Geral
export const BANCAS_GERAL = [
  "MACRO-UEA",
  "PSI-UFAM",
  "ENEM",
  "UFRR",
  "UERR"
];

const MAX_CAPA_BYTES = 500 * 1024; // 500 KB

const MESES_2027 = [
  { nome: "Fevereiro/2027", ano: 2027, mesIdx: 1 },
  { nome: "Março/2027", ano: 2027, mesIdx: 2 },
  { nome: "Abril/2027", ano: 2027, mesIdx: 3 },
  { nome: "Maio/2027", ano: 2027, mesIdx: 4 },
  { nome: "Junho/2027", ano: 2027, mesIdx: 5 },
  { nome: "Julho/2027", ano: 2027, mesIdx: 6 },
  { nome: "Agosto/2027", ano: 2027, mesIdx: 7 },
  { nome: "Setembro/2027", ano: 2027, mesIdx: 8 },
  { nome: "Outubro/2027", ano: 2027, mesIdx: 9 },
  { nome: "Novembro/2027", ano: 2027, mesIdx: 10 }
];

const NIVEIS = [
  { min: 0, nome: "Iniciante" },
  { min: 150, nome: "Explorador" },
  { min: 350, nome: "Cartógrafo" },
  { min: 650, nome: "Analista Regional" },
  { min: 1050, nome: "Geógrafo Sênior" },
  { min: 1500, nome: "Mestre da Geografia" }
];

const LAST_EMAIL_KEY = "salinha2027_ultimo_email";
const MODULOS_SALVOS_KEY = "salinha2027_modulos_registrados";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentProfile = null;
let isRegistering = false;

// Estado do "Ver como aluno"
let isAdminPreview = false;
let previewAsAtivo = false; // false = Degustação | true = Aluno Ativo
let previewTurma = "Geral";
let previewProgresso = {
  aula: [],
  lista: [],
  resumo: [],
  acertosLista: {},
  xpSemana: 0,
  metasConcluidas: []
};

// Estado de navegação Módulos -> Aulas -> Detalhe
let modulosCacheAluno = [];
let moduloAtivoNome = null;
let aulaAtivaId = null;

let ultimoRelatorioCsv = [];
let configGeralCache = {};
let heartbeatTimer = null;
let sessaoSegundosAtuais = 0;
let stAbaAtual = "visao-geral";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch (_) {
    return "";
  }
}

function formatBRL(val) {
  return Number(val || 0).toFixed(2).replace(".", ",");
}

function cleanPhone(val) {
  const d = String(val || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("55") && d.length >= 12) return d;
  if (d.length >= 10) return `55${d}`;
  return "";
}

function formatPhone(val) {
  const d = String(val || "").replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function showMsg(id, text, type = "ok") {
  const el = $(id);
  if (el) el.innerHTML = `<div class="msg ${type}">${escapeHtml(text)}</div>`;
}

function showLoginError(text) {
  showMsg("loginMsg", text, "err");
}

function setLoginLoading(v) {
  if ($("btnLogin")) {
    $("btnLogin").disabled = v;
    $("btnLogin").textContent = v ? "Entrando..." : "Entrar";
  }
}

function setRegisterLoading(v) {
  if ($("btnRegister")) {
    $("btnRegister").disabled = v;
    $("btnRegister").textContent = v ? "Criando conta..." : "Criar minha conta";
  }
}

function renderCheckboxes(containerId, items, selecionados = [], prefix = "") {
  const box = $(containerId);
  if (!box) return;
  const setSel = new Set(selecionados);
  box.innerHTML = items
    .map((item, idx) => {
      const id = typeof item === "string" ? item : item.id;
      const label = typeof item === "string" ? item : item.label;
      return `
        <label class="check-row">
          <input type="checkbox" id="${prefix}${idx}" value="${escapeHtml(id)}" ${setSel.has(id) ? "checked" : ""} />
          <span>${escapeHtml(label)}</span>
        </label>`;
    })
    .join("");
}

function getCheckedValues(containerId) {
  const box = $(containerId);
  if (!box) return [];
  return Array.from(box.querySelectorAll('input[type="checkbox"]:checked')).map((el) => el.value);
}

function popularSelectTurmas(selectId, valorPadrao = "Geral", incluirTodas = false) {
  const sel = $(selectId);
  if (!sel) return;
  const prefix = incluirTodas ? `<option value="TODAS">Todas as turmas</option>` : "";
  sel.innerHTML = prefix + TURMAS_FIXAS.map((t) => `<option value="${t.id}">${t.label}</option>`).join("");
  if (valorPadrao) sel.value = valorPadrao;
}

function atualizarVisibilidadeBancasCadastro() {
  const turma = $("regTurma")?.value;
  let box = $("regBancasBox");
  if (!box && $("regTurma")) {
    box = document.createElement("div");
    box.id = "regBancasBox";
    box.className = "turmas-box";
    box.innerHTML = `<div class="muted" style="margin-bottom:6px;"><strong>Quais vestibulares você vai fazer?</strong> (pode marcar mais de um)</div><div id="regBancasChecks"></div>`;
    $("regTurma").insertAdjacentElement("afterend", box);
    renderCheckboxes("regBancasChecks", BANCAS_GERAL, [], "reg_banca_");
  }
  if (box) box.classList.toggle("hidden", turma !== "Geral");
}

function normalizarTurmasUsuario(u) {
  return Array.isArray(u?.turmas) && u.turmas.length ? u.turmas : u?.turma ? [u.turma] : ["Geral"];
}

function normalizarBancasUsuario(u) {
  return Array.isArray(u?.bancas) ? u.bancas : [];
}

function normalizarTurmasAula(a) {
  return Array.isArray(a?.turmas) && a.turmas.length ? a.turmas : a?.turma ? [a.turma] : TURMAS_FIXAS.map((t) => t.id);
}

function initSeletoresFixos() {
  renderCheckboxes("aulaTurmasChecks", TURMAS_FIXAS, ["Geral"], "nova_turma_");
  popularSelectTurmas("regTurma", "Geral");
  popularSelectTurmas("alunoTurma", "Geral");
  popularSelectTurmas("previewTurmaSelect", previewTurma);
  popularSelectTurmas("filtroAdminTurma", "TODAS", true);
  if ($("filtroMesArrecadacao")) {
    $("filtroMesArrecadacao").innerHTML = MESES_2027.map((m) => `<option value="${m.nome}">${m.nome}</option>`).join("");
  }
  atualizarVisibilidadeBancasCadastro();
}

function atualizarBannerPreview() {
  const banner = $("previewBanner");
  const txt = $("previewBannerText");
  const btnModo = $("btnTogglePreviewMode");
  if (!banner) return;

  banner.classList.toggle("hidden", !isAdminPreview);
  if (!isAdminPreview) return;

  const modoLabel = previewAsAtivo ? "Aluno Ativo" : "Degustação (só aulas grátis)";
  if (txt) txt.textContent = `👁️ Pré-visualização: ${modoLabel} • ${previewTurma}`;
  if (btnModo) btnModo.textContent = previewAsAtivo ? "Voltar para Degustação" : "Simular Aluno Ativo";
  if ($("previewTurmaSelect")) $("previewTurmaSelect").value = previewTurma;
}

function capaPadraoSvg(titulo, subtitulo = "Salinha de Geografia", corA = "#0f4c5c", corB = "#0f172a") {
  const t = escapeHtml((titulo || "Módulo").slice(0, 28));
  const s = escapeHtml((subtitulo || "").slice(0, 32));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="320" viewBox="0 0 600 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${corA}"/><stop offset="100%" stop-color="${corB}"/></linearGradient></defs><rect width="600" height="320" fill="url(#g)"/><text x="32" y="52" fill="rgba(255,255,255,0.75)" font-family="sans-serif" font-size="16" font-weight="700">${s}</text><text x="32" y="175" fill="#ffffff" font-family="sans-serif" font-size="30" font-weight="800">${t}</text><rect x="32" y="215" width="90" height="5" rx="3" fill="#38bdf8"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function getProgressoDetalhado(profileObj) {
  const legado = Array.isArray(profileObj?.concluidas) ? profileObj.concluidas : [];
  return {
    aula: Array.isArray(profileObj?.progressoAula) ? profileObj.progressoAula : legado,
    lista: Array.isArray(profileObj?.progressoLista) ? profileObj.progressoLista : legado,
    resumo: Array.isArray(profileObj?.progressoResumo) ? profileObj.progressoResumo : legado,
    acertosLista: profileObj?.acertosLista && typeof profileObj.acertosLista === "object" ? profileObj.acertosLista : {},
    xpSemana: Number(profileObj?.xpSemana) || 0,
    metasConcluidas: Array.isArray(profileObj?.metasConcluidas) ? profileObj.metasConcluidas : []
  };
}

function calcularXpDetalhado(aulasEscopo, prog, modulosFechados) {
  let xp = modulosFechados * 50;
  aulasEscopo.forEach((a) => {
    if (prog.aula.includes(a.id)) xp += 30;
    if (prog.lista.includes(a.id)) {
      xp += 30;
      const totalQ = Math.max(1, Number(a.totalQuestoesLista) || 10);
      const ac = Math.max(0, Math.min(totalQ, Number(prog.acertosLista?.[a.id]) || 0));
      xp += Math.round((ac / totalQ) * 20);
    }
    if (prog.resumo.includes(a.id)) xp += 20;
  });
  return xp + (prog.metasConcluidas?.length || 0) * (Number(configGeralCache.metaXp) || 100);
}

function calcularNivel(xp) {
  let atual = NIVEIS[0];
  let proximo = null;
  for (let i = 0; i < NIVEIS.length; i++) {
    if (xp >= NIVEIS[i].min) {
      atual = NIVEIS[i];
      proximo = NIVEIS[i + 1] || null;
    }
  }
  return { atual, proximo };
}

function agruparPorModulo(aulas) {
  const map = new Map();
  aulas.sort((a, b) => (a.criadoEm || 0) - (b.criadoEm || 0));
  aulas.forEach((a) => {
    const mod = (a.modulo || "").trim() || "Módulo Geral";
    if (!map.has(mod)) map.set(mod, { nome: mod, capaUrl: safeUrl(a.moduloCapaUrl) || "", itens: [] });
    else if (safeUrl(a.moduloCapaUrl)) map.get(mod).capaUrl = safeUrl(a.moduloCapaUrl);
    map.get(mod).itens.push(a);
  });
  return Array.from(map.values()).map((m) => ({
    ...m,
    capaUrl: m.capaUrl || capaPadraoSvg(m.nome, "Módulo de Geografia")
  }));
}

function calcularVencimentoMensal(ano, mesIdx, diaEntrada) {
  const ultimoDiaMes = new Date(ano, mesIdx, 0).getDate();
  const dia = Math.max(1, Math.min(ultimoDiaMes, Number(diaEntrada) || 10));
  return new Date(ano, mesIdx - 1, dia, 23, 59, 59);
}

function formatDateBR(dateObj) {
  return dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj.toLocaleDateString("pt-BR") : "-";
}

function classificarStatusPagamento(p, alunoObj) {
  if (p.status === "pago") return "pago";
  let venc = null;
  if (p.vencimentoIso) {
    const parts = p.vencimentoIso.split("-").map(Number);
    if (parts.length === 3) venc = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
  }
  if (!venc) {
    const diaEntrada = new Date(alunoObj?.criadoEm || Date.now()).getDate();
    const refMes = MESES_2027.find((m) => m.nome === p.mes);
    if (refMes) venc = calcularVencimentoMensal(refMes.ano, refMes.mesIdx, diaEntrada);
  }
  if (!venc) return "pendente";
  const diffDias = (venc.getTime() - Date.now()) / 86400000;
  if (diffDias < 0) return "atrasado";
  if (diffDias <= 5) return "vencendo";
  return "pendente";
}

function montarMensagemCobranca(alunoNome, mes, valor, vencStr, statusCalc, linkEspecifico = "") {
  const pixTxt = configGeralCache.chavePix ? `\nPix: ${configGeralCache.chavePix}` : "";
  const linkFinal = safeUrl(linkEspecifico) || safeUrl(configGeralCache.linkCartao);
  const cartaoTxt = linkFinal ? `\nCartão: ${linkFinal}` : "";
  const situacao = statusCalc === "atrasado" ? "em atraso" : "com vencimento próximo";
  return (
    `Olá, ${alunoNome}! Aqui é o Prof. Miguel da Salinha de Geografia 2027.\n` +
    `Lembrando que a mensalidade de *${mes}* (R$ ${formatBRL(valor)}) está ${situacao}, vencendo em *${vencStr}*.` +
    `${pixTxt}${cartaoTxt}`
  );
}

function abrirWhatsAppSeguro(whatsapp, mensagem) {
  const phone = cleanPhone(whatsapp);
  if (!phone) {
    alert("Este aluno não tem WhatsApp válido cadastrado.");
    return;
  }
  window.open(`https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(mensagem)}`, "_blank", "noopener,noreferrer");
}

function pararMonitoramentoAcesso() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function iniciarMonitoramentoAcesso() {
  pararMonitoramentoAcesso();
  if (!currentUser || !currentProfile || currentProfile.role === "admin") return;
  sessaoSegundosAtuais = 0;
  updateDoc(doc(db, "usuarios", currentUser.uid), {
    ultimoAcesso: Date.now(),
    ultimaSessaoSeg: 0,
    ultimaAba: stAbaAtual
  }).catch(() => {});

  heartbeatTimer = setInterval(() => {
    if (document.visibilityState !== "visible" || !currentUser || currentProfile?.role === "admin") return;
    sessaoSegundosAtuais += 60;
    updateDoc(doc(db, "usuarios", currentUser.uid), {
      ultimoAcesso: Date.now(),
      ultimaSessaoSeg: sessaoSegundosAtuais,
      tempoTotalSeg: increment(60),
      ultimaAba: stAbaAtual
    }).catch(() => {});
  }, 60000);
}

function setStudentTab(tabName) {
  stAbaAtual = tabName;
  document.querySelectorAll("[data-st-tab]").forEach((b) => b.classList.toggle("active", b.dataset.stTab === tabName));
  $("st-visao-geral")?.classList.toggle("hidden", tabName !== "visao-geral");
  $("st-modulos")?.classList.toggle("hidden", tabName !== "modulos");
  $("st-pag")?.classList.toggle("hidden", tabName !== "pagamentos");
}

function setAdminTab(tabId) {
  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  ["ad-aulas", "ad-alunos", "ad-acessos", "ad-duvidas", "ad-pag", "ad-config"].forEach((id) => {
    $(id)?.classList.toggle("hidden", id !== tabId);
  });
}

function mostrarNivelModulos() {
  $("stNivelModulos")?.classList.remove("hidden");
  $("stNivelAulasDoModulo")?.classList.add("hidden");
  $("stNivelDetalheAula")?.classList.add("hidden");
}

function abrirModuloAluno(nomeModulo) {
  const mod = modulosCacheAluno.find((m) => m.nome === nomeModulo);
  if (!mod) return;
  moduloAtivoNome = mod.nome;
  setStudentTab("modulos");

  $("stNivelModulos")?.classList.add("hidden");
  $("stNivelDetalheAula")?.classList.add("hidden");
  $("stNivelAulasDoModulo")?.classList.remove("hidden");
  if ($("stModuloAtivoTitulo")) $("stModuloAtivoTitulo").textContent = mod.nome;

  const alunoAtivo = isAdminPreview ? previewAsAtivo : currentProfile?.ativo === true;
  const grid = $("stListaAulasGrid");
  if (!grid) return;

  grid.innerHTML = mod.itens
    .map((a) => {
      const liberada = alunoAtivo || a.gratis === true;
      return `
        <div class="capa-card ${liberada ? "" : "locked"}" data-open-aula="${a.id}">
          <img class="capa-img" src="${mod.capaUrl}" alt="${escapeHtml(a.titulo)}" />
          <div class="capa-corpo">
            <div>
              <h4 class="capa-titulo">${escapeHtml(a.titulo)}</h4>
              <p class="muted">${a.gratis ? "Aula gratuita" : "Turma completa"}</p>
            </div>
            <span class="badge ${liberada ? "ativo" : "degustacao"}">${liberada ? "Abrir aula" : "Bloqueada"}</span>
          </div>
        </div>`;
    })
    .join("");

  grid.querySelectorAll("[data-open-aula]").forEach((card) =>
    card.addEventListener("click", () => abrirDetalheAula(mod.nome, card.dataset.openAula))
  );
}

function abrirDetalheAula(nomeModulo, aulaId) {
  const modIdx = modulosCacheAluno.findIndex((m) => m.nome === nomeModulo);
  if (modIdx === -1) return;
  const mod = modulosCacheAluno[modIdx];
  const aulaIdx = mod.itens.findIndex((a) => a.id === aulaId);
  if (aulaIdx === -1) return;

  const aula = mod.itens[aulaIdx];
  const alunoAtivo = isAdminPreview ? previewAsAtivo : currentProfile?.ativo === true;
  if (!alunoAtivo && aula.gratis !== true) {
    alert("Esta aula está bloqueada no modo Degustação.");
    return;
  }

  moduloAtivoNome = mod.nome;
  aulaAtivaId = aula.id;
  $("stNivelModulos")?.classList.add("hidden");
  $("stNivelAulasDoModulo")?.classList.add("hidden");
  $("stNivelDetalheAula")?.classList.remove("hidden");

  const yt = safeUrl(aula.youtubeUrl);
  const pdf = safeUrl(aula.pdfUrl);
  const resumo = safeUrl(aula.resumoPdfUrl);
  const box = $("stDetalheAulaConteudo");
  if (box) {
    box.innerHTML = `
      <h2>${escapeHtml(aula.titulo)}</h2>
      <p class="muted" style="margin-bottom:10px;">Módulo: ${escapeHtml(mod.nome)}${aula.gratis ? " • Gratuita" : ""}</p>
      <div class="actions">
        ${yt ? `<a class="btn-link" href="${yt}" target="_blank" rel="noopener">Assistir aula</a>` : ""}
        ${pdf ? `<a class="btn-link secondary" href="${pdf}" target="_blank" rel="noopener">Lista (PDF)</a>` : ""}
        ${resumo ? `<a class="btn-link secondary" href="${resumo}" target="_blank" rel="noopener">Resumo (PDF)</a>` : ""}
      </div>
    `;
  }

  // Botão inteligente: Próxima aula OU Ir para o próximo módulo
  const btnProx = $("btnProximaAulaHierarquia");
  if (btnProx) {
    const proxAula = mod.itens[aulaIdx + 1];
    const proxMod = modulosCacheAluno[modIdx + 1];
    btnProx.classList.remove("hidden");

    if (proxAula) {
      btnProx.textContent = "Próxima aula →";
      btnProx.onclick = () => abrirDetalheAula(mod.nome, proxAula.id);
    } else if (proxMod && proxMod.itens.length > 0) {
      btnProx.textContent = `Ir para o próximo módulo (${proxMod.nome}) →`;
      btnProx.onclick = () => abrirModuloAluno(proxMod.nome);
    } else {
      btnProx.textContent = "Voltar aos Módulos";
      btnProx.onclick = mostrarNivelModulos;
    }
  }
}

async function alternarVisaoAdminAluno() {
  if (!currentProfile || currentProfile.role !== "admin") return;
  isAdminPreview = !isAdminPreview;

  if (isAdminPreview) {
    previewAsAtivo = false; // sempre inicia em Degustação
    previewProgresso = { aula: [], lista: [], resumo: [], acertosLista: {}, xpSemana: 0, metasConcluidas: [] };
    setStudentTab("visao-geral");
    atualizarBannerPreview();
    $("adminPanel")?.classList.add("hidden");
    $("studentPanel")?.classList.remove("hidden");
    if ($("btnPreviewStudent")) $("btnPreviewStudent").textContent = "Voltar ao Admin";
    await loadStudentData();
  } else {
    atualizarBannerPreview();
    $("studentPanel")?.classList.add("hidden");
    $("adminPanel")?.classList.remove("hidden");
    if ($("btnPreviewStudent")) $("btnPreviewStudent").textContent = "Ver como aluno";
    await loadAdminData();
  }
}

async function uploadCapaModuloSeHouver() {
  const file = $("moduloCapaFile")?.files?.[0];
  if (!file) return "";
  if (file.size > MAX_CAPA_BYTES) {
    throw new Error(`A capa do módulo deve ter no máximo 500 KB (enviada: ${Math.round(file.size / 1024)} KB).`);
  }
  const storageRef = ref(storage, `capas/modulos/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

function atualizarListaModulosUI(aulasExistentes = []) {
  const setNomes = new Set(JSON.parse(localStorage.getItem(MODULOS_SALVOS_KEY) || "[]"));
  aulasExistentes.forEach((a) => {
    if ((a.modulo || "").trim()) setNomes.add(a.modulo.trim());
  });
  const lista = Array.from(setNomes);
  if ($("modulosSugestoes")) {
    $("modulosSugestoes").innerHTML = lista.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");
  }
  if ($("chipsModulosSalvos")) {
    $("chipsModulosSalvos").innerHTML = lista
      .map((n) => `<button type="button" class="chip-mod" data-mod="${escapeHtml(n)}">${escapeHtml(n)}</button>`)
      .join("");
    $("chipsModulosSalvos").querySelectorAll(".chip-mod").forEach((btn) =>
      btn.addEventListener("click", () => {
        if ($("aulaModulo")) $("aulaModulo").value = btn.dataset.mod;
      })
    );
  }
}

async function loadRankingAluno() {
  const listaEl = $("stRankingLista");
  if (!listaEl) return;
  const snap = await getDocs(collection(db, "ranking"));
  // Admin nunca entra no ranking
  const rows = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((r) => r.role !== "admin" && r.id !== currentProfile?.uid);
  rows.sort((a, b) => (b.xpSemana || 0) - (a.xpSemana || 0));

  listaEl.innerHTML =
    rows
      .map(
        (r, i) => `
        <div class="ranking-item">
          <div><span class="ranking-pos">#${i + 1}</span> <strong>${escapeHtml(r.nome || "Aluno")}</strong></div>
          <span class="badge xp">${r.xpSemana || 0} XP</span>
        </div>`
      )
      .join("") || `<p class="muted">Ranking sem alunos pontuando ainda.</p>`;
}

async function loadStudentData() {
  const alunoAtivo = isAdminPreview ? previewAsAtivo : currentProfile?.ativo === true;
  const turmasAluno = isAdminPreview ? [previewTurma] : normalizarTurmasUsuario(currentProfile);
  const prog = isAdminPreview ? previewProgresso : getProgressoDetalhado(currentProfile);

  if ($("stTurmasInfo")) {
    const bancas = isAdminPreview ? [] : normalizarBancasUsuario(currentProfile);
    const txtBancas = bancas.length ? ` • Bancas: ${bancas.join(", ")}` : "";
    $("stTurmasInfo").innerHTML = `<strong>Turma(s):</strong> ${turmasAluno.join(" • ")}${txtBancas}`;
  }

  const bannerStatus = $("stStatusBanner");
  if (bannerStatus) {
    if (!alunoAtivo) {
      bannerStatus.classList.remove("hidden");
      bannerStatus.innerHTML = `<strong>Modo Degustação:</strong> Você tem acesso às aulas marcadas como <b>gratuitas</b>. Para liberar o curso completo, fale com o Prof. Miguel.`;
    } else {
      bannerStatus.classList.add("hidden");
      bannerStatus.innerHTML = "";
    }
  }

  const cfgSnap = await getDoc(doc(db, "config", "geral"));
  const cfg = cfgSnap.exists() ? cfgSnap.data() : {};
  configGeralCache = cfg;

  if ($("stMuralSemana")) {
    $("stMuralSemana").innerHTML = cfg.muralSemana ? escapeHtml(cfg.muralSemana).replace(/\n/g, "<br>") : "Nenhum aviso geral publicado ainda.";
  }
  if ($("stPlanejamentoTexto")) {
    $("stPlanejamentoTexto").innerHTML = cfg.planejamentoTexto ? escapeHtml(cfg.planejamentoTexto).replace(/\n/g, "<br>") : "Nenhum planejamento publicado.";
  }
  if ($("stPixInfo")) {
    $("stPixInfo").innerHTML = cfg.chavePix ? `<strong>Chave Pix:</strong> ${escapeHtml(cfg.chavePix)}` : "Chave Pix ainda não configurada.";
  }
  $("btnCopiarPixAluno")?.classList.toggle("hidden", !cfg.chavePix);
  const linkCartaoGeral = safeUrl(cfg.linkCartao);
  if ($("stCartaoBox")) {
    $("stCartaoBox").innerHTML = linkCartaoGeral
      ? `<a href="${linkCartaoGeral}" target="_blank" rel="noopener" class="btn-link success">Pagar com Cartão (InfinitePay)</a>`
      : "";
  }

  const aulasSnap = await getDocs(collection(db, "aulas"));
  const todasAulas = aulasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const aulasDaTurma = todasAulas.filter((a) => normalizarTurmasAula(a).some((t) => turmasAluno.includes(t)));
  const modulos = agruparPorModulo(aulasDaTurma);
  modulosCacheAluno = modulos;

  const renderCardsModulos = (containerId) => {
    const grid = $(containerId);
    if (!grid) return;
    grid.innerHTML =
      modulos
        .map((m) => {
          const temGratis = m.itens.some((a) => a.gratis === true);
          const bloqueado = !alunoAtivo && !temGratis;
          return `
            <div class="capa-card ${bloqueado ? "locked" : ""}" data-open-mod="${escapeHtml(m.nome)}">
              <img class="capa-img" src="${m.capaUrl}" alt="${escapeHtml(m.nome)}" />
              <div class="capa-corpo">
                <div>
                  <h4 class="capa-titulo">${escapeHtml(m.nome)}</h4>
                  <p class="muted">${m.itens.length} aula(s)</p>
                </div>
                <span class="badge ${bloqueado ? "degustacao" : "ativo"}">
                  ${bloqueado ? "Bloqueado na Degustação" : alunoAtivo ? "Liberado" : "Possui aula grátis"}
                </span>
              </div>
            </div>`;
        })
        .join("") || `<p class="muted">Nenhum módulo disponível para ${escapeHtml(turmasAluno.join(", "))}.</p>`;

    grid.querySelectorAll("[data-open-mod]").forEach((card) =>
      card.addEventListener("click", () => abrirModuloAluno(card.dataset.openMod))
    );
  };

  renderCardsModulos("stVisaoModulosGrid");
  renderCardsModulos("stListaModulosGrid");
  await loadRankingAluno();

  const modulosFechadosAtual = modulos.filter((m) =>
    m.itens.every((al) => prog.aula.includes(al.id) && prog.lista.includes(al.id) && prog.resumo.includes(al.id))
  ).length;
  const totalEtapasTurma = aulasDaTurma.length * 3;
  let etapasConcluidasTurma = 0;
  aulasDaTurma.forEach((a) => {
    if (prog.aula.includes(a.id)) etapasConcluidasTurma++;
    if (prog.lista.includes(a.id)) etapasConcluidasTurma++;
    if (prog.resumo.includes(a.id)) etapasConcluidasTurma++;
  });
  const xp = calcularXpDetalhado(aulasDaTurma, prog, modulosFechadosAtual);
  const pctGeral = totalEtapasTurma ? Math.round((etapasConcluidasTurma / totalEtapasTurma) * 100) : 0;
  const { atual, proximo } = calcularNivel(xp);

  if ($("gmNivelTitulo")) $("gmNivelTitulo").textContent = `Nível: ${atual.nome}`;
  if ($("gmSubtitulo")) {
    $("gmSubtitulo").textContent = proximo ? `Faltam ${proximo.min - xp} XP para o nível ${proximo.nome}.` : "Nível máximo!";
  }
  if ($("gmXpBadge")) $("gmXpBadge").textContent = `${xp} XP`;
  if ($("gmPct")) $("gmPct").textContent = `${pctGeral}%`;
  if ($("gmEtapas")) $("gmEtapas").textContent = `${etapasConcluidasTurma}/${totalEtapasTurma}`;
  if ($("gmModulos")) $("gmModulos").textContent = `${modulosFechadosAtual}/${modulos.length}`;
  if ($("gmBar")) $("gmBar").style.width = `${pctGeral}%`;

  if (isAdminPreview || !currentUser) {
    if ($("stPagList")) {
      $("stPagList").innerHTML = `<tr><td colspan="5" class="muted">Pré-visualização ativa: cobranças reais não exibidas.</td></tr>`;
    }
    return;
  }

  const pagSnap = await getDocs(query(collection(db, "pagamentos"), where("aluno_uid", "==", currentUser.uid)));
  const pags = pagSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordem || 99) - (b.ordem || 99));
  const diaEntrada = new Date(currentProfile?.criadoEm || Date.now()).getDate();

  if ($("stPagList")) {
    $("stPagList").innerHTML =
      pags
        .map((p) => {
          const stCalc = classificarStatusPagamento(p, currentProfile);
          const refMes = MESES_2027.find((m) => m.nome === p.mes);
          const vencObj = p.vencimentoIso
            ? new Date(`${p.vencimentoIso}T12:00:00`)
            : refMes
              ? calcularVencimentoMensal(refMes.ano, refMes.mesIdx, diaEntrada)
              : null;
          const link = safeUrl(p.linkCartao) || linkCartaoGeral;
          return `<tr><td>${escapeHtml(p.mes)}</td><td>${formatDateBR(vencObj)}</td><td>R$ ${formatBRL(p.valor)}</td><td><span class="badge ${stCalc}">${stCalc}</span></td><td>${p.status !== "pago" && link ? `<a href="${link}" target="_blank" rel="noopener" class="btn-link sm success">Cartão</a>` : "-"}</td></tr>`;
        })
        .join("") || `<tr><td colspan="5" class="muted">Nenhum lançamento.</td></tr>`;
  }
}

async function loadAdminData() {
  const cfgSnap = await getDoc(doc(db, "config", "geral"));
  const cfg = cfgSnap.exists() ? cfgSnap.data() : {};
  configGeralCache = cfg;

  if ($("cfgMuralSemana")) $("cfgMuralSemana").value = cfg.muralSemana || "";
  if ($("cfgPix")) $("cfgPix").value = cfg.chavePix || "";
  if ($("cfgLinkCartao")) $("cfgLinkCartao").value = cfg.linkCartao || "";
  if ($("cfgSemanaId")) $("cfgSemanaId").value = cfg.semanaId || "";
  if ($("cfgMetaXp")) $("cfgMetaXp").value = cfg.metaXp || 100;
  if ($("cfgPlanejamentoTexto")) $("cfgPlanejamentoTexto").value = cfg.planejamentoTexto || "";

  const aulasSnap = await getDocs(collection(db, "aulas"));
  const todasAulas = aulasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  atualizarListaModulosUI(todasAulas);

  const filtroTurma = $("filtroAdminTurma")?.value || "TODAS";
  const aulasFiltradas = filtroTurma === "TODAS" ? todasAulas : todasAulas.filter((a) => normalizarTurmasAula(a).includes(filtroTurma));
  const modulos = agruparPorModulo(aulasFiltradas);

  if ($("adAulasList")) {
    $("adAulasList").innerHTML =
      modulos
        .map(
          (mod) => `
          <div class="modulo-bloco-admin">
            <div class="row" style="margin-bottom: 10px;">
              <div><span class="badge xp">Módulo</span><h4 style="margin: 4px 0 0 0;">${escapeHtml(mod.nome)}</h4></div>
              <span class="badge xp">${mod.itens.length} aula(s)</span>
            </div>
            ${mod.itens
              .map(
                (a) => `
                <div class="bloco-trilha row" data-aula-id="${a.id}">
                  <div>
                    <strong>${escapeHtml(a.titulo)}</strong>
                    ${a.gratis ? `<span class="badge ativo">Grátis</span>` : ""}
                    <br><span class="muted">${escapeHtml(normalizarTurmasAula(a).join(" • "))}</span>
                  </div>
                  <div class="actions">
                    <button type="button" class="danger sm btn-del-aula">Excluir</button>
                  </div>
                </div>`
              )
              .join("")}
          </div>`
        )
        .join("") || `<p class="muted">Nenhuma aula encontrada.</p>`;

    $("adAulasList").querySelectorAll(".btn-del-aula").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const id = btn.closest("[data-aula-id]").dataset.aulaId;
        if (confirm("Excluir esta aula?")) {
          await deleteDoc(doc(db, "aulas", id));
          await loadAdminData();
        }
      })
    );
  }

  const usersSnap = await getDocs(collection(db, "usuarios"));
  const alunosMap = new Map();
  const contagemBancas = Object.fromEntries(BANCAS_GERAL.map((b) => [b, 0]));
  if ($("pagAluno")) $("pagAluno").innerHTML = "";
  if ($("adAlunosList")) $("adAlunosList").innerHTML = "";

  usersSnap.forEach((d) => {
    const u = d.data();
    if (u.role === "admin") return; // admin fora da lista e das estatísticas
    alunosMap.set(d.id, u);
    const bancas = normalizarBancasUsuario(u);
    bancas.forEach((b) => {
      if (contagemBancas[b] !== undefined) contagemBancas[b]++;
    });

    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = u.nome || u.email || d.id;
    $("pagAluno")?.appendChild(opt);

    if ($("adAlunosList")) {
      const isAtivo = u.ativo === true;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(u.nome)}</strong><br><span class="muted">${u.whatsapp ? formatPhone(u.whatsapp) : "Sem WhatsApp"}</span></td>
        <td>${escapeHtml(normalizarTurmasUsuario(u).join(" • "))}${bancas.length ? `<br><span class="muted">${escapeHtml(bancas.join(", "))}</span>` : ""}</td>
        <td>${formatDateBR(new Date(u.criadoEm || Date.now()))}</td>
        <td>${u.ultimoAcesso ? formatDateBR(new Date(u.ultimoAcesso)) : "-"}</td>
        <td><span class="badge ${isAtivo ? "ativo" : "degustacao"}">${isAtivo ? "Ativo" : "Degustação"}</span></td>
        <td class="actions"><button type="button" class="sm ${isAtivo ? "secondary" : "success"}">${isAtivo ? "Degustação" : "Liberar"}</button></td>`;
      tr.querySelector("button").addEventListener("click", async () => {
        await updateDoc(doc(db, "usuarios", d.id), { ativo: !isAtivo });
        await loadAdminData();
      });
      $("adAlunosList").appendChild(tr);
    }
  });

  // Resumo de quantitativo por banca dentro da turma Geral
  let resumoEl = $("resumoBancasGeral");
  if (!resumoEl && $("adAlunosList")) {
    resumoEl = document.createElement("div");
    resumoEl.id = "resumoBancasGeral";
    resumoEl.className = "muted";
    resumoEl.style.marginBottom = "10px";
    $("adAlunosList").closest("table")?.insertAdjacentElement("beforebegin", resumoEl);
  }
  if (resumoEl) {
    resumoEl.innerHTML = `<strong>Bancas na turma Geral:</strong> ${BANCAS_GERAL.map((b) => `${b}: <b>${contagemBancas[b]}</b>`).join(" • ")}`;
  }

  const pagSnap = await getDocs(collection(db, "pagamentos"));
  const pags = pagSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const mesFiltroArrec = $("filtroMesArrecadacao")?.value || MESES_2027[0].nome;
  let arrecadadoMes = 0;
  let arrecadadoAno = 0;
  let pagosQtd = 0;
  let vencQtd = 0;
  let atrasQtd = 0;
  let atrasVal = 0;
  let pendQtd = 0;
  let pendVal = 0;

  ultimoRelatorioCsv = [];
  if ($("adPagList")) $("adPagList").innerHTML = "";

  pags.forEach((p) => {
    const al = alunosMap.get(p.aluno_uid) || {};
    const stCalc = classificarStatusPagamento(p, al);
    const diaEntrada = new Date(al.criadoEm || Date.now()).getDate();
    const refMes = MESES_2027.find((m) => m.nome === p.mes);
    const vencStr = p.vencimentoIso
      ? formatDateBR(new Date(`${p.vencimentoIso}T12:00:00`))
      : refMes
        ? formatDateBR(calcularVencimentoMensal(refMes.ano, refMes.mesIdx, diaEntrada))
        : "-";
    const val = Number(p.valor) || 0;

    if (stCalc === "pago") {
      pagosQtd++;
      arrecadadoAno += val;
      if (p.mes === mesFiltroArrec) arrecadadoMes += val;
    } else {
      pendQtd++;
      pendVal += val;
      if (stCalc === "vencendo") vencQtd++;
      if (stCalc === "atrasado") {
        atrasQtd++;
        atrasVal += val;
      }
    }

    ultimoRelatorioCsv.push({
      aluno: p.aluno_nome || p.aluno_uid,
      whatsapp: al.whatsapp ? formatPhone(al.whatsapp) : "",
      mes: p.mes,
      vencimento: vencStr,
      valor: formatBRL(val),
      status: stCalc
    });

    if ($("adPagList")) {
      const tr = document.createElement("tr");
      const msgCob = montarMensagemCobranca(p.aluno_nome || "Aluno", p.mes, val, vencStr, stCalc, p.linkCartao);
      tr.innerHTML = `
        <td><strong>${escapeHtml(p.aluno_nome || p.aluno_uid)}</strong></td>
        <td>${escapeHtml(p.mes)}</td>
        <td>${vencStr}</td>
        <td>R$ ${formatBRL(val)}</td>
        <td><span class="badge ${stCalc}">${stCalc}</span></td>
        <td class="actions">
          ${p.status !== "pago" ? `<button type="button" class="sm wpp btn-wpp-cob">WhatsApp</button>` : ""}
          <button type="button" class="sm ${p.status === "pago" ? "secondary" : "success"} btn-toggle-pago">${p.status === "pago" ? "Pendente" : "Marcar pago"}</button>
        </td>`;
      tr.querySelector(".btn-wpp-cob")?.addEventListener("click", () => abrirWhatsAppSeguro(al.whatsapp, msgCob));
      tr.querySelector(".btn-toggle-pago")?.addEventListener("click", async () => {
        const proximoStatus = p.status === "pago" ? "pendente" : "pago";
        await updateDoc(doc(db, "pagamentos", p.id), {
          status: proximoStatus,
          pagoEm: proximoStatus === "pago" ? Date.now() : null
        });
        await loadAdminData();
      });
      $("adPagList").appendChild(tr);
    }
  });

  if ($("kpiArrecadadoMes")) $("kpiArrecadadoMes").textContent = `R$ ${formatBRL(arrecadadoMes)}`;
  if ($("kpiArrecadadoMesLbl")) $("kpiArrecadadoMesLbl").textContent = mesFiltroArrec;
  if ($("kpiArrecadadoAno")) $("kpiArrecadadoAno").textContent = `R$ ${formatBRL(arrecadadoAno)}`;
  if ($("kpiPagosQtd")) $("kpiPagosQtd").textContent = `${pagosQtd} pago(s)`;
  if ($("kpiVencendoQtd")) $("kpiVencendoQtd").textContent = vencQtd;
  if ($("kpiAtrasadosQtd")) $("kpiAtrasadosQtd").textContent = atrasQtd;
  if ($("kpiAtrasadosValor")) $("kpiAtrasadosValor").textContent = `R$ ${formatBRL(atrasVal)}`;
  if ($("kpiPendentesValor")) $("kpiPendentesValor").textContent = `R$ ${formatBRL(pendVal)}`;
  if ($("kpiPendentesQtd")) $("kpiPendentesQtd").textContent = `${pendQtd} lançamento(s)`;
}

async function carregarSessaoUsuario(user) {
  try {
    currentUser = user;
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (!snap.exists()) {
      showLoginError(`Perfil não encontrado em usuarios/${user.uid}.`);
      setLoginLoading(false);
      setRegisterLoading(false);
      return;
    }
    currentProfile = { uid: user.uid, ...snap.data() };
    isAdminPreview = false;
    if ($("userLabel")) $("userLabel").textContent = `${currentProfile.nome || user.email} (${currentProfile.role})`;
    $("loginView")?.classList.add("hidden");
    $("appView")?.classList.remove("hidden");
    setLoginLoading(false);
    setRegisterLoading(false);

    if (currentProfile.role === "admin") {
      pararMonitoramentoAcesso();
      $("btnPreviewStudent")?.classList.remove("hidden");
      if ($("btnPreviewStudent")) $("btnPreviewStudent").textContent = "Ver como aluno";
      $("adminPanel")?.classList.remove("hidden");
      $("studentPanel")?.classList.add("hidden");
      atualizarBannerPreview();
      await loadAdminData();
    } else {
      $("btnPreviewStudent")?.classList.add("hidden");
      $("studentPanel")?.classList.remove("hidden");
      $("adminPanel")?.classList.add("hidden");
      atualizarBannerPreview();
      iniciarMonitoramentoAcesso();
      await loadStudentData();
    }
  } catch (e) {
    showLoginError(`Erro ao carregar perfil: ${e.message || e.code}`);
    setLoginLoading(false);
    setRegisterLoading(false);
  }
}

initSeletoresFixos();

try {
  const salvo = localStorage.getItem(LAST_EMAIL_KEY);
  if (salvo && $("loginEmail")) $("loginEmail").value = salvo;
} catch (_) {}

$("regTurma")?.addEventListener("change", atualizarVisibilidadeBancasCadastro);

$("tabLoginBtn")?.addEventListener("click", () => {
  $("tabLoginBtn").classList.add("active");
  $("tabRegisterBtn")?.classList.remove("active");
  $("loginForm")?.classList.remove("hidden");
  $("registerForm")?.classList.add("hidden");
});
$("tabRegisterBtn")?.addEventListener("click", () => {
  $("tabRegisterBtn").classList.add("active");
  $("tabLoginBtn")?.classList.remove("active");
  $("registerForm")?.classList.remove("hidden");
  $("loginForm")?.classList.add("hidden");
  atualizarVisibilidadeBancasCadastro();
});

$("btnPreviewStudent")?.addEventListener("click", alternarVisaoAdminAluno);
$("btnExitPreview")?.addEventListener("click", alternarVisaoAdminAluno);
$("btnTogglePreviewMode")?.addEventListener("click", async () => {
  if (!isAdminPreview) return;
  previewAsAtivo = !previewAsAtivo;
  atualizarBannerPreview();
  await loadStudentData();
});
$("previewTurmaSelect")?.addEventListener("change", async (e) => {
  previewTurma = e.target.value;
  atualizarBannerPreview();
  await loadStudentData();
});

document.querySelectorAll("[data-st-tab]").forEach((btn) =>
  btn.addEventListener("click", () => setStudentTab(btn.dataset.stTab))
);
$("btnIrModulos")?.addEventListener("click", () => setStudentTab("modulos"));
$("btnVoltarModulos")?.addEventListener("click", mostrarNivelModulos);
$("btnVoltarTodosModulos")?.addEventListener("click", mostrarNivelModulos);
$("btnVoltarParaModulo")?.addEventListener("click", () => {
  if (moduloAtivoNome) abrirModuloAluno(moduloAtivoNome);
  else mostrarNivelModulos();
});

document.querySelectorAll("[data-tab]").forEach((btn) =>
  btn.addEventListener("click", () => setAdminTab(btn.dataset.tab))
);

$("filtroAdminTurma")?.addEventListener("change", () => loadAdminData());
$("filtroMesArrecadacao")?.addEventListener("change", () => loadAdminData());

$("btnCopiarPixAluno")?.addEventListener("click", async () => {
  if (!configGeralCache.chavePix) return;
  try {
    await navigator.clipboard.writeText(configGeralCache.chavePix);
    showMsg("msgPixCopiado", "Chave Pix copiada!");
  } catch (_) {}
});

$("loginForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("loginEmail")?.value.trim();
  const senha = $("loginSenha")?.value;
  if (!email || !senha) return showLoginError("Preencha e-mail e senha.");
  setLoginLoading(true);
  try {
    await signInWithEmailAndPassword(auth, email, senha);
    try { localStorage.setItem(LAST_EMAIL_KEY, email); } catch (_) {}
  } catch (e) {
    showLoginError(`Erro ao entrar: ${e.message || e.code}`);
    setLoginLoading(false);
  }
});

// Cadastro sem CPF, com bancas clicáveis se turma == Geral
$("registerForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const nome = $("regNome")?.value.trim();
  const whatsapp = cleanPhone($("regWhatsapp")?.value);
  const turma = $("regTurma")?.value || "Geral";
  const bancas = turma === "Geral" ? getCheckedValues("regBancasChecks") : [];
  const email = $("regEmail")?.value.trim();
  const senha = $("regSenha")?.value;

  if (!nome || !email || !whatsapp || (senha || "").length < 6) {
    return showLoginError("Preencha todos os campos obrigatórios (senha mín. 6 caracteres).");
  }
  if (turma === "Geral" && bancas.length === 0) {
    return showLoginError("Na turma Geral, marque pelo menos um vestibular pretendido.");
  }

  isRegistering = true;
  setRegisterLoading(true);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, senha);
    await setDoc(doc(db, "usuarios", cred.user.uid), {
      nome,
      whatsapp,
      email,
      turmas: [turma],
      bancas,
      role: "aluno",
      ativo: false,
      progressoAula: [],
      progressoLista: [],
      progressoResumo: [],
      acertosLista: {},
      concluidas: [],
      xpSemana: 0,
      metasConcluidas: [],
      criadoEm: Date.now()
    });
    isRegistering = false;
    await carregarSessaoUsuario(cred.user);
  } catch (e) {
    isRegistering = false;
    setRegisterLoading(false);
    showLoginError(`Erro ao criar conta: ${e.message || e.code}`);
  }
});

$("btnAddAula")?.addEventListener("click", async () => {
  const titulo = $("aulaTitulo")?.value.trim();
  const modulo = $("aulaModulo")?.value.trim() || "Módulo Geral";
  const turmasSel = getCheckedValues("aulaTurmasChecks");

  if (!titulo) return showMsg("aulaMsg", "Informe o título da aula.", "err");
  if (!turmasSel.length) return showMsg("aulaMsg", "Selecione pelo menos uma turma.", "err");

  try {
    const urlModUp = await uploadCapaModuloSeHouver();
    await addDoc(collection(db, "aulas"), {
      titulo,
      modulo,
      turmas: turmasSel,
      moduloCapaUrl: urlModUp || safeUrl($("moduloCapaUrl")?.value),
      youtubeUrl: safeUrl($("aulaYoutube")?.value),
      pdfUrl: safeUrl($("aulaPdf")?.value),
      totalQuestoesLista: Math.max(1, Number($("aulaTotalQuestoesLista")?.value) || 10),
      resumoPdfUrl: safeUrl($("aulaResumoPdf")?.value),
      gratis: Boolean($("aulaGratis")?.checked),
      metaSemana: Boolean($("aulaMetaSemana")?.checked),
      criadoEm: Date.now()
    });
    showMsg("aulaMsg", "Aula publicada!");
    await loadAdminData();
  } catch (e) {
    showMsg("aulaMsg", `Erro: ${e.message || e.code}`, "err");
  }
});

$("btnExportarCsv")?.addEventListener("click", () => {
  if (!ultimoRelatorioCsv.length) return alert("Sem dados para exportar.");
  const header = "Aluno;WhatsApp;Mes;Vencimento;Valor;Status";
  const lines = ultimoRelatorioCsv.map((r) =>
    [r.aluno, r.whatsapp, r.mes, r.vencimento, r.valor, r.status]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(";")
  );
  const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "relatorio_salinha_2027.csv";
  a.click();
  URL.revokeObjectURL(url);
});

$("btnLogout")?.addEventListener("click", () => {
  pararMonitoramentoAcesso();
  isAdminPreview = false;
  signOut(auth);
});

onAuthStateChanged(auth, async (user) => {
  if (isRegistering) return;
  if (!user) {
    pararMonitoramentoAcesso();
    currentUser = null;
    currentProfile = null;
    isAdminPreview = false;
    $("btnPreviewStudent")?.classList.add("hidden");
    $("loginView")?.classList.remove("hidden");
    $("appView")?.classList.add("hidden");
    return;
  }
  await carregarSessaoUsuario(user);
});
