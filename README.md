# Atividades

Ferramenta de controle de atividades da Coordenação de Mobilidade Urbana e Meio Ambiente da Frente Nacional de Prefeitas e Prefeitos (FNP). Começa pela Gerência de Mobilidade Urbana; a Gerência de Meio Ambiente já tem espaço próprio.

- **Tabela:** edição direto na célula, no estilo do Notion.
- **Quadro (kanban):** arrastar entre A fazer, Em andamento, Em revisão e Concluído.
- **Linha do tempo (Gantt):** agrupada por projeto ou pessoa; arrastar move as datas, as bordas mudam início e fim.
- **Gestão:** percentual de dedicação de cada pessoa por projeto, sobre as horas registradas ou sobre a capacidade semanal.

Cada atividade tem nome, descrição, observação, status, projeto, responsável, início, fim, prazo e tempo gasto.

**Stack:** React + Vite + TypeScript, Supabase (Postgres, Auth com Google, Realtime) e deploy na Vercel. O visual segue o Manual de Identidade Visual da FNP (nov/2023).

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha com os dados do Supabase
npm run dev
```

Sem `.env.local`, o app abre em **modo demonstração**, com dados fictícios e sem login. Serve para ver o visual.

## Configuração (uma vez)

### 1. Supabase

1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo).
2. Em **SQL Editor**, rode os arquivos de `supabase/migrations/` em ordem (0001 a 0010; o 0004 é opcional, só dados de exemplo). O 0005 cria as subatividades e o 0006 restringe a visibilidade (membros veem só o que é seu; gerentes, coordenadores e admin veem tudo; o 0007 cria a função coordenador e o 0008 as tabelas de finanças e o 0009 as situações dos lançamentos e o 0010 a situação "Aguardando parceiros", os responsáveis e a urgência dos lançamentos). O 0001 Ele cria as tabelas, as regras de acesso (só e-mails `@fnp.org.br`), o tempo real e os projetos iniciais.
3. Em **Settings → API**, copie a `Project URL` e a chave `anon public`.

### 2. Login com Google

1. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), de preferência no projeto da conta Google Workspace da FNP:
   - Configure a **tela de consentimento OAuth** como **Interna**. Assim, só contas da organização conseguem entrar.
   - Crie uma credencial do tipo **ID do cliente OAuth → Aplicativo da Web**.
   - Em **URIs de redirecionamento autorizados**, adicione `https://<seu-projeto>.supabase.co/auth/v1/callback`.
2. No Supabase, em **Authentication → Providers → Google**, ative o provedor e cole o Client ID e o Client Secret.
3. Em **Authentication → URL Configuration**, coloque a URL da Vercel em **Site URL** e também em **Redirect URLs**, junto com `http://localhost:5173` para desenvolvimento.

O acesso fica restrito ao domínio em três camadas:

- A tela de consentimento interna do Google.
- O parâmetro `hd=fnp.org.br` no login.
- As políticas RLS no banco, que recusam qualquer e-mail de outro domínio, mesmo que alguém consiga um token.

### 3. Vercel

Importe o repositório na Vercel. O framework é detectado como Vite. Em **Environment Variables**, cadastre:

| Variável | Valor |
|---|---|
| `VITE_SUPABASE_URL` | Project URL do Supabase |
| `VITE_SUPABASE_ANON_KEY` | chave `anon public` |
| `VITE_ALLOWED_DOMAIN` | `fnp.org.br` |

### 4. Papéis

Todo mundo entra como `membro`. Para dar papel de gerente (que permite editar a capacidade semanal da equipe e excluir projetos), rode no SQL Editor:

```sql
update public.profiles set role = 'gerente' where email = 'nome.sobrenome@fnp.org.br';  -- exige a migração 0002
```

Para dar o papel `admin`, que também pode mudar o papel de outras pessoas, use o mesmo comando com `'admin'`.

## Regras de acesso (RLS)

| Tabela | Ler | Criar e editar | Excluir |
|---|---|---|---|
| Atividades | toda a equipe | toda a equipe | quem criou, o responsável, gerente ou admin |
| Projetos | toda a equipe | toda a equipe | gerente ou admin |
| Perfis | toda a equipe | o próprio perfil (gerente e admin editam qualquer um) | — |

## Como a visão de Gestão calcula o percentual

- As horas de cada atividade são distribuídas pelos dias úteis entre a data de início e a de fim. Só a parte que cai no período escolhido entra na conta.
- Atividades sem datas contam na data de criação.
- **Base "Horas registradas":** mostra como as horas lançadas por cada pessoa se dividem entre os projetos.
- **Base "Capacidade":** compara com a carga semanal da pessoa (40 h por padrão). O que falta aparece como "Não alocado".

## Estrutura

```
src/
  App.tsx              autenticação, layout (barra lateral, cabeçalho, filtros) e rotas
  lib/store.tsx        dados do Supabase + tempo real + ações (com atualização otimista)
  lib/demo.ts          dados do modo demonstração
  views/               Tabela, Quadro, Linha do tempo, Gestão
  components/          painel de detalhe, seletores, login, projetos
supabase/migrations/   schema SQL
```
