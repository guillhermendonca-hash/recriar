// Professores auxiliares: cadastro com turnos de trabalho e valor a pagar.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, confirmSheet, toast,
  brl, parseValor, iniciais, telHref, DIAS, DIAS_LONGO,
  mesAtual, ocorrenciasNoMes, hoje,
} from './ui.js';
import { setTopbar } from './app.js';

export const PERIODOS = ['Manhã', 'Tarde', 'Noite'];

// Valor devido a um professor numa competência 'YYYY-MM'.
// Se ctx { matriculas, turmas } for passado, soma também o repasse das aulas
// individuais (valor por aula × aulas no mês, por matrícula ativa vinculada).
export function valorDevidoNoMes(prof, comp, ctx) {
  let total = prof.pagamentoTipo === 'mensal'
    ? (prof.valorMensal || 0)
    : (prof.turnos || []).reduce(
        (s, t) => s + (prof.valorTurno || 0) * ocorrenciasNoMes(comp, t.dia), 0);
  if (ctx) {
    for (const m of ctx.matriculas) {
      if (m.status !== 'ativa' || m.profId !== prof.id || !m.profValorAula) continue;
      // Repasse fixo por aluno: valor mensal, independente das aulas do mês.
      if (m.profValorTipo === 'mes') {
        total += m.profValorAula;
        continue;
      }
      for (const tid of (m.turmaIds || [])) {
        const t = ctx.turmas.find((x) => x.id === tid);
        if (!t || t.tipo !== 'individual') continue;
        const aulas = (t.horarios || []).reduce((s, h) => s + ocorrenciasNoMes(comp, h.dia), 0);
        total += m.profValorAula * aulas;
      }
    }
  }
  return total;
}

export function descreveTurnos(prof) {
  return (prof.turnos || [])
    .map((t) => `${DIAS[t.dia]} ${t.periodo.toLowerCase()}`)
    .join(', ') || 'Sem turnos';
}

export async function renderProfessores(view) {
  setTopbar('Professores');
  const [profs, matriculas, turmas] = await Promise.all([
    db.all('professores'), db.all('matriculas'), db.all('turmas'),
  ]);
  profs.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const comp = mesAtual();
  const ctx = { matriculas, turmas };

  const card = el('div', { class: 'card' });
  if (!profs.length) {
    card.append(el('div', { class: 'empty' },
      el('span', { class: 'empty-icon' }, '🎨'),
      'Nenhum professor auxiliar cadastrado. Toque em + para adicionar.'));
  }
  for (const p of profs.filter((p) => p.status !== 'inativo')) {
    card.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/professores/' + p.id },
      el('div', { class: 'avatar' }, iniciais(p.nome)),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, p.nome),
        el('div', { class: 'li-sub' }, descreveTurnos(p))),
      el('div', { class: 'li-right' },
        el('div', { style: 'font-weight:700' }, brl(valorDevidoNoMes(p, comp, ctx))),
        el('div', { class: 'muted', style: 'font-size:.7rem' }, 'este mês')),
    ));
  }
  const inativos = profs.filter((p) => p.status === 'inativo');
  view.append(card);
  if (inativos.length) {
    const c2 = el('div', { class: 'card' }, el('h2', {}, 'Inativos'));
    for (const p of inativos) {
      c2.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/professores/' + p.id },
        el('div', { class: 'avatar' }, iniciais(p.nome)),
        el('div', { class: 'li-main' }, el('div', { class: 'li-title' }, p.nome)),
      ));
    }
    view.append(c2);
  }
  view.append(el('button', { class: 'fab', onclick: () => abrirFormProfessor() }, '+'));
}

export function abrirFormProfessor(prof) {
  const p = prof || { status: 'ativo', turnos: [], pagamentoTipo: 'por_turno' };
  const turnos = (p.turnos || []).map((t) => ({ ...t }));

  const nome = el('input', { value: p.nome || '', placeholder: 'Nome do professor' });
  const tel = el('input', { type: 'tel', value: p.telefone || '', placeholder: '(00) 00000-0000' });
  const obs = el('textarea', { rows: 2 }, p.observacoes || '');

  // --- Turnos ---
  const listaTurnos = el('div', {});
  function pintaTurnos() {
    listaTurnos.innerHTML = '';
    turnos.forEach((t, i) => {
      listaTurnos.append(el('div', { class: 'spread', style: 'padding:6px 0; border-bottom:1px solid var(--line)' },
        el('span', { style: 'font-size:.9rem; font-weight:600' }, `${DIAS_LONGO[t.dia]} — ${t.periodo}`),
        el('button', {
          class: 'chip', onclick: () => { turnos.splice(i, 1); pintaTurnos(); },
        }, 'Remover')));
    });
  }
  pintaTurnos();

  const diaSel = el('select', {},
    DIAS_LONGO.map((d, i) => el('option', { value: i, selected: i === 1 ? '' : null }, d)));
  const perSel = el('select', {}, PERIODOS.map((pp) => el('option', { value: pp }, pp)));

  // --- Pagamento ---
  let tipoPag = p.pagamentoTipo;
  const valorInput = el('input', {
    inputmode: 'decimal', placeholder: '0,00',
    value: tipoPag === 'mensal'
      ? (p.valorMensal ? String(p.valorMensal).replace('.', ',') : '')
      : (p.valorTurno ? String(p.valorTurno).replace('.', ',') : ''),
  });
  const valorLabel = el('label', {}, tipoPag === 'mensal' ? 'Valor mensal (R$)' : 'Valor por turno (R$)');
  const segPag = el('div', { class: 'seg' },
    [['por_turno', 'Por turno'], ['mensal', 'Valor fixo mensal']].map(([v, rot]) => el('button', {
      class: v === tipoPag ? 'active' : '',
      onclick: (e) => {
        tipoPag = v;
        segPag.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        valorLabel.textContent = v === 'mensal' ? 'Valor mensal (R$)' : 'Valor por turno (R$)';
      },
    }, rot)));

  openSheet(prof ? 'Editar professor' : 'Novo professor',
    el('div', { class: 'field' }, el('label', {}, 'Nome *'), nome),
    el('div', { class: 'field' }, el('label', {}, 'Telefone / WhatsApp'), tel),
    el('div', { class: 'field' },
      el('label', {}, 'Turnos de trabalho'),
      listaTurnos,
      el('div', { class: 'field-row', style: 'margin-top:8px' },
        el('div', { class: 'field' }, diaSel),
        el('div', { class: 'field' }, perSel),
      ),
      el('button', {
        class: 'btn secondary small',
        onclick: () => {
          const dia = parseInt(diaSel.value, 10);
          const periodo = perSel.value;
          if (turnos.some((t) => t.dia === dia && t.periodo === periodo)) { toast('Turno já adicionado'); return; }
          turnos.push({ dia, periodo });
          turnos.sort((a, b) => a.dia - b.dia || PERIODOS.indexOf(a.periodo) - PERIODOS.indexOf(b.periodo));
          pintaTurnos();
        },
      }, '+ Adicionar turno'),
    ),
    el('div', { class: 'field' }, el('label', {}, 'Forma de pagamento'), segPag),
    el('div', { class: 'field' }, valorLabel, valorInput),
    el('div', { class: 'field' }, el('label', {}, 'Observações'), obs),
    prof ? el('div', { class: 'field' }, el('label', {}, 'Status'),
      el('div', { class: 'seg' },
        [['ativo', 'Ativo'], ['inativo', 'Inativo']].map(([v, rot]) => el('button', {
          class: v === p.status ? 'active' : '',
          onclick: (e) => {
            p.status = v;
            e.target.parentElement.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
            e.target.classList.add('active');
          },
        }, rot)))) : null,
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        if (!nome.value.trim()) { toast('Informe o nome'); return; }
        const valor = parseValor(valorInput.value);
        Object.assign(p, {
          nome: nome.value.trim(),
          telefone: tel.value.trim(),
          observacoes: obs.value.trim(),
          turnos,
          pagamentoTipo: tipoPag,
          valorTurno: tipoPag === 'por_turno' ? valor : (p.valorTurno || 0),
          valorMensal: tipoPag === 'mensal' ? valor : (p.valorMensal || 0),
        });
        await db.put('professores', p);
        closeSheet();
        toast('Professor salvo');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
    }, 'Salvar'),
  );
}

export async function renderFichaProfessor(view, id) {
  const p = await db.get('professores', id);
  if (!p) { location.hash = '#/professores'; return; }
  setTopbar(p.nome.split(' ')[0],
    el('button', { class: 'btn small secondary', onclick: () => abrirFormProfessor(p) }, 'Editar'));

  const [turmas, despesas, matriculas, alunos] = await Promise.all([
    db.all('turmas'), db.all('despesas'), db.all('matriculas'), db.all('alunos'),
  ]);
  const minhasTurmas = turmas.filter((t) => (t.professorIds || []).includes(id));
  const comp = mesAtual();
  const devido = valorDevidoNoMes(p, comp, { matriculas, turmas });
  const pagamentos = despesas.filter((d) => d.professorId === id)
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));

  const wa = telHref(p.telefone);
  view.append(el('div', { class: 'card' },
    el('div', { style: 'display:flex; align-items:center; gap:12px; margin-bottom:8px' },
      el('div', { class: 'avatar', style: 'width:52px;height:52px;font-size:1.2rem' }, iniciais(p.nome)),
      el('div', {},
        el('div', { style: 'font-weight:700; font-size:1.05rem' }, p.nome),
        el('span', { class: 'badge ' + (p.status === 'ativo' ? 'ok' : 'bad') }, p.status === 'ativo' ? 'Ativo' : 'Inativo')),
    ),
    el('p', { class: 'muted' }, '🕐 ' + descreveTurnos(p)),
    el('p', { class: 'muted mt' },
      p.pagamentoTipo === 'mensal'
        ? `Pagamento fixo: ${brl(p.valorMensal)}/mês`
        : `${brl(p.valorTurno)} por turno`),
    el('div', { class: 'stat mt' },
      el('div', { class: 'stat-label' }, 'A pagar este mês'),
      el('div', { class: 'stat-value' }, brl(devido))),
    p.observacoes ? el('p', { class: 'muted mt' }, p.observacoes) : null,
    wa ? el('a', { href: wa, target: '_blank', class: 'btn secondary mt', style: 'text-decoration:none' }, '💬 WhatsApp') : null,
  ));

  const cardT = el('div', { class: 'card' }, el('h2', {}, 'Turmas vinculadas'));
  if (!minhasTurmas.length) cardT.append(el('p', { class: 'muted' }, 'Nenhuma turma vinculada.'));
  for (const t of minhasTurmas) {
    cardT.append(el('div', { class: 'list-item' },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, t.nome),
        el('div', { class: 'li-sub' }, (t.horarios || []).map((h) => `${DIAS[h.dia]} ${h.hora}`).join(' · ')))));
  }
  view.append(cardT);

  // Aulas individuais em que essa professora recebe repasse por aula.
  const repasses = matriculas.filter((m) =>
    m.profId === id && m.status !== 'cancelada' && m.profValorAula > 0);
  if (repasses.length) {
    const cardR = el('div', { class: 'card' }, el('h2', {}, 'Aulas individuais (repasse)'));
    for (const m of repasses) {
      const aluno = alunos.find((a) => a.id === m.alunoId) || { nome: '?' };
      const nomes = (m.turmaIds || [])
        .map((tid) => turmas.find((t) => t.id === tid))
        .filter((t) => t && t.tipo === 'individual')
        .map((t) => t.nome).join(' + ');
      cardR.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + m.alunoId },
        el('div', { class: 'avatar' }, iniciais(aluno.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, aluno.nome),
          el('div', { class: 'li-sub' }, nomes)),
        el('div', { class: 'li-right' },
          el('div', { style: 'font-weight:700' }, brl(m.profValorAula)),
          el('div', { class: 'muted', style: 'font-size:.7rem' },
            m.status === 'pausada' ? 'pausada' : (m.profValorTipo === 'mes' ? 'por mês' : 'por aula'))),
      ));
    }
    view.append(cardR);
  }

  const cardP = el('div', { class: 'card' }, el('h2', {}, 'Pagamentos feitos'));
  if (!pagamentos.length) cardP.append(el('p', { class: 'muted' }, 'Nenhum pagamento registrado.'));
  for (const d of pagamentos.slice(0, 12)) {
    cardP.append(el('div', { class: 'list-item' },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, d.competencia ? d.competencia.split('-').reverse().join('/') : d.descricao),
        el('div', { class: 'li-sub' }, d.data ? d.data.split('-').reverse().join('/') : '')),
      el('div', { class: 'li-right', style: 'font-weight:700; color:var(--bad)' }, brl(d.valor))));
  }
  view.append(cardP);

  view.append(el('button', {
    class: 'btn danger',
    onclick: async () => {
      if (await confirmSheet(`Excluir ${p.nome}? As turmas vinculadas ficam sem professor.`, { danger: true, okLabel: 'Excluir professor' })) {
        for (const t of minhasTurmas) {
          t.professorIds = (t.professorIds || []).filter((x) => x !== id);
          await db.put('turmas', t);
        }
        await db.del('professores', id);
        toast('Professor excluído');
        location.hash = '#/professores';
      }
    },
  }, 'Excluir professor'));
}
