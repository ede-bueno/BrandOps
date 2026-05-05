# BrandOps

Plataforma interna para gestão multi-marca de operações print on demand.

## Baseline restaurado

- checkout restaurado em `2026-05-05` para o commit `315c833d9e12cac37d29edaf2860f07178bdc53f`
- esse baseline corresponde ao deploy de produção do dia `2026-04-01` mostrado na Vercel
- tudo que veio depois na linha `Atlas` / `Torre` / `Alertas` ficou fora deste estado restaurado

## O que o sistema cobre hoje

- autenticação real com Supabase
- workspace multi-marca com `SUPER_ADMIN` e acesso isolado por marca
- importação incremental de:
  - `Lista de Pedidos.csv`
  - `Lista de Itens.csv`
  - `Pedidos Pagos.csv`
  - `Meta Export.csv`
  - `feed_facebook.csv`
- deduplicação por chaves de negócio para suportar reimportações por janela
- saneamento persistente de linhas de mídia e pedidos fora da curva
- CMV por tipo de peça com vigência histórica e checkpoint
- centro de custo com lançamento, edição e exclusão de despesas
- dashboard, vendas, mídia, DRE, ajuda e gestão administrativa

## Stack

- `Next.js 15`
- `React 19`
- `TypeScript`
- `Supabase`
- `Tailwind CSS v4`

## Rodando localmente

1. Instale dependências:

```bash
npm install
```

2. Configure o ambiente:

```bash
cp .env.example .env.local
```

3. Preencha no `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

4. Rode em desenvolvimento:

```bash
npm run dev
```

5. Ou valide build de produção:

```bash
npm run build
npm run start
```

## Validações recomendadas antes de deploy

```bash
npm run check
npm run build
```

## Estrutura importante

- `app/` rotas e telas
- `components/` shell, provider e UI compartilhada
- `lib/brandops/` parsing CSV, acesso a dados e métricas
- `supabase/migrations/` fonte de verdade do schema aplicado
- `docs/` auditorias, handoff e documentação operacional

## Deploy

Guia objetivo em [docs/DEPLOY_VERCEL.md](C:\BrandOps\BrandOps-new\docs\DEPLOY_VERCEL.md).
