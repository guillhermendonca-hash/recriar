// Tela inicial: aulas de hoje, alertas de renovação e inadimplência, resumo do mês.

import * as db from './db.js';
import { el, brl, mesAtual, fmtData, DIAS_LONGO, iniciais, hoje, diffDias, addDias, waLink } from './ui.js';
import { setTopbar } from './app.js';
import { infoVigencia } from './matriculas.js';
import { cobrancasDoMes, cobrancasPendentes } from './financeiro.js';
import { nomesProfs } from './turmas.js';

export async function renderDashboard(view) {
  setTopbar('Recriar');
  const [alunos, turmas, matriculas, pagamentos, despesas, profs, cfg, reposicoes, esperaLista, avulsas] = await Promise.all([
    db.all('alunos'), db.all('turmas'), db.all('matriculas'),
    db.all('pagamentos'), db.all('despesas'), db.all('professores'), db.getConfig(),
    db.all('reposicoes'), db.all('espera'), db.all('avulsas'),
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
  // Avulsas em aberto
  const avAbertas = avulsas.filter((av) => !av.pagamentoId && av.vencimento <= hoje());
  if (avAbertas.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/financeiro' },
      el('span', { style: 'font-size:1.3rem' }, '🧾'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${avAbertas.length} cobrança${avAbertas.length > 1 ? 's' : ''} avulsa${avAbertas.length > 1 ? 's' : ''} em aberto`),
        el('div', { class: 'li-sub' }, 'Taxas, materiais e aulas avulsas')),
      el('div', { class: 'li-right' }, el('span', { class: 'badge warn' },
        brl(avAbertas.reduce((s, av) => s + av.valor, 0))))));
  }

  // Reposições pendentes de agendar
  const repPend = reposicoes.filter((r) => r.status === 'pendente');
  if (repPend.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/reposicoes' },
      el('span', { style: 'font-size:1.3rem' }, '🔁'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${repPend.length} reposiç${repPend.length > 1 ? 'ões' : 'ão'} para agendar`),
        el('div', { class: 'li-sub' }, 'Faltas justificadas aguardando')),
      el('div', { class: 'li-right' }, el('span', { class: 'badge warn' }, 'Ver'))));
  }

  // Alunos em aula experimental (converter em matrícula)
  const experimentais = alunos.filter((a) => a.status === 'experimental');
  if (experimentais.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos' },
      el('span', { style: 'font-size:1.3rem' }, '⭐'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, `${experimentais.length} aluno${experimentais.length > 1 ? 's' : ''} em aula experimental`),
        el('div', { class: 'li-sub' }, experimentais.slice(0, 3).map((a) => a.nome.split(' ')[0]).join(', ') + ' — converter em matrícula?')),
      el('div', { class: 'li-right' }, el('span', { class: 'badge neutral' }, 'Ver'))));
  }

  // Vaga aberta com gente na espera
  const esperaComVaga = esperaLista.filter((e) => {
    const t = turmas.find((x) => x.id === e.turmaId);
    if (!t || t.tipo === 'individual' || !t.capacidade) return false;
    const n = matriculas.filter((m) => m.status === 'ativa' && (m.turmaIds || []).includes(t.id))
      .reduce((s, m) => s + 1 + (m.alunosExtras || []).length, 0);
    return n < t.capacidade;
  });
  if (esperaComVaga.length) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/turmas' },
      el('span', { style: 'font-size:1.3rem' }, '📣'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, 'Vaga aberta com lista de espera!'),
        el('div', { class: 'li-sub' }, esperaComVaga.slice(0, 3).map((e) => e.nome).join(', '))),
      el('div', { class: 'li-right' }, el('span', { class: 'badge ok' }, 'Chamar'))));
  }

  // Backup atrasado (dados são locais!)
  const diasSemBackup = cfg.ultimoBackup ? diffDias(cfg.ultimoBackup, hoje()) : null;
  if ((diasSemBackup === null && alunos.length >= 3) || diasSemBackup > 30) {
    alertas.push(el('div', { class: 'list-item', onclick: () => location.hash = '#/mais' },
      el('span', { style: 'font-size:1.3rem' }, '💾'),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, diasSemBackup === null ? 'Nenhum backup feito ainda' : `Backup tem ${diasSemBackup} dias`),
        el('div', { class: 'li-sub' }, 'Seus dados ficam só neste aparelho — exporte em Mais → Backup')),
      el('div', { class: 'li-right' }, el('span', { class: 'badge warn' }, 'Fazer'))));
  }

  if (alertas.length) {
    view.append(el('div', { class: 'card' }, el('h2', {}, 'Alertas'), ...alertas));
  }

  // ---- Aniversariantes (hoje e próximos 7 dias) ----
  const nivers = [];
  for (const a of alunos) {
    if (!a.nascimento || a.status === 'inativo') continue;
    for (let i = 0; i <= 7; i++) {
      const d = addDias(hoje(), i);
      if (a.nascimento.slice(5) === d.slice(5)) {
        nivers.push({ a, em: i, data: d });
        break;
      }
    }
  }
  if (nivers.length) {
    const cardNiver = el('div', { class: 'card' }, el('h2', {}, '🎂 Aniversariantes'));
    for (const { a, em } of nivers.sort((x, y) => x.em - y.em)) {
      const wa = em === 0 ? waLink(a.telefone,
        `🎉🎂 Feliz aniversário, ${a.nome.split(' ')[0]}! Toda a equipe da ${cfg.escolaNome} deseja um dia incrível cheio de arte e alegria! 💜`) : null;
      cardNiver.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + a.id },
        el('div', { class: 'avatar' }, iniciais(a.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, a.nome),
          el('div', { class: 'li-sub' }, em === 0 ? 'É HOJE! 🎉' : em === 1 ? 'Amanhã' : `Em ${em} dias`)),
        wa ? el('a', {
          href: wa, target: '_blank', class: 'btn small secondary',
          style: 'text-decoration:none', onclick: (e) => e.stopPropagation(),
        }, '💬 Parabéns') : null,
      ));
    }
    view.append(cardNiver);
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
