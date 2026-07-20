// Aba "Mais": menu para professores, turmas, renovações, ajustes e backup.

import * as db from './db.js';
import { el, toast, openSheet, closeSheet, confirmSheet } from './ui.js';
import { setTopbar, aplicarTema } from './app.js';
import { exportarBackup, importarBackup } from './backup.js';

export async function renderMais(view) {
  setTopbar('Mais');
  const item = (icone, titulo, sub, hash, onclick) =>
    el('div', { class: 'list-item', onclick: onclick || (() => location.hash = hash) },
      el('span', { style: 'font-size:1.4rem' }, icone),
      el('div', { class: 'li-main' },
        el('div', { class: 'li-title' }, titulo),
        el('div', { class: 'li-sub' }, sub)),
      el('span', { class: 'muted' }, '›'));

  view.append(
    el('div', { class: 'card' },
      item('🎨', 'Professores', 'Auxiliares, turnos e pagamentos', '#/professores'),
      item('💃', 'Turmas', 'Modalidades, horários, vagas e espera', '#/turmas'),
      item('🔄', 'Renovações', 'Vencimentos das matrículas', '#/renovacoes'),
      item('🔁', 'Reposições', 'Faltas justificadas a repor', '#/reposicoes'),
      item('📊', 'Relatório', 'Gráficos, indicadores e evasão', '#/relatorio'),
    ),
    el('div', { class: 'card' },
      item('🏫', 'Dados da escola', 'Nome, endereço e descontos', '#/ajustes'),
      item('💾', 'Backup', 'Exportar ou restaurar os dados', null, () => sheetBackup()),
    ),
    el('p', { class: 'muted', style: 'text-align:center; margin-top:8px' },
      'Recriar · seus dados ficam somente neste aparelho'),
  );
}

function sheetBackup() {
  openSheet('Backup dos dados',
    el('p', { class: 'muted', style: 'margin-bottom:14px' },
      'Os dados ficam somente neste aparelho. Exporte um backup de vez em quando e guarde o arquivo (WhatsApp, e-mail, iCloud…).'),
    el('button', { class: 'btn', onclick: async () => { await exportarBackup(); } }, '⬇️ Exportar backup'),
    el('button', {
      class: 'btn secondary mt',
      onclick: () => {
        const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
        input.addEventListener('change', async () => {
          if (!input.files.length) return;
          closeSheet();
          if (await confirmSheet('Restaurar o backup substitui TODOS os dados atuais do app. Continuar?', { danger: true, okLabel: 'Restaurar backup' })) {
            try {
              await importarBackup(input.files[0]);
              toast('Backup restaurado ✓');
              location.hash = '#/inicio';
              window.dispatchEvent(new HashChangeEvent('hashchange'));
            } catch (e) {
              toast('Arquivo de backup inválido');
            }
          }
        });
        document.body.append(input);
        input.click();
      },
    }, '⬆️ Restaurar backup'),
  );
}

export async function renderAjustes(view) {
  setTopbar('Ajustes');
  const cfg = await db.getConfig();

  const nome = el('input', { value: cfg.escolaNome || '' });
  const end = el('input', { value: cfg.escolaEndereco || '', placeholder: 'Rua, número, bairro' });
  const tel = el('input', { type: 'tel', value: cfg.escolaTelefone || '' });
  const resp = el('input', { value: cfg.escolaResponsavel || '', placeholder: 'Nome que assina o recibo' });
  const insta = el('input', { value: cfg.escolaInstagram || '', placeholder: '@perfil' });
  const dMensal = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100, value: cfg.descontos?.mensal ?? 0 });
  const dBi = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100, value: cfg.descontos?.bimestral ?? 5 });
  const dTri = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 100, value: cfg.descontos?.trimestral ?? 10 });
  const avisoInput = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 60, value: cfg.avisoDias ?? 7 });

  let temaSel = cfg.tema || 'auto';
  const segTema = el('div', { class: 'seg' },
    [['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([v, rot]) => el('button', {
      class: v === temaSel ? 'active' : '',
      onclick: (e) => {
        temaSel = v;
        segTema.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        e.target.classList.add('active');
        aplicarTema(v);
      },
    }, rot)));

  view.append(
    el('div', { class: 'card' },
      el('h2', {}, 'Dados da escola (aparecem no recibo)'),
      el('div', { class: 'field' }, el('label', {}, 'Nome'), nome),
      el('div', { class: 'field' }, el('label', {}, 'Endereço'), end),
      el('div', { class: 'field' }, el('label', {}, 'Telefone'), tel),
      el('div', { class: 'field' }, el('label', {}, 'Responsável (assinatura do recibo)'), resp),
      el('div', { class: 'field' }, el('label', {}, 'Instagram'), insta),
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Aparência'),
      el('div', { class: 'field', style: 'margin-bottom:0' }, el('label', {}, 'Tema do aplicativo'), segTema),
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Aviso de rematrícula'),
      el('p', { class: 'muted', style: 'margin-bottom:10px' },
        'Com quantos dias de antecedência o app avisa que a matrícula vai vencer (alertas do Início e das Renovações, e alarme do lembrete no calendário).'),
      el('div', { class: 'field', style: 'margin-bottom:0' }, el('label', {}, 'Dias de antecedência'), avisoInput),
    ),
    el('div', { class: 'card' },
      el('h2', {}, 'Descontos padrão por plano (%)'),
      el('p', { class: 'muted', style: 'margin-bottom:10px' },
        'Aplicados como sugestão ao criar matrículas — o valor final pode sempre ser ajustado.'),
      el('div', { class: 'field-row' },
        el('div', { class: 'field' }, el('label', {}, 'Mensal'), dMensal),
        el('div', { class: 'field' }, el('label', {}, 'Bimestral'), dBi),
        el('div', { class: 'field' }, el('label', {}, 'Trimestral'), dTri),
      ),
    ),
    el('button', {
      class: 'btn',
      onclick: async () => {
        await db.saveConfig({
          escolaNome: nome.value.trim() || 'Recriar — Aulas de Artes Visuais',
          escolaEndereco: end.value.trim(),
          escolaTelefone: tel.value.trim(),
          escolaResponsavel: resp.value.trim(),
          escolaInstagram: insta.value.trim(),
          descontos: {
            mensal: parseInt(dMensal.value, 10) || 0,
            bimestral: parseInt(dBi.value, 10) || 0,
            trimestral: parseInt(dTri.value, 10) || 0,
          },
          tema: temaSel,
          avisoDias: Math.max(0, parseInt(avisoInput.value, 10) || 7),
        });
        aplicarTema(temaSel);
        toast('Ajustes salvos ✓');
      },
    }, 'Salvar ajustes'),
  );
}
