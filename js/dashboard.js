// Tela inicial: aulas de hoje, alertas de renovação e inadimplência, resumo do mês.

import * as db from './db.js';
import { el, brl, mesAtual, fmtData, DIAS_LONGO, iniciais } from './ui.js';
import { setTopbar } from './app.js';
import { infoVigencia } from './matriculas.js';
import { cobrancasDoMes, cobrancasPendentes } from './financeiro.js';
import { nomesProfs } from './turmas.js';

export async function renderDashboard(view) {
  setTopbar('Recriar');
  const [alunos, turmas, matriculas, pagamentos, despesas, profs, cfg] = await Promise.all([
    db.all('alunos'), db.all('turmas'), db.all('matriculas'),
    db.all('pagamentos'), db.all('despesas'), db.all('professores'), db.getConfig(),
  ]);

  const comp = mesAtual();
  const diaHoje = new Date().getDay();
  const avisoDias = cfg.avisoDias ?? 7;

  // ---- Primeira visita: atalho de boas-vindas ----
  if (!alunos.length && !turmas.length) {
    view.append(el('div', { class: 'card' },
      el('div', { class: 'empty' },
        el('img', { src: 'icons/logo.png', alt: '', style: 'width:72px; height:72px; border-radius:16px; margin-bottom:10px' }),
        el('strong', { style: 'display:block; margin-bottom:6px' }, 'Bem-vindo(a) ao Recriar!'),
        'Para começar: cadastre suas turmas e depois matricule os alunos.'),
      el('button', { class: 'btn', onclick: () => location.hash = '#/turmas' }, '1 · Cadastrar turmas'),
      el('button', { class: 'btn secondary mt', onclick: () => location.hash = '#/alunos' }, '2 · Cadastrar alunos'),
    ));
    return;
  }

  // ---- Resumo do mês ----
  const pendentes = cobrancasPendentes(matriculas, pagamentos);
  const recebido = pagamentos
    .filter((p) => (p.data || '').slice(0, 7) === comp)
    .reduce((s, p) => s + p.valor, 0);
  const aReceber = pendentes.reduce((s, c) => s + c.total, 0);
  const totalDesp = despesas
    .filter((d) => (d.competencia || (d.data || '').slice(0, 7)) === comp)
    .reduce((s, d) => s + d.valor, 0);

  const ativos = new Set(matriculas.filter((m) => m.status === 'ativa')
    .flatMap((m) => [m.alunoId, ...(m.alunosExtras || [])])).size;

  view.append(el('div', { class: 'stat-row' },
    el('div', { class: 'stat' },
      el('div', { class: 'stat-label' }, 'Alunos ativos'),
      el('div', { class: 'stat-value' }, String(ativos))),
    el('div', { class: 'stat ok' },
      el('div', { class: 'stat-label' }, 'Recebido no mês'),
      el('div', { class: 'stat-value' }, brl(recebido))),
    el('div', { class: 'stat warn' },
      el('div', { class: 'stat-label' }, 'A receber'),
      el('div', { class: 'stat-value' }, brl(aReceber))),
    el('div', { class: 'stat ' + (recebido - totalDesp >= 0 ? 'ok' : 'bad') },
      el('div', { class: 'stat-label' }, 'Resultado'),
      el('div', { class: 'stat-value' }, brl(recebido - totalDesp))),
  ));

  // ---- Alertas ----
  const alertas = [];
  const atrasadas = pendentes.filter((c) => c.status === 'atrasado');
  if (atrasadas.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/financeiro' },
      el('span', { style: 'font-size:1.3rem' }, '⚠️'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${atrasadas.length} cobrança${atrasadas.length > 1 ? 's' : ''} atrasada${atrasadas.length > 1 ? 's' : ''}`),
        el('div', { class: 'li-sub' }, 'Toque para ver no Financeiro')),
      el('div', { class: 'li-right' }, el('span', { class: 'badge bad' },
        brl(atrasadas.reduce((s, c) => s + c.total, 0))))));
  }
  const renovar = matriculas
    .filter((m) => m.status === 'ativa')
    .map((m) => ({ m, vig: infoVigencia(m, avisoDias) }))
    .filter((x) => x.vig.dias <= avisoDias)
    .sort((a, b) => a.vig.dias - b.vig.dias);
  if (renovar.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/renovacoes' },
      el('span', { style: 'font-size:1.3rem' }, '🔄'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${renovar.length} renovaç${renovar.length > 1 ? 'ões' : 'ão'} pendente${renovar.length > 1 ? 's' : ''}`),
        el('div', { class: 'li-sub' },
          renovar.slice(0, 3).map((x) => (alunos.find((a) => a.id === x.m.alunoId) || {}).nome).filter(Boolean).map((n) => n.split(' ')[0]).join(', ') + (renovar.length > 3 ? '…' : ''))),
      el('div', { class: 'li-right' }, el('span', { class: 'badge warn' }, 'Ver')),
    ));
  }
  if (alertas.length) {
    view.append(el('div', { class: 'card' }, el('h2', {}, 'Alertas'), ...alertas));
  }

  // ---- Aulas de hoje ----
  const aulasHoje = [];
  for (const t of turmas) {
    for (const h of (t.horarios || [])) {
      if (h.dia === diaHoje) aulasHoje.push({ t, hora: h.hora });
    }
  }
  aulasHoje.sort((a, b) => a.hora.localeCompare(b.hora));

  const cardHoje = el('div', { class: 'card' },
    el('h2', {}, 'Aulas de hoje · ' + DIAS_LONGO[diaHoje].toLowerCase()));
  if (!aulasHoje.length) {
    cardHoje.append(el('p', { class: 'muted' }, 'Nenhuma aula hoje. 🎉'));
  }
  for (const { t, hora } of aulasHoje) {
    const n = matriculas
      .filter((m) => m.status === 'ativa' && (m.turmaIds || []).includes(t.id))
      .reduce((s, m) => s + 1 + (m.alunosExtras || []).length, 0);
    cardHoje.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/agenda' },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${hora} — ${t.nome}`),
        el('div', { class: 'li-sub' }, [nomesProfs(t, profs), `${n} aluno${n !== 1 ? 's' : ''}`].filter(Boolean).join(' · '))),
    ));
  }
  view.append(cardHoje);
}
