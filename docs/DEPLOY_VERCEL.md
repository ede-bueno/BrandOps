# Deploy na Vercel

## Baseline de referencia

- deploy de referencia: commit `315c833d9e12cac37d29edaf2860f07178bdc53f`
- data do baseline restaurado: `2026-04-01`
- a restauracao local executada em `2026-05-05` voltou exatamente para esta linha antes das iniciativas `Atlas` / `Torre` / `Alertas`

## Pré-requisitos

- projeto Supabase com migrations aplicadas
- variáveis configuradas na Vercel
- build local passando com `npm run build`

## Variáveis obrigatórias

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

## Variáveis obrigatórias para integrações

- `META_ACCESS_TOKEN`
- `META_API_VERSION` opcional, com fallback para `v19.0`
- `GA4_SERVICE_ACCOUNT_JSON` ou `GA4_SERVICE_ACCOUNT_FILE`

## Preflight operacional das integrações

- a tela `Integrações` agora executa um preflight server-side antes do sync;
- `Meta` em modo `api` exige `adAccountId` salvo na marca e `META_ACCESS_TOKEN` no backend;
- `GA4` em modo `api` exige `propertyId` salvo na marca e credencial de service account no backend;
- quando faltar configuração ou segredo, a tela exibe status `bloqueado` e desabilita o botão de sincronização.

## Passo a passo

1. Importar o repositório na Vercel.
2. Framework preset: `Next.js`.
3. Adicionar as variáveis de ambiente acima em `Project Settings > Environment Variables`.
4. Garantir que o comando de build fique como padrão do projeto:

```bash
npm run build
```

5. Fazer o primeiro deploy.

## Checklist pós-deploy

- login com superadmin
- troca de marca no cabeçalho
- dashboard carregando
- DRE abrindo sem erro
- CMV com abas `Gestão por tipo` e `Detalhamento por pedido`
- importação aceitando novos CSVs
- saneamento persistindo decisão após reload
- despesas permitindo criar, editar e excluir
- área `Lojas e Pessoas` enviando convite de marca
- aba `Integrações` exibindo `pronto` ou `bloqueado` corretamente para `Meta` e `GA4`

## Observações

- o sistema usa `SUPABASE_SERVICE_ROLE_KEY` apenas em rotas server-side administrativas;
- não exponha a service role no cliente;
- a política de leitura de memberships foi endurecida para reduzir exposição entre membros.
- a deduplicação da `Meta` considera `data + campanha + conjunto + anúncio + platform + placement + device`, tanto no CSV quanto na API.
