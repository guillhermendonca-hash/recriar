// Helpers de interface: criação de elementos, sheets, toasts e formatação.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(c));
  }
  return node;
}

// ---------- Sheet (modal deslizante estilo iOS) ----------

export function openSheet(title, ...content) {
  const root = document.getElementById('sheet-root');
  const sheet = el('div', { class: 'sheet' },
    el('div', { class: 'sheet-handle' }),
    title ? el('h2', {}, title) : null,
    ...content,
  );
  const backdrop = el('div', { class: 'sheet-backdrop' }, sheet);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });
  root.innerHTML = '';
  root.append(backdrop);
  return sheet;
}

export function closeSheet() {
  document.getElementById('sheet-root').innerHTML = '';
}

export function confirmSheet(message, { danger = false, okLabel = 'Confirmar' } = {}) {
  return new Promise((resolve) => {
    openSheet(null,
      el('p', { class: 'mt', style: 'margin-bottom:16px; font-size:.95rem;' }, message),
      el('button', {
        class: 'btn' + (danger ? ' danger' : ''),
        onclick: () => { closeSheet(); resolve(true); },
      }, okLabel),
      el('button', {
        class: 'btn secondary mt',
        onclick: () => { closeSheet(); resolve(false); },
      }, 'Cancelar'),
    );
  });
}

// ---------- Toast ----------

export function toast(msg) {
  const root = document.getElementById('toast-root');
  const t = el('div', { class: 'toast' }, msg);
  root.append(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- Formatação ----------

export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DIAS_LONGO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function brl(v) {
  return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function parseValor(str) {
  if (typeof str === 'number') return str;
  const n = parseFloat(String(str).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

export function hoje() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function mesAtual() {
  return hoje().slice(0, 7);
}

export function fmtData(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function fmtMes(comp) {
  if (!comp) return '';
  const [y, m] = comp.split('-');
  const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return nomes[parseInt(m, 10) - 1] + '/' + y;
}

export function addMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1 + n, d);
  // Se o dia estourar o mês (ex.: 31/jan + 1 mês), volta para o último dia do mês.
  if (dt.getDate() !== d) dt.setDate(0);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

export function addDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

export function diffDias(a, b) {
  return Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
}

export function iniciais(nome) {
  return (nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export function telHref(tel) {
  const digits = (tel || '').replace(/\D/g, '');
  return digits ? 'https://wa.me/55' + digits : null;
}

// Link de WhatsApp com mensagem pronta.
export function waLink(tel, msg) {
  const base = telHref(tel);
  return base ? base + '?text=' + encodeURIComponent(msg) : null;
}

// Data (YYYY-MM-DD) da ocorrência de um dia da semana (0-6) na semana atual.
export function dataDoDiaNaSemana(diaSemana) {
  const agora = new Date();
  const delta = diaSemana - agora.getDay();
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + delta);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Ocorrências de um dia da semana (0-6) dentro de um mês 'YYYY-MM'.
export function ocorrenciasNoMes(comp, diaSemana) {
  const [y, m] = comp.split('-').map(Number);
  let count = 0;
  const dt = new Date(y, m - 1, 1);
  while (dt.getMonth() === m - 1) {
    if (dt.getDay() === diaSemana) count++;
    dt.setDate(dt.getDate() + 1);
  }
  return count;
}
