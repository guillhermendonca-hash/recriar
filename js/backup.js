// Exportação e importação de backup em JSON.

import * as db from './db.js';
import { hoje } from './ui.js';

export async function exportarBackup() {
  const dados = { app: 'recriar', versao: 1, exportadoEm: new Date().toISOString() };
  for (const store of db.STORES) {
    dados[store] = await db.all(store);
  }
  const cfg = await db.getConfig();
  cfg.ultimoBackup = hoje();
  await db.saveConfig(cfg);
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const nome = `recriar-backup-${hoje()}.json`;

  // iOS: navigator.share abre a folha de compartilhamento (Arquivos, WhatsApp…).
  const file = new File([blob], nome, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Backup RECRIAR' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function importarBackup(arquivo) {
  const texto = await arquivo.text();
  const dados = JSON.parse(texto);
  if (dados.app !== 'recriar') throw new Error('backup inválido');
  for (const store of db.STORES) {
    if (!Array.isArray(dados[store])) continue;
    await db.clear(store);
    for (const item of dados[store]) {
      await db.put(store, item);
    }
  }
}
