// Roteador por hash e inicialização do app.

import { renderDashboard } from './dashboard.js';
import { renderAlunos, renderFichaAluno } from './alunos.js';
import { renderAgenda } from './agenda.js';
import { renderFinanceiro } from './financeiro.js';
import { renderMais, renderAjustes } from './mais.js';
import { renderProfessores, renderFichaProfessor } from './professores.js';
import { renderTurmas } from './turmas.js';
import { renderRenovacoes } from './matriculas.js';
import { renderRecibo } from './recibo.js';
import { renderReposicoes } from './presenca.js';
import { renderRelatorio } from './relatorio.js';
import { closeSheet } from './ui.js';
import * as db from './db.js';

const routes = [
  { path: /^#\/inicio$/, tab: 'inicio', title: 'Recriar', render: renderDashboard },
  { path: /^#\/alunos$/, tab: 'alunos', title: 'Alunos', render: renderAlunos },
  { path: /^#\/alunos\/(\w+)$/, tab: 'alunos', title: 'Aluno', render: renderFichaAluno },
  { path: /^#\/agenda$/, tab: 'agenda', title: 'Agenda', render: renderAgenda },
  { path: /^#\/financeiro$/, tab: 'financeiro', title: 'Financeiro', render: renderFinanceiro },
  { path: /^#\/mais$/, tab: 'mais', title: 'Mais', render: renderMais },
  { path: /^#\/professores$/, tab: 'mais', title: 'Professores', render: renderProfessores },
  { path: /^#\/professores\/(\w+)$/, tab: 'mais', title: 'Professor', render: renderFichaProfessor },
  { path: /^#\/turmas$/, tab: 'mais', title: 'Turmas', render: renderTurmas },
  { path: /^#\/renovacoes$/, tab: 'mais', title: 'Renovações', render: renderRenovacoes },
  { path: /^#\/ajustes$/, tab: 'mais', title: 'Ajustes', render: renderAjustes },
  { path: /^#\/reposicoes$/, tab: 'mais', title: 'Reposições', render: renderReposicoes },
  { path: /^#\/relatorio$/, tab: 'mais', title: 'Relatório', render: renderRelatorio },
  { path: /^#\/recibo\/(\w+)$/, tab: 'financeiro', title: 'Recibo', render: renderRecibo },
];

export function setTopbar(title, ...actions) {
  document.getElementById('topbar-title').textContent = title;
  const box = document.getElementById('topbar-actions');
  box.innerHTML = '';
  box.append(...actions);
}

// Sequência de navegação: se duas rotas dispararem quase juntas (ex.: salvar
// muda o hash e também força um refresh), só a mais recente chega à tela —
// evita conteúdo renderizado em duplicidade.
let routeSeq = 0;

async function route() {
  const hash = location.hash || '#/inicio';
  closeSheet();
  const seq = ++routeSeq;
  const view = document.getElementById('view');

  for (const r of routes) {
    const m = hash.match(r.path);
    if (!m) continue;
    document.querySelectorAll('.tab').forEach((t) =>
      t.classList.toggle('active', t.dataset.tab === r.tab));
    setTopbar(r.title);
    const frag = document.createElement('div');
    await r.render(frag, m[1]);
    if (seq !== routeSeq) return;
    view.innerHTML = '';
    view.append(...frag.childNodes);
    view.scrollTop = 0;
    window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/inicio';
}

// Tema manual (claro/escuro) ou automático pelo sistema.
export function aplicarTema(tema) {
  const html = document.documentElement;
  if (tema === 'claro' || tema === 'escuro') html.dataset.theme = tema;
  else delete html.dataset.theme;
}

async function init() {
  await db.migrar();
  const cfg = await db.getConfig();
  aplicarTema(cfg.tema);
  window.addEventListener('hashchange', route);
  route();
}
init();

// Service worker (PWA offline)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}
