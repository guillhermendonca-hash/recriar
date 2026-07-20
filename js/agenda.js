// Agenda: visão semanal (aulas por dia) e visão mensal (calendário com renovações).

import * as db from './db.js';
import { el, openSheet, closeSheet, DIAS, DIAS_LONGO, iniciais, mesAtual, fmtMes, fmtData, hoje, dataDoDiaNaSemana } from './ui.js';
import { setTopbar } from './app.js';
import { abrirFormTurma, nomesProfs } from './turmas.js';
import { periodosProjetados } from './matriculas.js';
import { abrirChamada, abrirAulaAvulsa } from './presenca.js';

export async function renderAgenda(view) {
  setTopbar('Agenda');
  const [turmas, profs, matriculas, alunos] = await Promise.all([
    db.all('turmas'), db.all('professores'), db.all('matriculas'), db.all('alunos'),
  ]);

  let modo = 'semana';
  let diaSel = new Date().getDay();
  if (diaSel === 0) diaSel = 1; // domingo mostra segunda
  let mesCal = mesAtual();

  const segModo = el('div', { class: 'seg' },
    [['semana', '📋 Semana'], ['mes', '📅 Mês']].map(([v, rot]) => el('button', {
      class: v === modo ? 'active' : '',
      onclick: (e) => {
        modo = v;
        segModo.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        pinta();
      },
    }, rot)));

  const corpo = el('div', {});

  function alunosDaTurma(turmaId) {
    const ids = new Set();
    for (const m of matriculas) {
      if (m.status !== 'ativa' || !(m.turmaIds || []).includes(turmaId)) continue;
      ids.add(m.alunoId);
      for (const extra of (m.alunosExtras || [])) ids.add(extra);
    }
    return [...ids]
      .map((id) => alunos.find((a) => a.id === id))
      .filter(Boolean)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  function pinta() {
    corpo.innerHTML = '';
    if (modo === 'semana') pintaSemana();
    else pintaMes();
  }

  // ---------- Visão semanal ----------

  function pintaSemana() {
    const seletor = el('div', { class: 'seg' });
    for (let d = 1; d <= 6; d++) {
      seletor.append(el('button', {
        class: d === diaSel ? 'active' : '',
        onclick: () => { diaSel = d; pinta(); },
      }, DIAS[d]));
    }
    corpo.append(seletor);

    const aulas = [];
    for (const t of turmas) {
      for (const h of (t.horarios || [])) {
        if (h.dia === diaSel) aulas.push({ t, hora: h.hora });
      }
    }
    aulas.sort((a, b) => a.hora.localeCompare(b.hora));

    if (!aulas.length) {
      corpo.append(el('div', { class: 'card' },
        el('div', { class: 'empty' },
          el('span', { class: 'empty-icon' }, '📅'),
          `Nenhuma aula na ${DIAS_LONGO[diaSel].toLowerCase()}.`)));
      return;
    }

    const card = el('div', { class: 'card' });
    for (const { t, hora } of aulas) {
      const insc = alunosDaTurma(t.id);
      const cheia = t.tipo !== 'individual' && t.capacidade && insc.length >= t.capacidade;
      card.append(el('div', { class: 'list-item', onclick: () => sheetTurma(t, hora, insc) },
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, `${hora} — ${t.nome}`),
          el('div', { class: 'li-sub' },
            [nomesProfs(t, profs), (t.duracaoMin || 60) + ' min'].filter(Boolean).join(' · '))),
        el('div', { class: 'li-right' },
          el('span', { class: 'badge ' + (cheia ? 'bad' : insc.length ? 'ok' : 'neutral') },
            t.tipo === 'individual'
              ? (insc.length === 0 ? 'Livre'
                : insc.length === 1 ? insc[0].nome.split(' ')[0]
                : insc.map((a) => a.nome.split(' ')[0]).join(' + '))
              : `${insc.length}/${t.capacidade || '∞'}`)),
      ));
    }
    corpo.append(card);
  }

  function sheetTurma(t, hora, insc) {
    const nomes = nomesProfs(t, profs);
    const dataAula = dataDoDiaNaSemana(diaSel);
    openSheet(`${t.nome} · ${DIAS[diaSel]} ${hora}`,
      nomes ? el('p', { class: 'muted' }, 'Professoras: ' + nomes) : null,
      el('p', { class: 'muted' }, 'Aula desta semana: ' + fmtData(dataAula)),
      el('button', {
        class: 'btn mt',
        onclick: () => { closeSheet(); abrirChamada(t, dataAula, () => window.dispatchEvent(new HashChangeEvent('hashchange'))); },
      }, '📋 Fazer chamada'),
      el('button', {
        class: 'btn secondary mt',
        onclick: () => { closeSheet(); abrirAulaAvulsa(t, dataAula); },
      }, '➕ Aula avulsa'),
      el('h2', { style: 'font-size:.8rem; text-transform:uppercase; color:var(--text-2); margin:14px 0 6px' },
        `Alunos (${insc.length}${t.capacidade ? '/' + t.capacidade : ''})`),
      insc.length
        ? insc.map((a) => el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + a.id },
            el('div', { class: 'avatar', style: 'width:32px;height:32px;font-size:.75rem' }, iniciais(a.nome)),
            el('div', { class: 'li-main' }, el('div', { class: 'li-title', style: 'font-size:.9rem' }, a.nome))))
        : el('p', { class: 'muted' }, 'Nenhum aluno matriculado.'),
      el('button', { class: 'btn secondary mt', onclick: () => abrirFormTurma(t) }, 'Editar turma'),
    );
  }

  // ---------- Visão mensal (calendário com renovações) ----------

  function compAdd(comp, n) {
    const [y, m] = comp.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function pintaMes() {
    // Renovações do mês: fim de cada período (real ou projetado) das matrículas ativas.
    const renov = [];
    for (const m of matriculas) {
      if (m.status !== 'ativa') continue;
      for (const per of periodosProjetados(m, mesCal)) {
        if ((per.fim || '').slice(0, 7) === mesCal) {
          renov.push({ m, data: per.fim });
        }
      }
    }
    renov.sort((a, b) => a.data.localeCompare(b.data));
    const porDia = {};
    for (const r of renov) {
      const d = parseInt(r.data.slice(8, 10), 10);
      porDia[d] = (porDia[d] || 0) + 1;
    }

    corpo.append(el('div', { class: 'spread', style: 'margin-bottom:12px' },
      el('button', { class: 'chip', onclick: () => { mesCal = compAdd(mesCal, -1); pinta(); } }, '‹'),
      el('span', { style: 'font-weight:700; text-transform:capitalize' }, fmtMes(mesCal)),
      el('button', { class: 'chip', onclick: () => { mesCal = compAdd(mesCal, 1); pinta(); } }, '›'),
    ));

    // Grade do calendário
    const [y, mo] = mesCal.split('-').map(Number);
    const primeiro = new Date(y, mo - 1, 1);
    const diasNoMes = new Date(y, mo, 0).getDate();
    const hojeIso = hoje();

    const grade = el('div', { class: 'card' },
      el('div', { class: 'cal-head' }, DIAS.map((d) => el('span', {}, d[0]))),
    );
    const celulas = el('div', { class: 'cal-grid' });
    for (let i = 0; i < primeiro.getDay(); i++) celulas.append(el('span', {}));
    for (let d = 1; d <= diasNoMes; d++) {
      const iso = mesCal + '-' + String(d).padStart(2, '0');
      celulas.append(el('div', {
        class: 'cal-cell' + (iso === hojeIso ? ' hoje' : '') + (porDia[d] ? ' tem-renov' : ''),
      },
        el('span', {}, String(d)),
        porDia[d] ? el('span', { class: 'cal-dot' }, porDia[d] > 1 ? String(porDia[d]) : '') : null,
      ));
    }
    grade.append(celulas,
      el('p', { class: 'muted', style: 'margin-top:10px; font-size:.75rem' },
        '● dias com renovação de matrícula'));
    corpo.append(grade);

    // Lista das renovações do mês
    const card = el('div', { class: 'card' },
      el('h2', {}, 'Renovações de ' + fmtMes(mesCal)));
    if (!renov.length) {
      card.append(el('p', { class: 'muted' }, 'Nenhuma renovação neste mês.'));
    }
    for (const r of renov) {
      const aluno = alunos.find((a) => a.id === r.m.alunoId) || { nome: '?' };
      const nomes = (r.m.turmaIds || []).map((tid) => (turmas.find((t) => t.id === tid) || {}).nome || '?').join(' + ');
      card.append(el('div', { class: 'list-item', onclick: () => location.hash = '#/alunos/' + r.m.alunoId },
        el('div', { class: 'avatar' }, iniciais(aluno.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, aluno.nome),
          el('div', { class: 'li-sub' }, `${nomes} · plano ${r.m.plano}`)),
        el('div', { class: 'li-right' },
          el('span', { class: 'badge ' + (r.data < hojeIso ? 'bad' : 'neutral') }, 'dia ' + r.data.slice(8, 10))),
      ));
    }
    corpo.append(card);
  }

  pinta();
  view.append(segModo, corpo);
}
