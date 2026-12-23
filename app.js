import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCLxPdVbJipY4POflZMSTbm5ZgW2SnViog",
  authDomain: "salinhadegeografia2027.firebaseapp.com",
  projectId: "salinhadegeografia2027",
  storageBucket: "salinhadegeografia2027.firebasestorage.app",
  messagingSenderId: "953871366365",
  appId: "1:953871366365:web:b27df790205438ebd4c334",
  measurementId: "G-VBE80L0RTW"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const state = {
  user: null,
  profile: null,
  config: null,
  aulas: null,
  ranking: null,
  alunos: null
};

const $ = (id) => document.getElementById(id);

function showToast(msg, isError = false) {
  const el = $("toast");
  el.textContent = msg;
  el.style.borderColor = isError ? "#dc2626" : "#2563eb";
  el.hidden = false;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => (el.hidden = true), 4200);
}

function humanError(err, fallback) {
  if (!navigator.onLine || err?.code === "unavailable") return "Sem conexão. Verifique sua internet e tente novamente.";
  if (err?.code === "permission-denied") return "Permissão negada para essa ação.";
  return fallback;
}

async function runLocked(btn, fn) {
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  try {
    return await fn();
  } finally {
    btn.disabled = false;
  }
}

document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const isLogin = btn.dataset.authTab === "login";
    $("form-login").hidden = !isLogin;
    $("form-register").hidden = isLogin;
  });
});

function bindTabs(attr, prefix) {
  document.querySelectorAll(`[${attr}]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const key = btn.getAttribute(attr);
      document.querySelectorAll(`[id^="${prefix}"]`).forEach((div) => (div.hidden = true));
      $(`${prefix}${key}`).hidden = false;
    });
  });
}
bindTabs("data-stu-tab", "stu-tab-");
bindTabs("data-adm-tab", "adm-tab-");

async function loadConfig(force = false) {
  if (state.config && !force) return state.config;
  const snap = await getDoc(doc(db, "config", "geral"));
  state.config = snap.exists() ? snap.data() : { mural: "Bem-vindo à Salinha de Geografia 2027!", semanaId: "Semana 1" };
  $("mural-text").textContent = state.config.mural || "Bem-vindo à Salinha de Geografia 2027!";
  $("semana-label").textContent = state.config.semanaId || "Semana 1";
  $("cfg-mural").value = state.config.mural || "";
  $("cfg-semana").value = state.config.semanaId || "Semana 1";
  return state.config;
}

async function loadAulas(force = false) {
  if (state.aulas && !force) return state.aulas;
  const snap = await getDocs(collection(db, "aulas"));
  state.aulas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  state.aulas.sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  return state.aulas;
}

$("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  await runLocked(btn, async () => {
    try {
      await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-pass").value);
    } catch (err) {
      showToast(humanError(err, "E-mail ou senha inválidos."), true);
    }
  });
});

$("form-register").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  await runLocked(btn, async () => {
    const nome = $("reg-nome").value.trim();
    const whatsapp = $("reg-whats").value.trim();
    const turma = $("reg-turma").value;
    const email = $("reg-email").value.trim();
    const pass = $("reg-pass").value;

    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const uid = cred.user.uid;
      await setDoc(doc(db, "usuarios", uid), {
        nome,
        whatsapp,
        email,
        turma,
        role: "aluno",
        ativo: false,
        xpGeral: 0,
        xpSemana: 0,
        concluidas: [],
        versoesConcluidas: {},
        notasSimulado: {},
        criadoEm: Date.now()
      });
      await setDoc(doc(db, "ranking", uid), { nome, turma, xpGeral: 0, xpSemana: 0 });
      showToast("Cadastro criado! Aguarde liberação do professor.");
    } catch (err) {
      showToast(humanError(err, "Erro ao criar conta."), true);
    }
  });
});

$("btn-logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  await loadConfig();
  state.user = user;

  if (!user) {
    $("topbar-actions").hidden = true;
    $("view-auth").hidden = false;
    $("view-student").hidden = true;
    $("view-admin").hidden = true;
    return;
  }

  const profSnap = await getDoc(doc(db, "usuarios", user.uid));
  if (!profSnap.exists()) {
    showToast("Perfil não encontrado no Firestore.", true);
    return;
  }
  state.profile = { id: user.uid, ...profSnap.data() };
  $("topbar-actions").hidden = false;
  $("user-badge").textContent = `${state.profile.nome} (${state.profile.role})`;
  $("view-auth").hidden = true;

  if (state.profile.role === "admin") {
    $("view-admin").hidden = false;
    $("view-student").hidden = true;
    await initAdmin();
  } else {
    $("view-student").hidden = false;
    $("view-admin").hidden = true;
    await initStudent();
  }
});

async function initStudent() {
  $("stu-xp-pill").textContent = `XP Semana: ${state.profile.xpSemana || 0} | Geral: ${state.profile.xpGeral || 0}`;
  const aulas = await loadAulas();
  renderStudentAulas(aulas);
  await loadRanking();
  await loadStudentDuvidas();
}

function filterStudentAulas() {
  const term = $("stu-search").value.toLowerCase();
  const foco = $("stu-foco").value.toLowerCase();
  const filtered = (state.aulas || []).filter((a) => {
    const matchText =
      (a.titulo || "").toLowerCase().includes(term) ||
      (a.modulo || "").toLowerCase().includes(term) ||
      (a.foco || "").toLowerCase().includes(term);
    const matchFoco = !foco || (a.foco || "").toLowerCase().includes(foco);
    return matchText && matchFoco;
  });
  renderStudentAulas(filtered);
}
$("stu-search").addEventListener("input", filterStudentAulas);
$("stu-foco").addEventListener("change", filterStudentAulas);

function renderStudentAulas(list) {
  const container = $("stu-aulas-list");
  container.innerHTML = "";
  const concluidas = state.profile.concluidas || [];
  const versoes = state.profile.versoesConcluidas || {};
  const notas = state.profile.notasSimulado || {};

  list.forEach((a) => {
    const liberada = a.gratis || state.profile.ativo;
    const done = concluidas.includes(a.id);
    const versaoAtual = a.versaoMaterial || 1;
    const atualizadoAviso = done && (versoes[a.id] || 1) < versaoAtual;

    const el = document.createElement("div");
    el.className = "aula-card";
    const coverStyle = a.capaUrl ? `style="background-image:url('${a.capaUrl}')"` : "";
    const notaAtual = notas[a.id] || "";
    el.innerHTML = `
      <div class="aula-cover" ${coverStyle}>${a.modulo || "Geografia"}</div>
      <div class="aula-body">
        <strong>${a.titulo}</strong>
        <span class="muted">${a.foco ? a.foco + " • " : ""}${a.gratis ? "Gratuita" : "Turma completa"}${a.metaSemana ? " • Meta" : ""}</span>
        ${atualizadoAviso ? `<span class="pill pill-warn">Material atualizado</span>` : ""}
        <div class="aula-actions">
          ${liberada && a.youtubeUrl ? `<a class="btn btn-primary" href="${a.youtubeUrl}" target="_blank" rel="noopener">Assistir</a>` : ""}
          ${liberada && a.pdfUrl ? `<a class="btn btn-ghost" href="${a.pdfUrl}" target="_blank" rel="noopener">Lista PDF</a>` : ""}
          ${liberada && a.resumoUrl ? `<a class="btn btn-ghost" href="${a.resumoUrl}" target="_blank" rel="noopener">Resumo</a>` : ""}
          ${liberada ? `<button class="btn ${done ? "btn-ok" : "btn-ghost"}" data-done="${a.id}">${done ? "Concluída" : "Concluir (+10 XP)"}</button>` : `<span class="pill pill-warn">Aguardando ativação</span>`}
        </div>
        ${liberada ? `<input type="text" class="muted" data-nota="${a.id}" value="${notaAtual}" placeholder="Nota privada de simulado/tempo..." />` : ""}
      </div>
    `;

    const btnDone = el.querySelector("[data-done]");
    if (btnDone) btnDone.addEventListener("click", () => concluirAula(a, btnDone));

    const inpNota = el.querySelector("[data-nota]");
    if (inpNota) {
      inpNota.addEventListener("change", async () => {
        const next = { ...(state.profile.notasSimulado || {}), [a.id]: inpNota.value.trim() };
        await updateDoc(doc(db, "usuarios", state.user.uid), { notasSimulado: next });
        state.profile.notasSimulado = next;
        showToast("Nota privada salva.");
      });
    }
    container.appendChild(el);
  });
}

async function concluirAula(aula, btn) {
  await runLocked(btn, async () => {
    const concluidas = [...(state.profile.concluidas || [])];
    const versoes = { ...(state.profile.versoesConcluidas || {}), [aula.id]: aula.versaoMaterial || 1 };
    const jaFez = concluidas.includes(aula.id);
    if (!jaFez) concluidas.push(aula.id);

    const ganho = jaFez ? 0 : 10;
    const xpGeral = (state.profile.xpGeral || 0) + ganho;
    const xpSemana = (state.profile.xpSemana || 0) + ganho;

    try {
      await updateDoc(doc(db, "usuarios", state.user.uid), { concluidas, versoesConcluidas: versoes, xpGeral, xpSemana });
      await setDoc(doc(db, "ranking", state.user.uid), { nome: state.profile.nome, turma: state.profile.turma, xpGeral, xpSemana }, { merge: true });
      state.profile.concluidas = concluidas;
      state.profile.versoesConcluidas = versoes;
      state.profile.xpGeral = xpGeral;
      state.profile.xpSemana = xpSemana;
      $("stu-xp-pill").textContent = `XP Semana: ${xpSemana} | Geral: ${xpGeral}`;
      filterStudentAulas();
      await loadRanking(true);
      showToast(ganho ? "+10 XP registrados!" : "Versão do material confirmada.");
    } catch (err) {
      showToast(humanError(err, "Falha ao registrar conclusão."), true);
    }
  });
}

async function loadRanking(force = false) {
  if (!state.ranking || force) {
    const snap = await getDocs(collection(db, "ranking"));
    state.ranking = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    state.ranking.sort((a, b) => (b.xpSemana || 0) - (a.xpSemana || 0));
  }
  $("stu-ranking-list").innerHTML = state.ranking
    .map((r, i) => `<div class="list-item"><div><strong>#${i + 1} ${r.nome}</strong><div class="muted">${r.turma || ""}</div></div><span class="pill">${r.xpSemana || 0} XP semana • ${r.xpGeral || 0} geral</span></div>`)
    .join("");
}

$("form-duvida").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  await runLocked(btn, async () => {
    const texto = $("duvida-texto").value.trim();
    if (!texto) return;
    await addDoc(collection(db, "duvidas"), { aluno_uid: state.user.uid, aluno_nome: state.profile.nome, texto, resposta: "", criadoEm: Date.now() });
    $("duvida-texto").value = "";
    showToast("Dúvida enviada!");
    await loadStudentDuvidas();
  });
});

async function loadStudentDuvidas() {
  const q = query(collection(db, "duvidas"), where("aluno_uid", "==", state.user.uid));
  const snap = await getDocs(q);
  const el = $("stu-duvidas-list");
  el.innerHTML = snap.empty
    ? `<p class="muted">Nenhuma dúvida enviada ainda.</p>`
    : snap.docs.map((d) => {
        const item = d.data();
        return `<div class="list-item"><div><strong>${item.texto}</strong><div class="muted">${item.resposta ? "Resposta: " + item.resposta : "Aguardando resposta..."}</div></div></div>`;
      }).join("");
}

async function initAdmin() {
  await loadAulas(true);
  renderAdminAulas();
  await loadAdminAlunos();
  await loadAdminDuvidas();
}

function resetAulaForm() {
  $("form-aula").reset();
  $("aula-id").value = "";
  $("aula-form-title").textContent = "Nova aula";
  $("btn-save-aula").textContent = "Publicar aula";
  $("btn-cancel-edit").hidden = true;
}
$("btn-cancel-edit").addEventListener("click", resetAulaForm);

$("form-aula").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  await runLocked(btn, async () => {
    const id = $("aula-id").value;
    const atual = (state.aulas || []).find((a) => a.id === id);
    const versaoAnterior = atual?.versaoMaterial || 1;
    const versaoMaterial = $("aula-atualizou-material").checked ? versaoAnterior + 1 : versaoAnterior;

    const payload = {
      titulo: $("aula-titulo").value.trim(),
      modulo: $("aula-modulo").value.trim(),
      foco: $("aula-foco").value.trim(),
      youtubeUrl: $("aula-yt").value.trim(),
      pdfUrl: $("aula-pdf").value.trim(),
      resumoUrl: $("aula-resumo").value.trim(),
      capaUrl: $("aula-capa").value.trim(),
      questoes: Number($("aula-questoes").value || 0),
      turmas: $("aula-turmas").value.split(",").map((t) => t.trim()).filter(Boolean),
      gratis: $("aula-gratis").checked,
      metaSemana: $("aula-meta").checked,
      versaoMaterial,
      atualizadoEm: Date.now(),
      editadoPor: state.user.email || state.user.uid
    };

    try {
      if (id) {
        await updateDoc(doc(db, "aulas", id), payload);
        showToast("Aula atualizada!");
      } else {
        await addDoc(collection(db, "aulas"), { ...payload, versaoMaterial: 1, criadoEm: Date.now() });
        showToast("Aula publicada!");
      }
      resetAulaForm();
      await loadAulas(true);
      renderAdminAulas();
    } catch (err) {
      showToast(humanError(err, "Erro ao salvar aula."), true);
    }
  });
});

function renderAdminAulas() {
  const el = $("adm-aulas-list");
  el.innerHTML = "";
  (state.aulas || []).forEach((a) => {
    const row = document.createElement("div");
    row.className = "list-item";
    const dt = a.atualizadoEm ? new Date(a.atualizadoEm).toLocaleDateString("pt-BR") : "";
    row.innerHTML = `
      <div>
        <strong>${a.titulo}</strong>
        <div class="muted">${a.modulo || ""}${a.foco ? " • " + a.foco : ""} • v${a.versaoMaterial || 1}${dt ? " • editada " + dt : ""}</div>
      </div>
      <div class="aula-actions">
        <button class="btn btn-primary" data-edit="${a.id}">Editar</button>
        <button class="btn btn-danger" data-del="${a.id}">Excluir</button>
      </div>
    `;
    row.querySelector("[data-edit]").addEventListener("click", () => {
      $("aula-id").value = a.id;
      $("aula-titulo").value = a.titulo || "";
      $("aula-modulo").value = a.modulo || "";
      $("aula-foco").value = a.foco || "";
      $("aula-yt").value = a.youtubeUrl || "";
      $("aula-pdf").value = a.pdfUrl || "";
      $("aula-resumo").value = a.resumoUrl || "";
      $("aula-capa").value = a.capaUrl || "";
      $("aula-questoes").value = a.questoes || 0;
      $("aula-turmas").value = (a.turmas || []).join(", ");
      $("aula-gratis").checked = Boolean(a.gratis);
      $("aula-meta").checked = Boolean(a.metaSemana);
      $("aula-atualizou-material").checked = false;
      $("aula-form-title").textContent = "Editando aula";
      $("btn-save-aula").textContent = "Salvar alterações";
      $("btn-cancel-edit").hidden = false;
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    row.querySelector("[data-del]").addEventListener("click", async () => {
      if (!confirm(`Excluir "${a.titulo}"?`)) return;
      await deleteDoc(doc(db, "aulas", a.id));
      await loadAulas(true);
      renderAdminAulas();
      showToast("Aula excluída.");
    });
    el.appendChild(row);
  });
}

async function loadAdminAlunos() {
  const snap = await getDocs(collection(db, "usuarios"));
  state.alunos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((u) => u.role !== "admin");
  renderAdminAlunos();
}
$("adm-filtro-turma").addEventListener("change", renderAdminAlunos);
$("adm-filtro-status").addEventListener("change", renderAdminAlunos);

function renderAdminAlunos() {
  const turma = $("adm-filtro-turma").value;
  const status = $("adm-filtro-status").value;
  const list = (state.alunos || []).filter((u) => {
    const okTurma = turma === "todas" || u.turma === turma;
    const okStatus = status === "todos" || (status === "ativo" ? u.ativo : !u.ativo);
    return okTurma && okStatus;
  });

  const el = $("adm-alunos-list");
  el.innerHTML = "";
  list.forEach((u) => {
    const row = document.createElement("div");
    row.className = "list-item";
    row.innerHTML = `
      <div>
        <strong>${u.nome}</strong> <span class="pill ${u.ativo ? "pill-ok" : "pill-warn"}">${u.ativo ? "Ativo" : "Pendente"}</span>
        <div class="muted">${u.email} • ${u.whatsapp || ""} • ${u.turma || ""}</div>
        <div class="muted">XP Semana: ${u.xpSemana || 0} | XP Geral: ${u.xpGeral || 0}</div>
      </div>
      <div class="aula-actions">
        <button class="btn ${u.ativo ? "btn-ghost" : "btn-ok"}" data-toggle="${u.id}">${u.ativo ? "Pausar" : "Ativar"}</button>
        <button class="btn btn-ghost" data-copy="${u.id}">Copiar aviso</button>
      </div>
    `;
    row.querySelector("[data-toggle]").addEventListener("click", async (ev) => {
      await runLocked(ev.target, async () => {
        await updateDoc(doc(db, "usuarios", u.id), { ativo: !u.ativo });
        u.ativo = !u.ativo;
        renderAdminAlunos();
        showToast(`Aluno ${u.ativo ? "ativado" : "pausado"}.`);
      });
    });
    row.querySelector("[data-copy]").addEventListener("click", async () => {
      const msg = `Olá, ${u.nome}! Passando para lembrar do acompanhamento da Salinha de Geografia 2027 (${u.turma || "sua turma"}). Qualquer dúvida, estou à disposição.`;
      await navigator.clipboard?.writeText(msg).catch(() => {});
      showToast("Aviso copiado para o WhatsApp.");
    });
    el.appendChild(row);
  });
}

$("btn-reset-xp").addEventListener("click", async () => {
  const btn = $("btn-reset-xp");
  await runLocked(btn, async () => {
    if (!confirm("Tem certeza que deseja zerar o XP semanal de TODOS os alunos? O XP geral será mantido.")) return;
    const novaSemana = prompt("Nome da nova semana:", state.config?.semanaId || "Semana 2");
    if (!novaSemana) return;

    try {
      const batch = writeBatch(db);
      const rankSnap = await getDocs(collection(db, "ranking"));
      rankSnap.forEach((d) => batch.update(doc(db, "ranking", d.id), { xpSemana: 0 }));

      const userSnap = await getDocs(collection(db, "usuarios"));
      userSnap.forEach((d) => batch.update(doc(db, "usuarios", d.id), { xpSemana: 0 }));

      batch.set(doc(db, "config", "geral"), { semanaId: novaSemana, atualizadoEm: Date.now() }, { merge: true });
      await batch.commit();

      await loadConfig(true);
      await loadAdminAlunos();
      showToast(`XP semanal zerado! Nova semana: ${novaSemana}`);
    } catch (err) {
      showToast(humanError(err, "Erro ao zerar XP."), true);
    }
  });
});

async function loadAdminDuvidas() {
  const snap = await getDocs(collection(db, "duvidas"));
  const el = $("adm-duvidas-list");
  el.innerHTML = "";
  snap.docs.forEach((d) => {
    const item = d.data();
    const row = document.createElement("div");
    row.className = "list-item";
    row.innerHTML = `
      <div><strong>${item.aluno_nome}: ${item.texto}</strong><div class="muted">${item.resposta ? "Respondida: " + item.resposta : "Sem resposta"}</div></div>
      <button class="btn btn-primary" data-resp="${d.id}">Responder</button>
    `;
    row.querySelector("[data-resp]").addEventListener("click", async () => {
      const resp = prompt("Resposta para o aluno:", item.resposta || "");
      if (resp === null) return;
      await updateDoc(doc(db, "duvidas", d.id), { resposta: resp });
      await loadAdminDuvidas();
      showToast("Resposta salva!");
    });
    el.appendChild(row);
  });
}

$("form-config").addEventListener("submit", async (e) => {
  e.preventDefault();
  await setDoc(doc(db, "config", "geral"), { mural: $("cfg-mural").value.trim(), semanaId: $("cfg-semana").value.trim() }, { merge: true });
  await loadConfig(true);
  showToast("Configurações salvas!");
});

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

$("btn-export-json").addEventListener("click", () => {
  const data = JSON.stringify({ config: state.config, aulas: state.aulas, alunos: state.alunos }, null, 2);
  downloadFile("salinha-2027-backup.json", data, "application/json");
});

$("btn-export-csv").addEventListener("click", () => {
  const rows = [["Nome", "Email", "WhatsApp", "Turma", "Ativo", "XP Semana", "XP Geral"]];
  (state.alunos || []).forEach((u) =>
    rows.push([u.nome, u.email, u.whatsapp || "", u.turma || "", u.ativo ? "sim" : "nao", u.xpSemana || 0, u.xpGeral || 0])
  );
  const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
  downloadFile("alunos-salinha-2027.csv", csv, "text/csv;charset=utf-8;");
});
