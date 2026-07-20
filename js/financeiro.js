// Financeiro: cobranças por período (pagas de uma vez na renovação),
// despesas, pagamento de professores e resultado do mês.

import * as db from './db.js';
import {
  el, openSheet, closeSheet, confirmSheet, toast,
  brl, parseValor, hoje, mesAtual, fmtData, fmtMes, iniciais, waLink,
} from './ui.js';
import { setTopbar } from './app.js';
import { valorDevidoNoMes } from './professores.js';
import { valorPeriodo, periodosProjetados } from './matriculas.js';

export const FORMAS = ['Pix', 'Dinheiro', 'Cartão', 'Transferência'];
export const CATEGORIAS = ['Aluguel', 'Professores', 'Material', 'Contas', 'Outros'];

function compAdd(comp, n) {
  const [y, m] = comp.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function periodosDe(m) {
  return (m.periodos && m.periodos.length)
    ? m.periodos
    : [{ inicio: m.vigenciaInicio, fim: m.vigenciaFim }];
}

function achaPagamento(m, per, pagamentos) {
  return pagamentos.find((p) => p.matriculaId === m.id &&
    (p.periodo === per.inicio || (!p.periodo && p.competencia === (per.inicio || '').slice(0, 7))));
}

// Período pulado (sem cobrança): começa depois da pausa ou do cancelamento.
function periodoSuspenso(m, per) {
  if (m.status === 'pausada' && per.inicio >= (m.pausadaEm || '')) return true;
  if (m.status === 'cancelada' && per.inicio >= (m.canceladaEm || '')) return true;
  return false;
}

// Cobranças cujo período COMEÇA na competência: o aluno paga o período inteiro
// (valor mensal × meses do plano) no dia da renovação. Meses futuros incluem
// os períodos projetados das matrículas ativas (status "prevista").
export function cobrancasDoMes(comp, matriculas, pagamentos) {
  const out = [];
  for (const m of matriculas) {
    for (const per of periodosProjetados(m, comp)) {
      if ((per.inicio || '').slice(0, 7) !== comp) continue;
      const pag = achaPagamento(m, per, pagamentos);
      if (!pag && periodoSuspenso(m, per)) continue;
      let status = 'pendente';
      if (pag) status = 'pago';
      else if (per.inicio > hoje()) status = 'prevista';
      else if (per.inicio < hoje()) status = 'atrasado';
      out.push({ matricula: m, periodo: per, pagamento: pag, status, total: valorPeriodo(m) });
    }
  }
  return out;
}

// Avulsas em aberto (sem pagamento), para alertas e totais.
export function avulsasPendentes(avulsas) {
  return avulsas.filter((av) => !av.pagamentoId);
}

// Todas as cobranças em aberto até hoje, de qualquer mês (para alertas).
export function cobrancasPendentes(matriculas, pagamentos) {
  const out = [];
  for (const m of matriculas) {
    for (const per of periodosDe(m)) {
      if (!per.inicio || per.inicio > hoje()) continue;
      if (achaPagamento(m, per, pagamentos)) continue;
      if (periodoSuspenso(m, per)) continue;
      out.push({
        matricula: m, periodo: per, total: valorPeriodo(m),
        status: per.inicio < hoje() ? 'atrasado' : 'pendente',
      });
    }
  }
  return out;
}

export async function renderFinanceiro(view) {
  setTopbar('Financeiro');
  const [matriculas, alunos, pagamentos, despesas, profs, turmas, avulsas, fixas, cfg] = await Promise.all([
    db.all('matriculas'), db.all('alunos'), db.all('pagamentos'), db.all('despesas'),
    db.all('professores'), db.all('turmas'), db.all('avulsas'), db.all('despesasFixas'),
    db.getConfig(),
  ]);

  let comp = mesAtual();
  let aba = 'cobrancas';

  const header = el('div', {});
  const conteudo = el('div', {});

  function pinta() {
    // ---- Cabeçalho: navegação de mês + resumo ----
    const cobr = cobrancasDoMes(comp, matriculas, pagamentos);
    const recebido = pagamentos
      .filter((p) => (p.data || '').slice(0, 7) === comp)
      .reduce((s, p) => s + p.valor, 0);
    const avMes = avulsas.filter((av) => (av.vencimento || '').slice(0, 7) === comp);
    const aReceber = cobr.filter((c) => c.status !== 'pago').reduce((s, c) => s + c.total, 0) +
      avMes.filter((av) => !av.pagamentoId).reduce((s, av) => s + av.valor, 0);
    const despMes = despesas.filter((d) => (d.competencia || (d.data || '').slice(0, 7)) === comp);
    const totalDesp = despMes.reduce((s, d) => s + d.valor, 0);
    const resultado = recebido - totalDesp;

    header.innerHTML = '';
    header.append(
      el('div', { class: 'spread', style: 'margin-bottom:12px' },
        el('button', { class: 'chip', onclick: () => { comp = compAdd(comp, -1); pinta(); } }, '‹'),
        el('span', { style: 'font-weight:700; text-transform:capitalize' }, fmtMes(comp)),
        el('button', { class: 'chip', onclick: () => { comp = compAdd(comp, 1); pinta(); } }, '›'),
      ),
      el('div', { class: 'stat-row' },
        el('div', { class: 'stat ok' },
          el('div', { class: 'stat-label' }, 'Recebido'),
          el('div', { class: 'stat-value' }, brl(recebido))),
        el('div', { class: 'stat warn' },
          el('div', { class: 'stat-label' }, 'A receber'),
          el('div', { class: 'stat-value' }, brl(aReceber))),
        el('div', { class: 'stat bad' },
          el('div', { class: 'stat-label' }, 'Despesas'),
          el('div', { class: 'stat-value' }, brl(totalDesp))),
        el('div', { class: 'stat ' + (resultado >= 0 ? 'ok' : 'bad') },
          el('div', { class: 'stat-label' }, 'Resultado'),
          el('div', { class: 'stat-value' }, brl(resultado))),
      ),
      el('div', { class: 'seg' },
        [['cobrancas', 'Cobranças'], ['despesas', 'Despesas'], ['professores', 'Professores']].map(([v, rot]) =>
          el('button', {
            class: v === aba ? 'active' : '',
            onclick: () => { aba = v; pinta(); },
          }, rot))),
    );

    conteudo.innerHTML = '';
    if (aba === 'cobrancas') { pintaCobrancas(cobr); pintaAvulsas(avMes); }
    else if (aba === 'despesas') { pintaFixas(despMes); pintaDespesas(despMes); }
    else pintaProfessores(despMes);
  }

  // ---- Cobranças avulsas (taxas, materiais, aulas avulsas) ----
  function pintaAvulsas(avMes) {
    const antigasAv = avulsas.filter((av) => !av.pagamentoId && (av.vencimento || '').slice(0, 7) < comp);
    if (!avMes.length && !antigasAv.length) return;
    const card = el('div', { class: 'card' }, el('h2', {}, 'Cobranças avulsas'));
    for (const av of [...antigasAv, ...avMes].sort((a, b) => (a.vencimento || '').localeCompare(b.vencimento || ''))) {
      const aluno = alunos.find((a) => a.id === av.alunoId) || { nome: '?' };
      const pago = !!av.pagamentoId;
      const atrasada = !pago && av.vencimento < hoje();
      card.append(el('div', { class: 'list-item', onclick: () => sheetAvulsa(av, aluno) },
        el('div', { class: 'avatar' }, iniciais(aluno.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, aluno.nome),
          el('div', { class: 'li-sub' }, `${av.descricao} · ${brl(av.valor)}`)),
        el('div', { class: 'li-right' },
          el('span', { class: 'badge ' + (pago ? 'ok' : atrasada ? 'bad' : 'warn') },
            pago ? 'Pago' : atrasada ? 'Atrasado' : 'Pendente')),
      ));
    }
    conteudo.append(card);
  }

  function sheetAvulsa(av, aluno) {
    if (av.pagamentoId) {
      openSheet(aluno.nome,
        el('p', { class: 'muted' }, `${av.descricao} — ${brl(av.valor)} (pago)`),
        el('button', { class: 'btn mt', onclick: () => { closeSheet(); location.hash = '#/recibo/' + av.pagamentoId; } }, '🧾 Ver recibo'),
      );
      return;
    }
    const valorInput = el('input', { inputmode: 'decimal', value: av.valor.toFixed(2).replace('.', ',') });
    const dataInput = el('input', { type: 'date', value: hoje() });
    let forma = 'Pix';
    const segForma = el('div', { class: 'seg' },
      FORMAS.map((ff) => el('button', {
        class: ff === forma ? 'active' : '',
        onclick: (e) => {
          forma = ff;
          segForma.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          e.target.classList.add('active');
        },
      }, ff)));
    const wa = waLink(aluno.telefone,
      `Olá${aluno.responsavel ? ', ' + aluno.responsavel : ''}! 😊 Lembrando: ${av.descricao} — ${brl(av.valor)}, vencimento ${fmtData(av.vencimento)}. Qualquer dúvida estou à disposição! — ${cfg.escolaNome}`);
    openSheet('Receber — ' + aluno.nome.split(' ')[0],
      el('p', { class: 'muted', style: 'margin-bottom:12px' }, av.descricao),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Valor (R$)'), valorInput),
        el('div', { class: 'field' }, el('label', {}, 'Data'), dataInput),
      ),
      el('div', { class: 'field' }, el('label', {}, 'Forma de pagamento'), segForma),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          const valor = parseValor(valorInput.value);
          if (!valor) { toast('Informe o valor'); return; }
          const pag = await db.put('pagamentos', {
            avulsaId: av.id, alunoId: av.alunoId, descricao: av.descricao,
            valor, data: dataInput.value || hoje(), forma,
          });
          av.pagamentoId = pag.id;
          av.valor = valor;
          await db.put('avulsas', av);
          pagamentos.push(pag);
          closeSheet();
          toast('Pagamento registrado ✓');
          pinta();
        },
      }, '✓ Confirmar recebimento'),
      wa ? el('a', { href: wa, target: '_blank', class: 'btn secondary mt', style: 'text-decoration:none' }, '💬 Cobrar no WhatsApp') : null,
      el('button', {
        class: 'btn danger mt',
        onclick: async () => {
          closeSheet();
          if (await confirmSheet('Excluir esta cobrança avulsa?', { danger: true, okLabel: 'Excluir' })) {
            await db.del('avulsas', av.id);
            avulsas.splice(avulsas.indexOf(av), 1);
            toast('Cobrança excluída');
            pinta();
          }
        },
      }, 'Excluir cobrança'),
    );
  }

  // ---- Contas fixas do mês (aluguel, contas…) ----
  function pintaFixas(despMes) {
    const card = el('div', { class: 'card' }, el('h2', {}, 'Contas fixas do mês'));
    if (!fixas.length) {
      card.append(el('p', { class: 'muted' }, 'Nenhuma conta fixa cadastrada.'));
    }
    for (const f of fixas.sort((a, b) => (a.diaVencimento || 0) - (b.diaVencimento || 0))) {
      const lancada = despMes.find((d) => d.fixaId === f.id);
      const vencida = !lancada && parseInt(hoje().slice(8, 10), 10) > (f.diaVencimento || 31);
      card.append(el('div', { class: 'list-item', onclick: () => sheetFixa(f) },
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, f.descricao),
          el('div', { class: 'li-sub' }, `${f.categoria} · vence dia ${f.diaVencimento} · ${brl(f.valor)}`)),
        el('div', { class: 'li-right' },
          lancada
            ? el('span', { class: 'badge ok' }, 'Paga')
            : el('button', {
                class: 'btn small ' + (vencida ? 'danger' : 'secondary'),
                onclick: async (e) => {
                  e.stopPropagation();
                  const desp = await db.put('despesas', {
                    descricao: f.descricao, categoria: f.categoria, valor: f.valor,
                    data: hoje(), competencia: comp, fixaId: f.id,
                  });
                  despesas.push(desp);
                  toast(f.descricao + ' lançada ✓');
                  pinta();
                },
              }, vencida ? 'Vencida — pagar' : 'Pagar')),
      ));
    }
    card.append(el('button', { class: 'btn secondary mt', onclick: () => sheetFixa() }, '+ Conta fixa'));
    conteudo.append(card);
  }

  function sheetFixa(fixa) {
    const f = fixa || { categoria: 'Aluguel', diaVencimento: 5 };
    const descInput = el('input', { value: f.descricao || '', placeholder: 'Ex.: Aluguel do salão' });
    const valorInput = el('input', { inputmode: 'decimal', placeholder: '0,00', value: f.valor ? String(f.valor).replace('.', ',') : '' });
    const diaInput = el('input', { type: 'number', inputmode: 'numeric', min: 1, max: 31, value: f.diaVencimento || 5 });
    const catSel = el('select', {}, CATEGORIAS.map((cc) =>
      el('option', { value: cc, selected: cc === f.categoria ? '' : null }, cc)));
    openSheet(fixa ? 'Editar conta fixa' : 'Nova conta fixa',
      el('p', { class: 'muted', style: 'margin-bottom:10px' }, 'Aparece todo mês na lista para você marcar como paga.'),
      el('div', { class: 'field' }, el('label', {}, 'Descrição *'), descInput),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Valor (R$) *'), valorInput),
        el('div', { class: 'field' }, el('label', {}, 'Dia do vencimento'), diaInput),
      ),
      el('div', { class: 'field' }, el('label', {}, 'Categoria'), catSel),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          if (!descInput.value.trim()) { toast('Informe a descrição'); return; }
          const valor = parseValor(valorInput.value);
          if (!valor) { toast('Informe o valor'); return; }
          Object.assign(f, {
            descricao: descInput.value.trim(), valor,
            diaVencimento: parseInt(diaInput.value, 10) || 5, categoria: catSel.value,
          });
          const salva = await db.put('despesasFixas', f);
          if (!fixa) fixas.push(salva);
          closeSheet();
          toast('Conta fixa salva ✓');
          pinta();
        },
      }, 'Salvar'),
      fixa ? el('button', {
        class: 'btn danger mt',
        onclick: async () => {
          closeSheet();
          if (await confirmSheet('Excluir esta conta fixa? (despesas já lançadas não são apagadas)', { danger: true, okLabel: 'Excluir' })) {
            await db.del('despesasFixas', f.id);
            fixas.splice(fixas.indexOf(f), 1);
            pinta();
          }
        },
      }, 'Excluir') : null,
    );
  }

  // ---- Cobranças (uma por período que inicia no mês) ----
  function pintaCobrancas(cobr) {
    const card = el('div', { class: 'card' });
    if (!cobr.length) {
      card.append(el('div', { class: 'empty' },
        el('span', { class: 'empty-icon' }, '💰'),
        'Nenhuma cobrança neste mês.'));
    }
    const ordem = { atrasado: 0, pendente: 1, prevista: 2, pago: 3 };
    cobr.sort((a, b) => ordem[a.status] - ordem[b.status] || a.periodo.inicio.localeCompare(b.periodo.inicio));
    for (const c of cobr) {
      const aluno = alunos.find((a) => a.id === c.matricula.alunoId) || { nome: '?' };
      const badge = c.status === 'pago' ? ['ok', 'Pago']
        : c.status === 'atrasado' ? ['bad', 'Atrasado']
        : c.status === 'prevista' ? ['neutral', 'Prevista'] : ['warn', 'Pendente'];
      card.append(el('div', { class: 'list-item', onclick: () => sheetCobranca(c, aluno) },
        el('div', { class: 'avatar' }, iniciais(aluno.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, aluno.nome),
          el('div', { class: 'li-sub' },
            c.status === 'pago'
              ? `Pago em ${fmtData(c.pagamento.data)} · ${c.pagamento.forma}`
              : `${c.matricula.plano} · ${c.status === 'prevista' ? 'renova' : 'vence'} ${fmtData(c.periodo.inicio)} · ${brl(c.total)}`)),
        el('div', { class: 'li-right' }, el('span', { class: 'badge ' + badge[0] }, badge[1])),
      ));
    }
    conteudo.append(card);

    // Pendências de meses anteriores, para nada ficar esquecido.
    const antigas = cobrancasPendentes(matriculas, pagamentos)
      .filter((c) => c.periodo.inicio.slice(0, 7) < comp);
    if (antigas.length) {
      const card2 = el('div', { class: 'card' }, el('h2', {}, 'Em aberto de meses anteriores'));
      for (const c of antigas) {
        const aluno = alunos.find((a) => a.id === c.matricula.alunoId) || { nome: '?' };
        card2.append(el('div', { class: 'list-item', onclick: () => sheetCobranca(c, aluno) },
          el('div', { class: 'avatar' }, iniciais(aluno.nome)),
          el('div', { class: 'li-main' },
            el('div', { class: 'li-title' }, aluno.nome),
            el('div', { class: 'li-sub' }, `venceu ${fmtData(c.periodo.inicio)} · ${brl(c.total)}`)),
          el('div', { class: 'li-right' }, el('span', { class: 'badge bad' }, 'Atrasado')),
        ));
      }
      conteudo.append(card2);
    }
  }

  function sheetCobranca(c, aluno) {
    const per = c.periodo;
    if (c.status === 'pago') {
      openSheet(aluno.nome,
        el('p', { class: 'muted' },
          `Período ${fmtData(per.inicio)} a ${fmtData(per.fim)} pago em ${fmtData(c.pagamento.data)} (${c.pagamento.forma}) — ${brl(c.pagamento.valor)}`),
        el('button', { class: 'btn mt', onclick: () => { closeSheet(); location.hash = '#/recibo/' + c.pagamento.id; } }, '🧾 Ver recibo'),
        el('button', {
          class: 'btn danger mt',
          onclick: async () => {
            closeSheet();
            if (await confirmSheet('Desfazer este pagamento?', { danger: true, okLabel: 'Desfazer' })) {
              await db.del('pagamentos', c.pagamento.id);
              pagamentos.splice(pagamentos.indexOf(c.pagamento), 1);
              toast('Pagamento desfeito');
              pinta();
            }
          },
        }, 'Desfazer pagamento'),
      );
      return;
    }

    // Registrar pagamento do período inteiro
    const valorInput = el('input', {
      inputmode: 'decimal',
      value: c.total.toFixed(2).replace('.', ','),
    });
    const dataInput = el('input', { type: 'date', value: hoje() });
    let forma = 'Pix';
    const segForma = el('div', { class: 'seg' },
      FORMAS.map((ff) => el('button', {
        class: ff === forma ? 'active' : '',
        onclick: (e) => {
          forma = ff;
          segForma.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          e.target.classList.add('active');
        },
      }, ff)));

    const waCobranca = waLink(aluno.telefone,
      `Olá${aluno.responsavel ? ', ' + aluno.responsavel : ''}! 😊 Lembrando: a ${c.matricula.plano === 'mensal' ? 'mensalidade' : 'parcela do plano ' + c.matricula.plano} de ${aluno.nome.split(' ')[0]} no valor de ${brl(c.total)} ${c.periodo.inicio < hoje() ? 'venceu' : 'vence'} dia ${fmtData(c.periodo.inicio)}. Qualquer dúvida estou à disposição! — ${cfg.escolaNome}`);
    openSheet('Receber de ' + aluno.nome.split(' ')[0],
      el('p', { class: 'muted', style: 'margin-bottom:12px' },
        `Plano ${c.matricula.plano} — período de ${fmtData(per.inicio)} a ${fmtData(per.fim)}`),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Valor (R$)'), valorInput),
        el('div', { class: 'field' }, el('label', {}, 'Data'), dataInput),
      ),
      el('div', { class: 'field' }, el('label', {}, 'Forma de pagamento'), segForma),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          const valor = parseValor(valorInput.value);
          if (!valor) { toast('Informe o valor'); return; }
          const pag = await db.put('pagamentos', {
            matriculaId: c.matricula.id,
            alunoId: c.matricula.alunoId,
            periodo: per.inicio,
            periodoFim: per.fim,
            competencia: per.inicio.slice(0, 7),
            valor,
            data: dataInput.value || hoje(),
            forma,
          });
          pagamentos.push(pag);
          closeSheet();
          toast('Pagamento registrado ✓');
          pinta();
        },
      }, '✓ Confirmar recebimento'),
      waCobranca ? el('a', { href: waCobranca, target: '_blank', class: 'btn secondary mt', style: 'text-decoration:none' }, '💬 Cobrar no WhatsApp') : null,
    );
  }

  // ---- Despesas ----
  function pintaDespesas(despMes) {
    const card = el('div', { class: 'card' });
    if (!despMes.length) {
      card.append(el('div', { class: 'empty' },
        el('span', { class: 'empty-icon' }, '🧾'), 'Nenhuma despesa neste mês.'));
    }
    for (const d of despMes.sort((a, b) => (b.data || '').localeCompare(a.data || ''))) {
      card.append(el('div', { class: 'list-item', onclick: () => sheetDespesa(d) },
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, d.descricao),
          el('div', { class: 'li-sub' }, [d.categoria, fmtData(d.data)].filter(Boolean).join(' · '))),
        el('div', { class: 'li-right', style: 'font-weight:700; color:var(--bad)' }, '− ' + brl(d.valor)),
      ));
    }
    card.append(el('button', { class: 'btn mt', onclick: () => sheetDespesa() }, '+ Nova despesa'));
    conteudo.append(card);
  }

  function sheetDespesa(desp) {
    const d = desp || { data: hoje(), categoria: 'Outros' };
    const descInput = el('input', { value: d.descricao || '', placeholder: 'Ex.: Aluguel do salão' });
    const valorInput = el('input', { inputmode: 'decimal', placeholder: '0,00', value: d.valor ? String(d.valor).replace('.', ',') : '' });
    const dataInput = el('input', { type: 'date', value: d.data || hoje() });
    const catSel = el('select', {}, CATEGORIAS.map((cc) =>
      el('option', { value: cc, selected: cc === d.categoria ? '' : null }, cc)));

    openSheet(desp ? 'Editar despesa' : 'Nova despesa',
      el('div', { class: 'field' }, el('label', {}, 'Descrição *'), descInput),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Valor (R$) *'), valorInput),
        el('div', { class: 'field' }, el('label', {}, 'Data'), dataInput),
      ),
      el('div', { class: 'field' }, el('label', {}, 'Categoria'), catSel),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          if (!descInput.value.trim()) { toast('Informe a descrição'); return; }
          const valor = parseValor(valorInput.value);
          if (!valor) { toast('Informe o valor'); return; }
          Object.assign(d, {
            descricao: descInput.value.trim(),
            valor,
            data: dataInput.value || hoje(),
            competencia: (dataInput.value || hoje()).slice(0, 7),
            categoria: catSel.value,
          });
          const salvo = await db.put('despesas', d);
          if (!desp) despesas.push(salvo);
          closeSheet();
          toast('Despesa salva');
          pinta();
        },
      }, 'Salvar'),
      desp ? el('button', {
        class: 'btn danger mt',
        onclick: async () => {
          closeSheet();
          if (await confirmSheet('Excluir esta despesa?', { danger: true, okLabel: 'Excluir' })) {
            await db.del('despesas', d.id);
            despesas.splice(despesas.indexOf(d), 1);
            toast('Despesa excluída');
            pinta();
          }
        },
      }, 'Excluir') : null,
    );
  }

  // ---- Professores ----
  function pintaProfessores(despMes) {
    const card = el('div', { class: 'card' }, el('h2', {}, 'Pagamentos a professores'));
    const ativos = profs.filter((p) => p.status !== 'inativo');
    if (!ativos.length) {
      card.append(el('p', { class: 'muted' }, 'Nenhum professor auxiliar cadastrado.'));
    }
    for (const p of ativos) {
      const devido = valorDevidoNoMes(p, comp, { matriculas, turmas });
      const pago = despMes.find((d) => d.professorId === p.id);
      card.append(el('div', { class: 'list-item' },
        el('div', { class: 'avatar' }, iniciais(p.nome)),
        el('div', { class: 'li-main' },
          el('div', { class: 'li-title' }, p.nome),
          el('div', { class: 'li-sub' },
            pago ? `Pago em ${fmtData(pago.data)} · ${brl(pago.valor)}` : `A pagar: ${brl(devido)}`)),
        el('div', { class: 'li-right' },
          pago
            ? el('span', { class: 'badge ok' }, 'Pago')
            : el('button', {
                class: 'btn small secondary',
                onclick: () => sheetPagarProfessor(p, devido),
              }, 'Pagar')),
      ));
    }
    conteudo.append(card);
  }

  function sheetPagarProfessor(p, devido) {
    const valorInput = el('input', { inputmode: 'decimal', value: devido ? devido.toFixed(2).replace('.', ',') : '' });
    const dataInput = el('input', { type: 'date', value: hoje() });
    openSheet('Pagar ' + p.nome.split(' ')[0],
      el('p', { class: 'muted', style: 'margin-bottom:12px' },
        `Referente a ${fmtMes(comp)}` + (p.pagamentoTipo === 'por_turno' ? ' (calculado pelos turnos e aulas do mês)' : '')),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Valor (R$)'), valorInput),
        el('div', { class: 'field' }, el('label', {}, 'Data'), dataInput),
      ),
      el('button', {
        class: 'btn mt',
        onclick: async () => {
          const valor = parseValor(valorInput.value);
          if (!valor) { toast('Informe o valor'); return; }
          const desp = await db.put('despesas', {
            descricao: 'Pagamento — ' + p.nome,
            categoria: 'Professores',
            professorId: p.id,
            valor,
            data: dataInput.value || hoje(),
            competencia: comp,
          });
          despesas.push(desp);
          closeSheet();
          toast('Pagamento registrado ✓');
          pinta();
        },
      }, '✓ Marcar como pago'),
    );
  }

  pinta();
  view.append(header, conteudo);
}
