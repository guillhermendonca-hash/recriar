// Wrapper simples de IndexedDB com API por promessas.
// Stores: alunos, professores, turmas, matriculas, pagamentos, despesas, config.

const DB_NAME = 'recriar';
const DB_VERSION = 2;

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      const mk = (name) => {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      mk('alunos');
      mk('professores');
      mk('turmas');
      mk('matriculas');
      mk('pagamentos');
      mk('despesas');
      mk('config');
      mk('presencas');       // chamada por turma+data
      mk('reposicoes');      // reposições de faltas justificadas
      mk('avulsas');         // cobranças avulsas e aulas avulsas
      mk('despesasFixas');   // contas recorrentes do mês
      mk('espera');          // lista de espera por turma
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const result = fn(s);
    t.oncomplete = () => resolve(result.result !== undefined ? result.result : result._value);
    t.onerror = () => reject(t.error);
  }));
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export async function all(store) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function get(store, id) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function put(store, obj) {
  if (!obj.id) obj.id = uid();
  await tx(store, 'readwrite', (s) => s.put(obj));
  return obj;
}

export async function del(store, id) {
  await tx(store, 'readwrite', (s) => s.delete(id));
}

export async function clear(store) {
  await tx(store, 'readwrite', (s) => s.clear());
}

// ---------- Config ----------

const CONFIG_ID = 'config';

export async function getConfig() {
  const cfg = await get('config', CONFIG_ID);
  const padrao = {
    id: CONFIG_ID,
    escolaNome: 'Recriar — Aulas de Artes Visuais',
    escolaEndereco: '',
    escolaTelefone: '',
    escolaResponsavel: '',
    escolaInstagram: '',
    descontos: { mensal: 0, bimestral: 5, trimestral: 10 },
    tema: 'auto',
    avisoDias: 7,
  };
  return cfg ? { ...padrao, ...cfg } : padrao;
}

export async function saveConfig(cfg) {
  cfg.id = CONFIG_ID;
  return put('config', cfg);
}

export const STORES = ['alunos', 'professores', 'turmas', 'matriculas', 'pagamentos', 'despesas',
  'presencas', 'reposicoes', 'avulsas', 'despesasFixas', 'espera', 'config'];

// ---------- Migrações de dados (rodam no boot; são idempotentes) ----------

export async function migrar() {
  // Turma: professorId único → lista professorIds ('eu' representa a dona da escola).
  for (const t of await all('turmas')) {
    if (!t.professorIds) {
      t.professorIds = t.professorId ? [t.professorId] : ['eu'];
      delete t.professorId;
      await put('turmas', t);
    }
  }
  // Matrícula: histórico de períodos de cobrança.
  for (const m of await all('matriculas')) {
    if (!m.periodos && m.vigenciaInicio) {
      m.periodos = [{ inicio: m.vigenciaInicio, fim: m.vigenciaFim }];
      await put('matriculas', m);
    }
  }
}
