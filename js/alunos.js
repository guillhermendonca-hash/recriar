// Tela de alunos: lista com busca, cadastro/edição e ficha completa.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, confirmSheet, toast,
  brl, fmtData, fmtMes, hoje, iniciais, telHref, DIAS,
} from './ui.js';
import {
  abrirFormMatricula, infoVigencia, renovarMatricula, cancelarMatricula,
  pausarMatricula, retomarMatricula, baixarLembrete, valorPeriodo, PLANOS,
} from './matriculas.js';
import { setTopbar } from './app.js';

export async function renderAlunos(view) {
  setTopbar('Alunos');
  const alunos = (await db.all('alunos')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const matriculas = await db.all('matriculas');

  let filtro = '';
  let mostrarInativos = false;

  const lista = el('div', { class: 'card' });

  function pinta() {
    lista.innerHTML = '';
    const visiveis = alunos.filter((a) => {
      if (!mostrarInativos && a.status === 'inativo') return false;
      return a.nome.toLowerCase().includes(filtro) ||
        (a.responsavel || '').toLowerCase().includes(filtro);
    });
    if (!visiveis.length) {
      lista.append(el('div', { class: 'empty' },
        el('span', { class: 'empty-icon' }, '🧑‍🎓'),
        alunos.length ? 'Nenhum aluno encontrado.' : 'Nenhum aluno cadastrado ainda. Toque em + para começar.'));
      return;
    }
    for (const a of visiveis) {
      const participa = (m) => m.alunoId === a.id || (m.alunosExtras || []).includes(a.id);
      const mats = matriculas.filter((m) => participa(m) && m.status === 'ativa');
      const pausadas = matriculas.filter((m) => participa(m) && m.status === 'pausada');
      const vig = mats.length
        ? mats.map((m) => infoVigencia(m)).sort((x, y) => x.dias - y.dias)[0]
        : (pausadas.length ? infoVigencia(pausadas[0]) : null);
      lista.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + a.id },
        el('div', { class: 'avatar' }, iniciais(a.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, a.nome),
          el('div', { class: 'li-sub' },
            a.status === 'inativo' ? 'Inativo' :
            mats.length ? `${mats.length} matrícula${mats.length > 1 ? 's' : ''} ativa${mats.length > 1 ? 's' : ''}` :
            pausadas.length ? 'Matrícula pausada' : 'Sem matrícula ativa'),
        ),
        vig ? el('div', { class: 'li-right' }, el('span', { class: 'badge ' + vig.cor }, vig.rotulo)) : null,
      ));
    }
  }

  const busca = el('input', {
    class: 'search-box', type: 'search', placeholder: 'Buscar aluno ou responsável…',
    oninput: (e) => { filtro = e.target.value.toLowerCase().trim(); pinta(); },
  });

  const toggleInativos = el('button', {
    class: 'chip', onclick: (e) => {
      mostrarInativos = !mostrarInativos;
      e.target.classList.toggle('active', mostrarInativos);
      pinta();
    },
  }, 'Mostrar inativos');

  pinta();
  view.append(
    busca,
    el('div', { class: 'chip-row', style: 'margin-bottom:12px' }, toggleInativos),
    lista,
    el('button', { class: 'fab', onclick: () => abrirFormAluno() }, '+'),
  );
}

export function abrirFormAluno(aluno) {
  const a = aluno || { status: 'ativo', criadoEm: hoje() };
  const f = {};

  const campo = (key, label, attrs = {}) => {
    f[key] = el('input', { value: a[key] || '', ...attrs });
    return el('div', { class: 'field' }, el('label', {}, label), f[key]);
  };

  openSheet(aluno ? 'Editar aluno' : 'Novo aluno',
    campo('nome', 'Nome do aluno *', { placeholder: 'Nome completo' }),
    campo('nascimento', 'Data de nascimento', { type: 'date' }),
    campo('responsavel', 'Responsável', { placeholder: 'Nome do responsável' }),
    campo('telefone', 'Telefone / WhatsApp', { type: 'tel', placeholder: '(00) 00000-0000' }),
    el('div', { class: 'field' }, el('label', {}, 'Observações'),
      f.observacoes = el('textarea', { rows: 2 }, a.observacoes || '')),
    aluno ? el('div', { class: 'field' }, el('label', {}, 'Status'),
      f.status = el('select', {},
        el('option', { value: 'ativo', selected: a.status === 'ativo' ? '' : null }, 'Ativo'),
        el('option', { value: 'inativo', selected: a.status === 'inativo' ? '' : null }, 'Inativo'),
      )) : null,
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        const nome = f.nome.value.trim();
        if (!nome) { toast('Informe o nome do aluno'); return; }
        Object.assign(a, {
          nome,
          nascimento: f.nascimento.value,
          responsavel: f.responsavel.value.trim(),
          telefone: f.telefone.value.trim(),
          observacoes: f.observacoes.value.trim(),
          status: f.status ? f.status.value : a.status,
        });
        await db.put('alunos', a);
        closeSheet();
        toast(aluno ? 'Aluno atualizado' : 'Aluno cadastrado');
        const alvo = '#/alunos/' + a.id;
        if (location.hash === alvo) {
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } else if (location.hash.startsWith('#/alunos')) {
          location.hash = alvo;
        }
      },
    }, 'Salvar'),
  );
}

export async function renderFichaAluno(view, id) {
  const a = await db.get('alunos', id);
  if (!a) { location.hash = '#/alunos'; return; }
  setTopbar(a.nome.split(' ')[0],
    el('button', { class: 'btn small secondary', onclick: () => abrirFormAluno(a) }, 'Editar'));

  const [matriculas, turmas, pagamentos] = await Promise.all([
    db.all('matriculas'), db.all('turmas'), db.all('pagamentos'),
  ]);
  const minhas = matriculas.filter((m) => m.alunoId === id && m.status !== 'cancelada');
  const compartilhadas = matriculas.filter((m) =>
    (m.alunosExtras || []).includes(id) && m.status !== 'cancelada');
  const meusPag = pagamentos.filter((p) => p.alunoId === id)
    .sort((x, y) => (y.data || '').localeCompare(x.data || ''));

  // --- Dados ---
  const linha = (rot, val) => val ? el('div', { class: 'spread', style: 'padding:5px 0' },
    el('span', { class: 'muted' }, rot), el('span', { style: 'font-weight:600; font-size:.9rem' }, val)) : null;

  const wa = telHref(a.telefone);
  view.append(el('div', { class: 'card' },
    el('div', { style: 'display:flex; align-items:center; gap:12px; margin-bottom:8px' },
      el('div', { class: 'avatar', style: 'width:52px;height:52px;font-size:1.2rem' }, iniciais(a.nome)),
      el('div', {},
        el('div', { style: 'font-weight:700; font-size:1.05rem' }, a.nome),
        el('span', { class: 'badge ' + (a.status === 'ativo' ? 'ok' : 'bad') }, a.status === 'ativo' ? 'Ativo' : 'Inativo')),
    ),
    linha('Nascimento', a.nascimento && fmtData(a.nascimento)),
    linha('Responsável', a.responsavel),
    linha('Telefone', a.telefone),
    linha('Cadastro', fmtData(a.criadoEm)),
    a.observacoes ? el('p', { class: 'muted mt' }, a.observacoes) : null,
    wa ? el('a', { href: wa, target: '_blank', class: 'btn secondary mt', style: 'text-decoration:none' }, '💬 WhatsApp') : null,
  ));

  // --- Matrículas ---
  const alunosTodos = await db.all('alunos');
  const cardMat = el('div', { class: 'card' }, el('h2', {}, 'Matrículas'));
  if (!minhas.length && !compartilhadas.length) cardMat.append(el('p', { class: 'muted' }, 'Nenhuma matrícula.'));
  for (const m of minhas) {
    const nomes = (m.turmaIds || []).map((tid) => (turmas.find((t) => t.id === tid) || {}).nome || '?').join(' + ');
    const extras = (m.alunosExtras || [])
      .map((eid) => (alunosTodos.find((x) => x.id === eid) || {}).nome)
      .filter(Boolean).map((n) => n.split(' ')[0]).join(', ');
    const vig = infoVigencia(m);
    cardMat.append(el('div', { class: 'list-item', onclick: () => sheetMatricula(m, nomes) },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, nomes || 'Matrícula'),
        el('div', { class: 'li-sub' },
          `Plano ${m.plano} · ${brl(valorPeriodo(m))}/período · até ${fmtData(m.vigenciaFim)}` +
          (extras ? ` · com ${extras}` : '')),
      ),
      el('div', { class: 'li-right' }, el('span', { class: 'badge ' + vig.cor }, vig.rotulo)),
    ));
  }
  // Matrículas em que este aluno participa como irmão/colega (pagamento no titular).
  for (const m of compartilhadas) {
    const titular = alunosTodos.find((x) => x.id === m.alunoId) || { nome: '?' };
    const nomes = (m.turmaIds || []).map((tid) => (turmas.find((t) => t.id === tid) || {}).nome || '?').join(' + ');
    const vig = infoVigencia(m);
    cardMat.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + m.alunoId },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, nomes || 'Matrícula'),
        el('div', { class: 'li-sub' }, `Compartilhada — pagamento na matrícula de ${titular.nome.split(' ')[0]}`)),
      el('div', { class: 'li-right' }, el('span', { class: 'badge ' + vig.cor }, vig.rotulo)),
    ));
  }
  cardMat.append(el('button', { class: 'btn mt', onclick: () => abrirFormMatricula(a) }, '+ Nova matrícula'));
  view.append(cardMat);

  function sheetMatricula(m, nomes) {
    const vig = infoVigencia(m);
    const pausada = m.status === 'pausada';
    openSheet(nomes || 'Matrícula',
      el('p', { class: 'muted' },
        `Plano ${m.plano} (${PLANOS[m.plano].semanas} semanas) — ${brl(m.valor)}/mês · cobrança de ${brl(valorPeriodo(m))} por período`),
      el('p', { class: 'muted' }, `Vigência: ${fmtData(m.vigenciaInicio)} a ${fmtData(m.vigenciaFim)}`),
      pausada ? el('p', { class: 'muted' }, `Pausada desde ${fmtData(m.pausadaEm)} — sem cobranças nem alertas.`) : null,
      el('p', { class: 'mt' }, el('span', { class: 'badge ' + vig.cor }, vig.rotulo)),
      el('button', {
        class: 'btn mt', onclick: () => {
          closeSheet();
          abrirFormMatricula(a, m);
        },
      }, '✏️ Editar matrícula'),
      !pausada ? el('button', {
        class: 'btn secondary mt', onclick: async () => {
          await renovarMatricula(m);
          closeSheet();
          toast('Matrícula renovada até ' + fmtData(m.vigenciaFim));
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
      }, '🔄 Renovar (' + m.plano + ')') : null,
      el('button', {
        class: 'btn secondary mt', onclick: async () => {
          closeSheet();
          if (pausada) {
            await retomarMatricula(m);
            toast('Matrícula retomada — vigência até ' + fmtData(m.vigenciaFim));
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          } else if (await confirmSheet('Pausar esta matrícula? Enquanto pausada, não gera cobranças nem alertas, e a vaga fica livre. Ao retomar, a vigência é estendida pelos dias pausados.', { okLabel: 'Pausar matrícula' })) {
            await pausarMatricula(m);
            toast('Matrícula pausada');
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        },
      }, pausada ? '▶️ Retomar matrícula' : '⏸ Pausar matrícula'),
      el('button', {
        class: 'btn secondary mt', onclick: async () => {
          const cfg = await db.getConfig();
          await baixarLembrete(m, a.nome, cfg.avisoDias ?? 7);
        },
      }, '🔔 Lembrete no calendário'),
      el('button', {
        class: 'btn danger mt', onclick: async () => {
          closeSheet();
          if (await confirmSheet('Cancelar esta matrícula? O aluno sai das turmas e as cobranças param.', { danger: true, okLabel: 'Cancelar matrícula' })) {
            await cancelarMatricula(m);
            toast('Matrícula cancelada');
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          }
        },
      }, 'Cancelar matrícula'),
    );
  }

  // --- Pagamentos ---
  const cardPag = el('div', { class: 'card' }, el('h2', {}, 'Histórico de pagamentos'));
  if (!meusPag.length) cardPag.append(el('p', { class: 'muted' }, 'Nenhum pagamento registrado.'));
  for (const p of meusPag.slice(0, 12)) {
    cardPag.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/recibo/' + p.id },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' },
          p.periodo ? `${fmtData(p.periodo)} – ${fmtData(p.periodoFim)}` : fmtMes(p.competencia)),
        el('div', { class: 'li-sub' }, `${fmtData(p.data)} · ${p.forma || ''}`)),
      el('div', { class: 'li-right', style: 'font-weight:700; color:var(--ok)' }, brl(p.valor)),
    ));
  }
  view.append(cardPag);

  // --- Excluir ---
  view.append(el('button', {
    class: 'btn danger', style: 'margin-bottom:8px',
    onclick: async () => {
      if (await confirmSheet(`Excluir ${a.nome} e todas as suas matrículas e pagamentos? Essa ação não pode ser desfeita.`, { danger: true, okLabel: 'Excluir aluno' })) {
        for (const m of matriculas.filter((m) => m.alunoId === id)) await db.del('matriculas', m.id);
        for (const p of meusPag) await db.del('pagamentos', p.id);
        await db.del('alunos', id);
        toast('Aluno excluído');
        location.hash = '#/alunos';
      }
    },
  }, 'Excluir aluno'));
}
