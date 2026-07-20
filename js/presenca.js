// Chamada (presença), diário de aula e reposições.
//
// Presença: um registro por turma+data — { id: '<turmaId>_<data>', turmaId,
// data, registros: { alunoId: 'P'|'F'|'FJ' }, nota }.
// Falta justificada (FJ) gera automaticamente uma reposição pendente.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, confirmSheet, toast,
  hoje, fmtData, iniciais, DIAS_LONGO, waLink, brl, parseValor,
} from './ui.js';
import { setTopbar } from './app.js';

export const OPCOES = [['P', 'ok', 'Presente'], ['F', 'bad', 'Faltou'], ['FJ', 'warn', 'Falta just.']];

export function presencaId(turmaId, data) {
  return turmaId + '_' + data;
}

// Frequência de um aluno: { total, presentes, faltas, pct, seguidas }.
export function frequenciaDoAluno(alunoId, presencas) {
  const meus = presencas
    .filter((p) => p.registros && p.registros[alunoId])
    .sort((a, b) => b.data.localeCompare(a.data));
  const total = meus.length;
  const presentes = meus.filter((p) => p.registros[alunoId] === 'P').length;
  let seguidas = 0;
  for (const p of meus) {
    if (p.registros[alunoId] === 'P') break;
    seguidas++;
  }
  return {
    total, presentes,
    faltas: total - presentes,
    pct: total ? Math.round((presentes / total) * 100) : null,
    seguidas,
  };
}

// Abre a chamada de uma turma numa data específica.
// participantes: [{aluno, origem: 'matricula'|'avulsa'|'reposicao'}]
export async function abrirChamada(turma, data, aoFechar) {
  const [alunos, matriculas, avulsas, reposicoes, presencas] = await Promise.all([
    db.all('alunos'), db.all('matriculas'), db.all('avulsas'),
    db.all('reposicoes'), db.all('presencas'),
  ]);

  const ids = new Map(); // alunoId -> origem
  for (const m of matriculas) {
    if (m.status !== 'ativa' || !(m.turmaIds || []).includes(turma.id)) continue;
    ids.set(m.alunoId, 'matrícula');
    for (const e of (m.alunosExtras || [])) ids.set(e, 'matrícula');
  }
  for (const av of avulsas) {
    if (av.turmaId === turma.id && av.dataAula === data) ids.set(av.alunoId, 'avulsa');
  }
  for (const r of reposicoes) {
    if (r.turmaId === turma.id && r.dataAgendada === data && r.status === 'agendada') {
      ids.set(r.alunoId, 'reposição');
    }
  }

  const participantes = [...ids.entries()]
    .map(([id, origem]) => ({ aluno: alunos.find((a) => a.id === id), origem }))
    .filter((p) => p.aluno)
    .sort((a, b) => a.aluno.nome.localeCompare(b.aluno.nome, 'pt-BR'));

  const registro = (await db.get('presencas', presencaId(turma.id, data))) ||
    { id: presencaId(turma.id, data), turmaId: turma.id, data, registros: {}, nota: '' };

  const linhas = participantes.map(({ aluno, origem }) => {
    const grupo = el('div', { class: 'seg', style: 'margin:0; flex:0 0 auto; width:190px' },
      OPCOES.map(([val, cor, rot]) => el('button', {
        class: registro.registros[aluno.id] === val ? 'active' : '',
        style: registro.registros[aluno.id] === val ? `color:var(--${cor})` : '',
        onclick: (e) => {
          registro.registros[aluno.id] = val;
          grupo.querySelectorAll('button').forEach((b) => { b.classList.remove('active'); b.style.color = ''; });
          e.target.classList.add('active');
          e.target.style.color = `var(--${cor})`;
        },
      }, val)));
    return el('div', { class: 'spread', style: 'padding:8px 0; border-bottom:1px solid var(--line); gap:8px' },
      el('div', { style: 'min-width:0' },
        el('div', { style: 'font-weight:600; font-size:.9rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap' }, aluno.nome),
        origem !== 'matrícula' ? el('span', { class: 'badge neutral', style: 'font-size:.6rem' }, origem) : null),
      grupo);
  });

  const notaInput = el('textarea', { rows: 2, placeholder: 'Diário da aula (ex.: trabalhamos aquarela)…' }, registro.nota || '');

  openSheet(`Chamada — ${turma.nome}`,
    el('p', { class: 'muted', style: 'margin-bottom:10px' },
      `${DIAS_LONGO[new Date(data + 'T12:00').getDay()]}, ${fmtData(data)}`),
    participantes.length ? linhas : el('p', { class: 'muted' }, 'Nenhum aluno nessa aula.'),
    el('div', { class: 'field', style: 'margin-top:12px' }, el('label', {}, 'Diário da aula'), notaInput),
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        registro.nota = notaInput.value.trim();
        await db.put('presencas', registro);
        // Falta justificada → reposição pendente (sem duplicar)
        let novasRepos = 0;
        for (const [alunoId, st] of Object.entries(registro.registros)) {
          if (st !== 'FJ') continue;
          const jaTem = reposicoes.some((r) => r.alunoId === alunoId && r.turmaId === turma.id && r.dataFalta === data);
          if (!jaTem) {
            await db.put('reposicoes', {
              alunoId, turmaId: turma.id, dataFalta: data, status: 'pendente',
            });
            novasRepos++;
          }
        }
        closeSheet();
        toast('Chamada salva ✓' + (novasRepos ? ` · ${novasRepos} reposição(ões) pendente(s)` : ''));
        if (aoFechar) aoFechar();
      },
    }, '✓ Salvar chamada'),
  );
}

// Sheet de aula avulsa: aluno participa de uma aula específica pagando à parte.
export async function abrirAulaAvulsa(turma, data, aoFechar) {
  const alunos = (await db.all('alunos'))
    .filter((a) => a.status !== 'inativo')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!alunos.length) { toast('Cadastre o aluno primeiro'); return; }

  const alunoSel = el('select', {}, alunos.map((a) => el('option', { value: a.id }, a.nome)));
  const valorInput = el('input', { inputmode: 'decimal', placeholder: '0,00' });
  const dataInput = el('input', { type: 'date', value: data });

  openSheet('Aula avulsa — ' + turma.nome,
    el('p', { class: 'muted', style: 'margin-bottom:10px' },
      'O aluno participa dessa aula pagando à parte, sem matrícula. A cobrança entra no Financeiro.'),
    el('div', { class: 'field' }, el('label', {}, 'Aluno'), alunoSel),
    el('div', { class: 'field-row' },
      el('div', { class: 'field' }, el('label', {}, 'Valor (R$) *'), valorInput),
      el('div', { class: 'field' }, el('label', {}, 'Data da aula'), dataInput),
    ),
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        const valor = parseValor(valorInput.value);
        if (!valor) { toast('Informe o valor'); return; }
        const d = dataInput.value || data;
        await db.put('avulsas', {
          alunoId: alunoSel.value,
          turmaId: turma.id,
          dataAula: d,
          descricao: `Aula avulsa — ${turma.nome} (${fmtData(d)})`,
          valor,
          vencimento: d,
        });
        closeSheet();
        toast('Aula avulsa registrada — cobrança no Financeiro ✓');
        if (aoFechar) aoFechar();
      },
    }, 'Registrar aula avulsa'),
  );
}

// ---------- Tela de reposições ----------

export async function renderReposicoes(view) {
  setTopbar('Reposições');
  const [reposicoes, alunos, turmas] = await Promise.all([
    db.all('reposicoes'), db.all('alunos'), db.all('turmas'),
  ]);

  const abertas = reposicoes.filter((r) => r.status !== 'concluida')
    .sort((a, b) => (a.dataAgendada || a.dataFalta).localeCompare(b.dataAgendada || b.dataFalta));
  const feitas = reposicoes.filter((r) => r.status === 'concluida')
    .sort((a, b) => b.dataFalta.localeCompare(a.dataFalta));

  const nomeDe = (id) => (alunos.find((a) => a.id === id) || { nome: '?' }).nome;
  const turmaDe = (id) => (turmas.find((t) => t.id === id) || { nome: '?' }).nome;

  const card = el('div', { class: 'card' }, el('h2', {}, 'Reposições em aberto'));
  if (!abertas.length) {
    card.append(el('div', { class: 'empty' },
      el('span', { class: 'empty-icon' }, '🔁'), 'Nenhuma reposição pendente.'));
  }
  for (const r of abertas) {
    card.append(el('div', { class: 'list-item', onclick: () => sheetReposicao(r) },
      el('div', { class: 'avatar' }, iniciais(nomeDe(r.alunoId))),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, nomeDe(r.alunoId)),
        el('div', { class: 'li-sub' },
          `${turmaDe(r.turmaId)} · faltou ${fmtData(r.dataFalta)}` +
          (r.status === 'agendada' ? ` · repõe ${fmtData(r.dataAgendada)} ${r.hora || ''}` : ''))),
      el('div', { class: 'li-right' },
        el('span', { class: 'badge ' + (r.status === 'agendada' ? 'neutral' : 'warn') },
          r.status === 'agendada' ? 'Agendada' : 'Pendente')),
    ));
  }
  view.append(card);

  if (feitas.length) {
    const c2 = el('div', { class: 'card' }, el('h2', {}, 'Concluídas'));
    for (const r of feitas.slice(0, 10)) {
      c2.append(el('div', { class: 'list-item' },
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title', style: 'font-size:.9rem' }, nomeDe(r.alunoId)),
          el('div', { class: 'li-sub' }, `${turmaDe(r.turmaId)} · reposta em ${fmtData(r.dataAgendada || r.dataFalta)}`)),
        el('span', { class: 'badge ok' }, 'Feita')));
    }
    view.append(c2);
  }

  function sheetReposicao(r) {
    const dataInput = el('input', { type: 'date', value: r.dataAgendada || hoje() });
    const horaInput = el('input', { type: 'time', value: r.hora || '14:00' });
    openSheet('Reposição — ' + nomeDe(r.alunoId),
      el('p', { class: 'muted' }, `Falta em ${turmaDe(r.turmaId)} no dia ${fmtData(r.dataFalta)}.`),
      el('div', { class: 'field-row', style: 'margin-top:12px' },
        el('div', { class: 'field' }, el('label', {}, 'Data da reposição'), dataInput),
        el('div', { class: 'field' }, el('label', {}, 'Hora'), horaInput),
      ),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          r.dataAgendada = dataInput.value;
          r.hora = horaInput.value;
          r.status = 'agendada';
          await db.put('reposicoes', r);
          closeSheet();
          toast('Reposição agendada — aparece na chamada do dia ✓');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
      }, '📅 Agendar'),
      r.status === 'agendada' ? el('button', {
        class: 'btn secondary mt',
        onclick: async () => {
          r.status = 'concluida';
          await db.put('reposicoes', r);
          closeSheet();
          toast('Reposição concluída ✓');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
      }, '✓ Marcar como feita') : null,
      el('button', {
        class: 'btn danger mt',
        onclick: async () => {
          closeSheet();
          if (await confirmSheet('Excluir esta reposição?', { danger: true, okLabel: 'Excluir' })) {
            await db.del('reposicoes', r.id);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        },
      }, 'Excluir'),
    );
  }
}
