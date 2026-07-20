// Matrículas: planos, vigência, renovação, lembretes e tela de renovações.
//
// Regra da escola: o "mês" do plano tem 4 semanas.
//   mensal = 4 semanas · bimestral = 8 semanas · trimestral = 12 semanas
// A cobrança é única por período: no início de cada vigência, o aluno paga
// valor mensal × meses do plano. O histórico de períodos fica em m.periodos.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, toast, brl, parseValor,
  hoje, fmtData, addDias, diffDias, iniciais,
} from './ui.js';

export const PLANOS = {
  mensal: { semanas: 4, meses: 1 },
  bimestral: { semanas: 8, meses: 2 },
  trimestral: { semanas: 12, meses: 3 },
};

export function fimVigencia(inicio, plano) {
  const semanas = (PLANOS[plano] || PLANOS.mensal).semanas;
  return addDias(inicio, semanas * 7 - 1);
}

// Valor cobrado por período (valor mensal × meses do plano).
export function valorPeriodo(m) {
  return (m.valor || 0) * ((PLANOS[m.plano] || PLANOS.mensal).meses);
}

// Mantém o histórico de períodos em sincronia com a vigência atual.
// substituirUltimo: usado na edição — o período vigente é reescrito
// (senão a data antiga ficaria no histórico gerando cobrança duplicada).
export function syncPeriodo(m, substituirUltimo = false) {
  if (!m.periodos) m.periodos = [];
  const atual = { inicio: m.vigenciaInicio, fim: m.vigenciaFim };
  const ultimo = m.periodos[m.periodos.length - 1];
  if (ultimo && (substituirUltimo || ultimo.inicio === atual.inicio)) {
    m.periodos[m.periodos.length - 1] = atual;
  } else {
    m.periodos.push(atual);
  }
}

// Períodos reais + projetados até o mês 'atehComp' (YYYY-MM).
// Enquanto a matrícula estiver ativa, os próximos períodos são projetados
// seguindo o plano — assim os meses futuros já mostram as renovações previstas.
export function periodosProjetados(m, atehComp) {
  const reais = (m.periodos && m.periodos.length)
    ? m.periodos
    : [{ inicio: m.vigenciaInicio, fim: m.vigenciaFim }];
  if (m.status !== 'ativa') return reais;
  const out = [...reais];
  let guard = 0;
  while (guard++ < 36) {
    const ultimo = out[out.length - 1];
    const proxInicio = addDias(ultimo.fim, 1);
    if (proxInicio.slice(0, 7) > atehComp) break;
    out.push({ inicio: proxInicio, fim: fimVigencia(proxInicio, m.plano), projetado: true });
  }
  return out;
}

// Situação da vigência: vencida, vence em breve (janela de aviso), pausada ou em dia.
export function infoVigencia(m, avisoDias = 7) {
  const dias = diffDias(hoje(), m.vigenciaFim);
  if (m.status === 'cancelada') return { dias, cor: 'bad', rotulo: 'Cancelada' };
  if (m.status === 'pausada') return { dias, cor: 'warn', rotulo: 'Pausada' };
  if (dias < 0) return { dias, cor: 'bad', rotulo: `Venceu há ${-dias}d` };
  if (dias <= avisoDias) return { dias, cor: 'warn', rotulo: dias === 0 ? 'Vence hoje' : `Vence em ${dias}d` };
  return { dias, cor: 'ok', rotulo: 'Em dia' };
}

export async function pausarMatricula(m) {
  m.status = 'pausada';
  m.pausadaEm = hoje();
  await db.put('matriculas', m);
}

// Retomar: a vigência é estendida pelos dias que ficou pausada.
export async function retomarMatricula(m) {
  const diasPausada = Math.max(0, diffDias(m.pausadaEm || hoje(), hoje()));
  m.vigenciaFim = addDias(m.vigenciaFim, diasPausada);
  m.status = 'ativa';
  delete m.pausadaEm;
  syncPeriodo(m, true);
  await db.put('matriculas', m);
}

export async function renovarMatricula(m) {
  // Nova vigência começa no dia seguinte ao fim da anterior;
  // se já venceu há muito tempo, recomeça hoje.
  const inicio = diffDias(hoje(), m.vigenciaFim) < -30 ? hoje() : addDias(m.vigenciaFim, 1);
  m.vigenciaInicio = inicio;
  m.vigenciaFim = fimVigencia(inicio, m.plano);
  m.status = 'ativa';
  syncPeriodo(m);
  await db.put('matriculas', m);
  return m;
}

export async function cancelarMatricula(m) {
  m.status = 'cancelada';
  m.canceladaEm = hoje();
  await db.put('matriculas', m);
}

// Lembrete de rematrícula no calendário do celular (.ics com alarme).
export async function baixarLembrete(m, alunoNome, avisoDias = 7) {
  const dia = m.vigenciaFim.replace(/-/g, '');
  const diaSeguinte = addDias(m.vigenciaFim, 1).replace(/-/g, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Recriar//PT-BR', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:recriar-${m.id}-${dia}@recriar`,
    `DTSTART;VALUE=DATE:${dia}`,
    `DTEND;VALUE=DATE:${diaSeguinte}`,
    `SUMMARY:Rematrícula — ${alunoNome}`,
    `DESCRIPTION:Plano ${m.plano} vence em ${fmtData(m.vigenciaFim)}. Renovar no app Recriar.`,
    'BEGIN:VALARM', `TRIGGER:-P${avisoDias}D`, 'ACTION:DISPLAY',
    `DESCRIPTION:Rematrícula de ${alunoNome} em ${avisoDias} dias`, 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:PT9H', 'ACTION:DISPLAY',
    `DESCRIPTION:Hoje é a rematrícula de ${alunoNome}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');

  const nome = `rematricula-${alunoNome.split(' ')[0].toLowerCase()}.ics`;
  const blob = new Blob([ics], { type: 'text/calendar' });
  const file = new File([blob], nome, { type: 'text/calendar' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Lembrete de rematrícula' }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Formulário de nova matrícula (ou edição) para um aluno.
export async function abrirFormMatricula(aluno, matricula) {
  const turmas = (await db.all('turmas')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!turmas.length) {
    toast('Cadastre uma turma primeiro (Mais → Turmas)');
    return;
  }
  const profs = (await db.all('professores')).filter((p) => p.status !== 'inativo');
  const todosAlunos = (await db.all('alunos'))
    .filter((a) => a.id !== aluno.id && a.status !== 'inativo')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const cfg = await db.getConfig();
  const m = matricula || {
    alunoId: aluno.id, turmaIds: [], plano: 'mensal',
    inicio: hoje(), status: 'ativa',
  };
  const inicioOriginal = m.inicio;
  let valorEditado = !!matricula;

  const selecionadas = new Set(m.turmaIds);

  const valorInput = el('input', {
    inputmode: 'decimal', placeholder: '0,00',
    value: m.valor ? String(m.valor).replace('.', ',') : '',
    oninput: () => { valorEditado = true; infoCobranca(); },
  });

  function infoCobranca() {
    const v = parseValor(valorInput.value);
    const p = PLANOS[planoSel];
    const desc = (cfg.descontos || {})[planoSel] || 0;
    const partes = [];
    if (desc) partes.push(`Desconto do plano ${planoSel}: ${desc}%`);
    if (v) partes.push(`Cobrança: ${brl(v * p.meses)} a cada ${p.semanas} semanas`);
    descontoInfo.textContent = partes.join(' · ');
  }

  function sugerirValor() {
    if (!valorEditado) {
      const base = turmas.filter((t) => selecionadas.has(t.id))
        .reduce((s, t) => s + (t.valorBase || 0), 0);
      const desc = (cfg.descontos || {})[planoSel] || 0;
      const v = base * (1 - desc / 100);
      valorInput.value = v ? v.toFixed(2).replace('.', ',') : '';
    }
    infoCobranca();
  }

  const chips = el('div', { class: 'chip-row', style: 'margin-bottom:12px' },
    turmas.map((t) => el('button', {
      class: 'chip' + (selecionadas.has(t.id) ? ' active' : ''),
      onclick: (e) => {
        if (selecionadas.has(t.id)) selecionadas.delete(t.id);
        else selecionadas.add(t.id);
        e.target.classList.toggle('active');
        sugerirValor();
        atualizaSecaoProf();
      },
    }, `${t.nome} · ${brl(t.valorBase)}`)));

  // --- Professora da aula individual + valor de repasse por aula ---
  const profSel = el('select', {},
    el('option', { value: '' }, '— Eu mesma / sem repasse —'),
    profs.map((p) => el('option', { value: p.id, selected: p.id === m.profId ? '' : null }, p.nome)));
  const profValorInput = el('input', {
    inputmode: 'decimal', placeholder: '0,00',
    value: m.profValorAula ? String(m.profValorAula).replace('.', ',') : '',
  });
  // Como a professora recebe por esse aluno: valor por aula dada ou fixo mensal.
  let profTipoSel = m.profValorTipo || 'aula';
  const profValorLabel = el('label', {},
    profTipoSel === 'mes' ? 'Valor da professora por mês (R$)' : 'Valor da professora por aula (R$)');
  const segProfTipo = el('div', { class: 'seg' },
    [['aula', 'Por aula dada'], ['mes', 'Fixo por mês']].map(([v, rot]) => el('button', {
      class: v === profTipoSel ? 'active' : '',
      onclick: (e) => {
        profTipoSel = v;
        segProfTipo.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        profValorLabel.textContent = v === 'mes'
          ? 'Valor da professora por mês (R$)' : 'Valor da professora por aula (R$)';
      },
    }, rot)));
  // Irmãos/colegas que participam da mesma aula — a cobrança continua uma só.
  const extras = new Set(m.alunosExtras || []);
  const extrasChips = todosAlunos.length
    ? el('div', { class: 'chip-row' },
        todosAlunos.map((a) => el('button', {
          class: 'chip' + (extras.has(a.id) ? ' active' : ''),
          onclick: (e) => {
            if (extras.has(a.id)) extras.delete(a.id);
            else extras.add(a.id);
            e.target.classList.toggle('active');
          },
        }, a.nome)))
    : el('p', { class: 'muted' }, 'Nenhum outro aluno cadastrado.');

  const secaoProf = el('div', { class: 'card', style: 'background:var(--brand-soft); border-color:var(--brand-soft)' },
    el('h2', {}, 'Aula individual — professora'),
    el('div', { class: 'field' }, el('label', {}, 'Quem dá a aula'), profSel),
    el('div', { class: 'field' }, el('label', {}, 'Como ela recebe'), segProfTipo),
    el('div', { class: 'field' }, profValorLabel, profValorInput),
    el('div', { class: 'field', style: 'margin-bottom:0' },
      el('label', {}, 'Outros alunos na mesma aula (ex.: irmãos — pagamento único)'),
      extrasChips),
  );

  function temIndividual() {
    return turmas.some((t) => selecionadas.has(t.id) && t.tipo === 'individual');
  }

  function atualizaSecaoProf() {
    secaoProf.style.display = temIndividual() ? '' : 'none';
    if (temIndividual() && !profSel.value) {
      const t = turmas.find((t) => selecionadas.has(t.id) && t.tipo === 'individual' && (t.professorIds || []).length);
      if (t) profSel.value = t.professorIds[0];
    }
  }

  let planoSel = m.plano;
  const seg = el('div', { class: 'seg' },
    Object.keys(PLANOS).map((p) => el('button', {
      class: p === planoSel ? 'active' : '',
      onclick: (e) => {
        planoSel = p;
        seg.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        sugerirValor();
      },
    }, p[0].toUpperCase() + p.slice(1))));

  const descontoInfo = el('p', { class: 'muted', style: 'margin:-6px 0 12px' }, '');
  const inicioInput = el('input', { type: 'date', value: m.inicio || hoje() });

  sugerirValor();
  atualizaSecaoProf();

  openSheet(matricula ? 'Editar matrícula' : 'Matricular ' + aluno.nome.split(' ')[0],
    el('div', { class: 'field' }, el('label', {}, 'Turmas *'), chips),
    secaoProf,
    el('div', { class: 'field' }, el('label', {}, 'Plano de renovação'), seg, descontoInfo),
    el('div', { class: 'field-row' },
      el('div', { class: 'field' }, el('label', {}, 'Valor mensal (R$) *'), valorInput),
      el('div', { class: 'field' }, el('label', {}, 'Início da vigência'), inicioInput),
    ),
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        if (!selecionadas.size) { toast('Escolha ao menos uma turma'); return; }
        const valor = parseValor(valorInput.value);
        if (!valor) { toast('Informe o valor mensal'); return; }
        m.turmaIds = [...selecionadas];
        m.plano = planoSel;
        m.valor = valor;
        m.inicio = inicioInput.value || hoje();
        // Na edição, mudar a data de início reinicia a vigência a partir dela.
        if (!matricula || m.inicio !== inicioOriginal) m.vigenciaInicio = m.inicio;
        m.vigenciaFim = fimVigencia(m.vigenciaInicio, m.plano);
        if (temIndividual()) {
          m.profId = profSel.value || null;
          m.profValorAula = parseValor(profValorInput.value);
          m.profValorTipo = profTipoSel;
          m.alunosExtras = [...extras];
        } else {
          m.profId = null;
          m.profValorAula = 0;
          m.profValorTipo = 'aula';
          m.alunosExtras = [];
        }
        syncPeriodo(m, !!matricula);
        await db.put('matriculas', m);
        closeSheet();
        toast('Matrícula salva — renova em ' + fmtData(m.vigenciaFim));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
    }, 'Salvar matrícula'),
  );
}

// ---------- Tela de renovações ----------

export async function renderRenovacoes(view) {
  const [matriculas, alunos, turmas, cfg] = await Promise.all([
    db.all('matriculas'), db.all('alunos'), db.all('turmas'), db.getConfig(),
  ]);
  const avisoDias = cfg.avisoDias ?? 7;
  const ativas = matriculas.filter((m) => m.status === 'ativa' || m.status === 'pausada')
    .map((m) => ({ m, vig: infoVigencia(m, avisoDias) }))
    .sort((a, b) => a.vig.dias - b.vig.dias);

  const card = el('div', { class: 'card' }, el('h2', {}, 'Próximas renovações'));
  if (!ativas.length) {
    card.append(el('div', { class: 'empty' },
      el('span', { class: 'empty-icon' }, '🔄'), 'Nenhuma matrícula ativa.'));
  }
  for (const { m, vig } of ativas) {
    const aluno = alunos.find((a) => a.id === m.alunoId) || { nome: '?' };
    const nomes = (m.turmaIds || []).map((tid) => (turmas.find((t) => t.id === tid) || {}).nome || '?').join(' + ');
    card.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + m.alunoId },
      el('div', { class: 'avatar' }, iniciais(aluno.nome)),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, aluno.nome),
        el('div', { class: 'li-sub' }, `${nomes} · plano ${m.plano} · até ${fmtData(m.vigenciaFim)}`)),
      el('div', { class: 'li-right' }, el('span', { class: 'badge ' + vig.cor }, vig.rotulo)),
    ));
  }
  view.append(card,
    el('p', { class: 'muted', style: 'text-align:center' },
      `O aviso "vence em breve" aparece ${avisoDias} dias antes — ajuste em Mais → Ajustes.`));
}
