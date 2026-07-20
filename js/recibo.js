// Recibo de pagamento profissional — view imprimível (iOS: Compartilhar → Salvar em PDF).

import * as db from './db.js';
import { el, brl, fmtData, fmtMes } from './ui.js';
import { setTopbar } from './app.js';

export async function renderRecibo(view, pagamentoId) {
  const pag = await db.get('pagamentos', pagamentoId);
  if (!pag) { location.hash = '#/financeiro'; return; }
  const [aluno, matricula, cfg, turmas] = await Promise.all([
    db.get('alunos', pag.alunoId),
    db.get('matriculas', pag.matriculaId),
    db.getConfig(),
    db.all('turmas'),
  ]);
  const nomesTurmas = matricula
    ? (matricula.turmaIds || []).map((tid) => (turmas.find((t) => t.id === tid) || {}).nome || '').filter(Boolean).join(' + ')
    : '';
  const numero = (pag.id || '').slice(-8).toUpperCase();
  const pagador = (aluno && (aluno.responsavel || aluno.nome)) || '—';
  const alunosTodos = await db.all('alunos');
  const participantes = [aluno, ...((matricula && matricula.alunosExtras) || [])
    .map((eid) => alunosTodos.find((x) => x.id === eid))]
    .filter(Boolean).map((x) => x.nome).join(' e ');

  setTopbar('Recibo');

  view.append(
    el('div', { class: 'recibo' },
      el('div', { class: 'recibo-header' },
        el('img', { src: 'icons/logo.png', alt: 'Logo Recriar' }),
        el('div', {},
          el('div', { class: 'recibo-escola' }, cfg.escolaNome || 'Recriar — Aulas de Artes Visuais'),
          el('div', { class: 'recibo-escola-sub' },
            [cfg.escolaEndereco, cfg.escolaTelefone, cfg.escolaInstagram].filter(Boolean).join(' · ')),
        ),
      ),
      el('div', { class: 'recibo-faixa' },
        el('span', {}, 'Recibo de pagamento'),
        el('span', {}, 'Nº ' + numero),
      ),
      el('div', { class: 'recibo-corpo' },
        el('div', { class: 'recibo-valor' },
          el('div', { class: 'rv-rot' }, 'Valor recebido'),
          el('div', { class: 'rv-num' }, brl(pag.valor)),
        ),
        el('p', { style: 'line-height:1.7; font-size:.9rem' },
          'Recebemos de ',
          el('strong', {}, pagador),
          ' a importância acima, referente à prestação de serviços de aulas de artes, conforme discriminado:'),
        el('table', { class: 'recibo-tabela' },
          el('thead', {}, el('tr', {},
            el('th', {}, 'Descrição'),
            el('th', {}, 'Referência'),
            el('th', {}, 'Valor'),
          )),
          el('tbody', {}, el('tr', {},
            el('td', {},
              pag.descricao ||
                ((matricula ? `Plano ${matricula.plano}` : 'Mensalidade') + (nomesTurmas ? ` — ${nomesTurmas}` : '')),
              participantes ? el('div', { style: 'font-size:.75rem; color:#5c7d81; margin-top:2px' }, 'Aluno(s): ' + participantes) : null),
            el('td', { style: 'text-transform:capitalize' },
              pag.periodo ? `${fmtData(pag.periodo)} a ${fmtData(pag.periodoFim)}`
                : pag.competencia ? fmtMes(pag.competencia) : fmtData(pag.data)),
            el('td', { style: 'font-weight:700' }, brl(pag.valor)),
          )),
        ),
        el('div', { class: 'recibo-linha' },
          el('span', {}, 'Forma de pagamento'), el('span', {}, pag.forma || '—')),
        el('div', { class: 'recibo-linha' },
          el('span', {}, 'Data do pagamento'), el('span', {}, fmtData(pag.data))),
        el('div', { class: 'recibo-assinatura' },
          cfg.escolaResponsavel || cfg.escolaNome || 'Recriar'),
      ),
      el('div', { class: 'recibo-rodape' },
        'Recibo gerado pelo app Recriar' + (cfg.escolaInstagram ? ' · ' + cfg.escolaInstagram : '')),
    ),
    el('button', { class: 'btn no-print', onclick: () => window.print() }, '🖨 Imprimir / Salvar em PDF'),
    el('button', { class: 'btn secondary mt no-print', onclick: () => history.back() }, 'Voltar'),
  );
}
