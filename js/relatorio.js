// Relatório da escola: gráfico receita × despesa (6 meses), indicadores e evasão.

import * as db from './db.js';
import { el, brl, mesAtual, fmtMes, hoje } from './ui.js';
import { setTopbar } from './app.js';
import { cobrancasPendentes, avulsasPendentes } from './financeiro.js';

function compAdd(comp, n) {
  const [y, m] = comp.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

export async function renderRelatorio(view) {
  setTopbar('Relatório');
  const [alunos, matriculas, pagamentos, despesas, presencas, avulsas] = await Promise.all([
    db.all('alunos'), db.all('matriculas'), db.all('pagamentos'),
    db.all('despesas'), db.all('presencas'), db.all('avulsas'),
  ]);

  // ---- Receita × despesa por mês (últimos 6) ----
  const meses = [];
  for (let i = 5; i >= 0; i--) meses.push(compAdd(mesAtual(), -i));
  const dados = meses.map((comp) => ({
    comp,
    receita: pagamentos.filter((p) => (p.data || '').slice(0, 7) === comp).reduce((s, p) => s + p.valor, 0),
    despesa: despesas.filter((d) => (d.competencia || (d.data || '').slice(0, 7)) === comp).reduce((s, d) => s + d.valor, 0),
  }));
  const maior = Math.max(1, ...dados.map((d) => Math.max(d.receita, d.despesa)));

  const grafico = el('div', {},
    dados.map((d) => el('div', { style: 'margin-bottom:10px' },
      el('div', { class: 'spread', style: 'font-size:.75rem; margin-bottom:3px' },
        el('span', { style: 'text-transform:capitalize; font-weight:600' }, fmtMes(d.comp)),
        el('span', { class: 'muted' }, `${brl(d.receita)} − ${brl(d.despesa)} = ${brl(d.receita - d.despesa)}`)),
      el('div', { style: `height:10px; border-radius:5px; background:var(--ok); width:${Math.max(2, (d.receita / maior) * 100)}%; margin-bottom:3px` }),
      el('div', { style: `height:10px; border-radius:5px; background:var(--bad); width:${Math.max(2, (d.despesa / maior) * 100)}%` }),
    )),
    el('p', { class: 'muted', style: 'font-size:.7rem; margin-top:6px' }, '🟩 Receita recebida · 🟥 Despesas'),
  );

  // ---- Indicadores ----
  const ativos = new Set(matriculas.filter((m) => m.status === 'ativa')
    .flatMap((m) => [m.alunoId, ...(m.alunosExtras || [])])).size;
  const experimentais = alunos.filter((a) => a.status === 'experimental').length;
  const pend = cobrancasPendentes(matriculas, pagamentos);
  const atrasado = pend.filter((c) => c.status === 'atrasado').reduce((s, c) => s + c.total, 0) +
    avulsasPendentes(avulsas).filter((av) => av.vencimento < hoje()).reduce((s, av) => s + av.valor, 0);

  // Frequência média do mês atual
  const chamadasMes = presencas.filter((p) => (p.data || '').slice(0, 7) === mesAtual());
  let regs = 0, pres = 0;
  for (const c of chamadasMes) {
    for (const v of Object.values(c.registros || {})) { regs++; if (v === 'P') pres++; }
  }

  // ---- Evasão (cancelamentos com motivo) ----
  const canceladas = matriculas.filter((m) => m.status === 'cancelada');
  const motivos = {};
  for (const m of canceladas) {
    const mot = m.motivoCancelamento || 'Não informado';
    motivos[mot] = (motivos[mot] || 0) + 1;
  }

  view.append(
    el('div', { class: 'stat-row' },
      el('div', { class: 'stat' },
        el('div', { class: 'stat-label' }, 'Alunos ativos'),
        el('div', { class: 'stat-value' }, String(ativos))),
      el('div', { class: 'stat' },
        el('div', { class: 'stat-label' }, 'Experimentais'),
        el('div', { class: 'stat-value' }, String(experimentais))),
      el('div', { class: 'stat bad' },
        el('div', { class: 'stat-label' }, 'Inadimplência'),
        el('div', { class: 'stat-value' }, brl(atrasado))),
      el('div', { class: 'stat ok' },
        el('div', { class: 'stat-label' }, 'Frequência do mês'),
        el('div', { class: 'stat-value' }, regs ? Math.round((pres / regs) * 100) + '%' : '—')),
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Receita × despesa — últimos 6 meses'),
      grafico),
    el('div', { class: 'card' },
      el('h2', {}, 'Evasão — motivos de cancelamento'),
      canceladas.length
        ? Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([mot, n]) =>
            el('div', { class: 'spread', style: 'padding:6px 0; border-bottom:1px solid var(--line)' },
              el('span', { style: 'font-size:.9rem' }, mot),
              el('span', { class: 'badge bad' }, String(n))))
        : el('p', { class: 'muted' }, 'Nenhum cancelamento registrado. 🎉')),
    el('button', { class: 'btn no-print', onclick: () => window.print() }, '🖨 Imprimir / Salvar em PDF'),
  );
}
