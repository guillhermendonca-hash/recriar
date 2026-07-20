# RECRIAR — Gestão de Matrículas da Escola de Artes

App web para iPhone (PWA) que controla alunos, matrículas, turmas, professores auxiliares, horários, renovações e finanças de uma escola de artes.

**100% offline e sem servidor**: os dados ficam gravados no próprio aparelho (IndexedDB). Sem mensalidade, sem API, sem conta.

## Funcionalidades

- **Alunos** — cadastro com responsável e WhatsApp, busca, ficha completa com matrículas e histórico de pagamentos.
- **Professores auxiliares** — turnos de trabalho (dia + período) e valor a pagar por turno ou fixo mensal; total do mês calculado automaticamente.
- **Turmas** — em grupo (com controle de vagas) ou aulas individuais, com dias/horários e professor vinculado.
- **Agenda** — grade semanal com ocupação de cada turma.
- **Matrículas** — planos mensal, bimestral ou trimestral com desconto sugerido; renovação calculada automaticamente; alertas de vencimento.
- **Financeiro** — mensalidades por mês (pago/pendente/atrasado), despesas por categoria, pagamentos a professores e resultado mensal.
- **Recibos** — recibo de pagamento imprimível/compartilhável em PDF pelo iOS.
- **Backup** — exportar/restaurar todos os dados em arquivo JSON.

## Rodar localmente

```bash
python3 -m http.server 8765 --directory .
# abra http://localhost:8765
```

## Instalar no iPhone

1. Publique a pasta em um endereço HTTPS (GitHub Pages).
2. Abra o link no Safari.
3. Compartilhar → **Adicionar à Tela de Início**.
4. O app abre em tela cheia e funciona offline; os dados nunca saem do aparelho.

> ⚠️ Como os dados são locais, faça backups periódicos em **Mais → Backup → Exportar**.

## Estrutura

- `index.html` — shell do app (abas + roteamento por hash)
- `js/db.js` — wrapper do IndexedDB
- `js/app.js` — roteador
- `js/*.js` — uma tela por módulo (alunos, professores, turmas, agenda, matrículas, financeiro, recibo, dashboard, backup)
- `service-worker.js` — cache offline (incremente `CACHE` ao publicar nova versão)

Sem dependências externas — HTML, CSS e JavaScript puros.
