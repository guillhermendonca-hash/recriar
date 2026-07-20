// Turmas e modalidades: grupo (com vagas) ou aula individual.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, confirmSheet, toast,
  brl, parseValor, DIAS, DIAS_LONGO, waLink,
} from './ui.js';
import { setTopbar } from './app.js';

export function descreveHorarios(t) {
  return (t.horarios || []).map((h) => `${DIAS[h.dia]} ${h.hora}`).join(' · ') || 'Sem horário';
}

// Nomes das professoras da turma ('eu' = a dona da escola).
export function nomesProfs(t, profs) {
  return (t.professorIds || [])
    .map((id) => id === 'eu' ? 'Eu' : ((profs.find((p) => p.id === id) || {}).nome))
    .filter(Boolean)
    .join(' + ');
}

export async function ocupacao(turmaId, matriculas) {
  const mats = matriculas || await db.all('matriculas');
  return mats.filter((m) => m.status === 'ativa' && (m.turmaIds || []).includes(turmaId)).length;
}

export async function renderTurmas(view) {
  setTopbar('Turmas');
  const [turmas, profs, matriculas, espera] = await Promise.all([
    db.all('turmas'), db.all('professores'), db.all('matriculas'), db.all('espera'),
  ]);
  turmas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const grupos = turmas.filter((t) => t.tipo !== 'individual');
  const individuais = turmas.filter((t) => t.tipo === 'individual');

  const monta = (titulo, lista, vazio) => {
    const card = el('div', { class: 'card' }, el('h2', {}, titulo));
    if (!lista.length) card.append(el('p', { class: 'muted' }, vazio));
    for (const t of lista) {
      const n = matriculas
        .filter((m) => m.status === 'ativa' && (m.turmaIds || []).includes(t.id))
        .reduce((s, m) => s + 1 + (m.alunosExtras || []).length, 0);
      const cheia = t.tipo !== 'individual' && t.capacidade && n >= t.capacidade;
      card.append(el('div', { class: 'list-item', onclick: () => abrirFormTurma(t) },
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, t.nome),
          el('div', { class: 'li-sub' },
            [descreveHorarios(t), nomesProfs(t, profs), brl(t.valorBase) + '/mês'].filter(Boolean).join(' · '))),
        el('div', { class: 'li-right' },
          el('span', { class: 'badge ' + (cheia ? 'bad' : 'neutral') },
            t.tipo === 'individual' ? (n ? 'Ocupada' : 'Livre') : `${n}/${t.capacidade || '∞'}`)),
      ));
    }
    return card;
  };

  // ---- Lista de espera ----
  const cardEspera = el('div', { class: 'card' }, el('h2', {}, 'Lista de espera'));
  if (!espera.length) cardEspera.append(el('p', { class: 'muted' }, 'Ninguém na espera.'));
  for (const e of espera.sort((a, b) => (a.criadoEm || '').localeCompare(b.criadoEm || ''))) {
    const t = turmas.find((x) => x.id === e.turmaId);
    const n = t ? matriculas.filter((m) => m.status === 'ativa' && (m.turmaIds || []).includes(t.id))
      .reduce((s, m) => s + 1 + (m.alunosExtras || []).length, 0) : 0;
    const temVaga = t && t.tipo !== 'individual' && t.capacidade && n < t.capacidade;
    const wa = waLink(e.telefone,
      `Olá, ${e.nome}! 😊 Abriu uma vaga na turma ${t ? t.nome : ''} aqui na escola. Quer garantir? — Recriar`);
    cardEspera.append(el('div', { class: 'list-item' },
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, e.nome),
        el('div', { class: 'li-sub' }, [(t || {}).nome, e.telefone, e.obs].filter(Boolean).join(' · '))),
      el('div', { class: 'li-right', style: 'display:flex; gap:6px; align-items:center' },
        temVaga ? el('span', { class: 'badge ok' }, 'Tem vaga!') : null,
        wa ? el('a', { href: wa, target: '_blank', class: 'chip', style: 'text-decoration:none' }, '💬') : null,
        el('button', {
          class: 'chip', onclick: async () => {
            await db.del('espera', e.id);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
          },
        }, '✕')),
    ));
  }
  cardEspera.append(el('button', { class: 'btn secondary mt', onclick: sheetEspera }, '+ Adicionar à espera'));

  function sheetEspera() {
    const nomeInput = el('input', { placeholder: 'Nome do interessado' });
    const telInput = el('input', { type: 'tel', placeholder: '(00) 00000-0000' });
    const obsInput = el('input', { placeholder: 'Ex.: prefere sábado de manhã' });
    const turmaSel = el('select', {}, turmas.map((t) => el('option', { value: t.id }, t.nome)));
    openSheet('Adicionar à lista de espera',
      el('div', { class: 'field' }, el('label', {}, 'Nome *'), nomeInput),
      el('div', { class: 'field' }, el('label', {}, 'Telefone / WhatsApp'), telInput),
      el('div', { class: 'field' }, el('label', {}, 'Turma de interesse'), turmaSel),
      el('div', { class: 'field' }, el('label', {}, 'Observação'), obsInput),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          if (!nomeInput.value.trim()) { toast('Informe o nome'); return; }
          await db.put('espera', {
            nome: nomeInput.value.trim(), telefone: telInput.value.trim(),
            turmaId: turmaSel.value, obs: obsInput.value.trim(),
            criadoEm: new Date().toISOString().slice(0, 10),
          });
          closeSheet();
          toast('Adicionado à espera ✓');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        },
      }, 'Salvar'),
    );
  }

  view.append(
    monta('Turmas em grupo', grupos, 'Nenhuma turma em grupo.'),
    monta('Aulas individuais', individuais, 'Nenhuma aula individual.'),
    cardEspera,
    el('button', { class: 'fab', onclick: () => abrirFormTurma() }, '+'),
  );
}

export async function abrirFormTurma(turma) {
  const profs = (await db.all('professores')).filter((p) => p.status !== 'inativo');
  const t = turma || { tipo: 'grupo', horarios: [], capacidade: 8 };
  const horarios = (t.horarios || []).map((h) => ({ ...h }));

  const nome = el('input', { value: t.nome || '', placeholder: 'Ex.: Ballet Infantil' });
  const modalidade = el('input', { value: t.modalidade || '', placeholder: 'Ex.: Ballet, Música, Teatro' });
  const capacidade = el('input', { type: 'number', inputmode: 'numeric', min: 1, value: t.capacidade || 8 });
  const valor = el('input', { inputmode: 'decimal', placeholder: '0,00', value: t.valorBase ? String(t.valorBase).replace('.', ',') : '' });
  const duracao = el('input', { type: 'number', inputmode: 'numeric', min: 15, step: 5, value: t.duracaoMin || 60 });

  let tipoSel = t.tipo;
  const campoCapacidade = el('div', { class: 'field', style: tipoSel === 'individual' ? 'display:none' : '' },
    el('label', {}, 'Vagas'), capacidade);
  const segTipo = el('div', { class: 'seg' },
    [['grupo', 'Turma em grupo'], ['individual', 'Aula individual']].map(([v, rot]) => el('button', {
      class: v === tipoSel ? 'active' : '',
      onclick: (e) => {
        tipoSel = v;
        segTipo.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        campoCapacidade.style.display = v === 'individual' ? 'none' : '';
      },
    }, rot)));

  // Várias professoras por turma: chips de múltipla seleção ('eu' = a dona da escola).
  const selProfs = new Set(t.professorIds || ['eu']);
  const opcoesProfs = [{ id: 'eu', nome: 'Eu mesma' }, ...profs];
  const profChips = el('div', { class: 'chip-row' },
    opcoesProfs.map((p) => el('button', {
      class: 'chip' + (selProfs.has(p.id) ? ' active' : ''),
      onclick: (e) => {
        if (selProfs.has(p.id)) selProfs.delete(p.id);
        else selProfs.add(p.id);
        e.target.classList.toggle('active');
      },
    }, p.nome)));

  // Horários
  const listaHor = el('div', {});
  function pintaHor() {
    listaHor.innerHTML = '';
    horarios.forEach((h, i) => {
      listaHor.append(el('div', { class: 'spread', style: 'padding:6px 0; border-bottom:1px solid var(--line)' },
        el('span', { style: 'font-size:.9rem; font-weight:600' }, `${DIAS_LONGO[h.dia]} às ${h.hora}`),
        el('button', { class: 'chip', onclick: () => { horarios.splice(i, 1); pintaHor(); } }, 'Remover')));
    });
  }
  pintaHor();
  const diaSel = el('select', {}, DIAS_LONGO.map((d, i) => el('option', { value: i, selected: i === 1 ? '' : null }, d)));
  const horaInput = el('input', { type: 'time', value: '14:00' });

  openSheet(turma ? 'Editar turma' : 'Nova turma',
    el('div', { class: 'field' }, el('label', {}, 'Nome *'), nome),
    el('div', { class: 'field-row' },
      el('div', { class: 'field' }, el('label', {}, 'Modalidade'), modalidade),
      el('div', { class: 'field' }, el('label', {}, 'Duração (min)'), duracao),
    ),
    el('div', { class: 'field' }, el('label', {}, 'Tipo'), segTipo),
    el('div', { class: 'field' },
      el('label', {}, 'Dias e horários'),
      listaHor,
      el('div', { class: 'field-row', style: 'margin-top:8px' },
        el('div', { class: 'field' }, diaSel),
        el('div', { class: 'field' }, horaInput),
      ),
      el('button', {
        class: 'btn secondary small',
        onclick: () => {
          if (!horaInput.value) { toast('Informe o horário'); return; }
          const dia = parseInt(diaSel.value, 10);
          if (horarios.some((h) => h.dia === dia && h.hora === horaInput.value)) { toast('Horário já adicionado'); return; }
          horarios.push({ dia, hora: horaInput.value });
          horarios.sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora));
          pintaHor();
        },
      }, '+ Adicionar horário'),
    ),
    el('div', { class: 'field-row' },
      campoCapacidade,
      el('div', { class: 'field' }, el('label', {}, 'Valor base mensal (R$) *'), valor),
    ),
    el('div', { class: 'field' }, el('label', {}, 'Professoras (pode marcar mais de uma)'), profChips),
    el('button', {
      class: 'btn mt',
      onclick: async () => {
        if (!nome.value.trim()) { toast('Informe o nome da turma'); return; }
        if (!horarios.length) { toast('Adicione ao menos um horário'); return; }
        const v = parseValor(valor.value);
        if (!v) { toast('Informe o valor base mensal'); return; }
        Object.assign(t, {
          nome: nome.value.trim(),
          modalidade: modalidade.value.trim(),
          tipo: tipoSel,
          horarios,
          duracaoMin: parseInt(duracao.value, 10) || 60,
          capacidade: tipoSel === 'individual' ? 1 : (parseInt(capacidade.value, 10) || 8),
          valorBase: v,
          professorIds: [...selProfs],
        });
        await db.put('turmas', t);
        closeSheet();
        toast('Turma salva');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      },
    }, 'Salvar turma'),
    turma ? el('button', {
      class: 'btn danger mt',
      onclick: async () => {
        closeSheet();
        if (await confirmSheet(`Excluir a turma ${t.nome}? Ela sai das matrículas dos alunos.`, { danger: true, okLabel: 'Excluir turma' })) {
          const mats = await db.all('matriculas');
          for (const m of mats) {
            if ((m.turmaIds || []).includes(t.id)) {
              m.turmaIds = m.turmaIds.filter((x) => x !== t.id);
              await db.put('matriculas', m);
            }
          }
          await db.del('turmas', t.id);
          toast('Turma excluída');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
      },
    }, 'Excluir turma') : null,
  );
}
