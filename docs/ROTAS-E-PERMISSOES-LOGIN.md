# Rotas e permissões de login (Luditeca VPS)

Referência única para **autenticação JWT**, **papéis** (`UserRole`) e **quem pode chamar cada rota** da API Fastify.  
Ficheiros de origem: `backend/src/plugins/auth.ts`, `backend/src/lib/roles.ts`, rotas em `backend/src/routes/*.ts`.

---

## 1. Como funciona o login

| Item | Detalhe |
|------|---------|
| **Obter token** | `POST /auth/login` com JSON `{ "email", "password" }` (sem Bearer). Resposta inclui `access_token` (JWT). |
| **Chamadas autenticadas** | Cabeçalho `Authorization: Bearer <access_token>`. O hook `registerAuth` em `plugins/auth.ts` preenche `request.user` se o token for válido. |
| **Papel no token** | O JWT inclui `role` (`admin`, `editor`, `professor`, `aluno`). Papéis desconhecidos são rejeitados (não autentica). |
| **Sessão no CMS** | O frontend guarda o token (ex.: `localStorage`) e usa `apiFetch`, que anexa o Bearer automaticamente. |

---

## 2. Papéis (`UserRole`)

| Papel | Uso típico |
|-------|------------|
| **admin** | CMS completo, utilizadores, categorias/autores (escrita), auditoria, tudo o que **editor** faz. |
| **editor** | CMS: livros, média, import PPTX, leitura de autores; **não** gere utilizadores nem categorias (escrita) nem auditoria global. |
| **professor** | Área “app” no Next (`/app`); não deve usar rotas de edição CMS (o layout do CMS redireciona). |
| **aluno** | Idem professor. |

**Helpers na API** (todos exigem JWT válido exceto onde está “Público”):

| Helper | Papéis permitidos | Erro se falhar |
|--------|-------------------|----------------|
| `requireAuth` | Qualquer utilizador autenticado | **401** `Não autenticado.` |
| `requireCmsEditor` | `admin`, `editor` | **401** se não autenticado; **403** `Sem permissão.` se for `professor`/`aluno`. |
| `requireAdmin` | `admin` | **401** / **403** conforme acima. |
| `requireAppUser` | `aluno`, `professor`, `admin`, `editor` | Leitura na app infantil (`/app/*`). `admin`/`editor` incluídos para testes no mesmo build. |

---

## 3. Rotas de autenticação e sessão

| Método | Rota | Autenticação | Notas |
|--------|------|--------------|--------|
| `POST` | `/auth/login` | **Pública** | Credenciais inválidas → **401**. |
| `POST` | `/auth/register` | **Pública** | Só se `ENABLE_PUBLIC_REGISTER=true` no servidor; caso contrário **403**. |
| `POST` | `/auth/forgot-password` | **Pública** | Resposta genérica `{ ok: true }` (não revela se o email existe). |
| `POST` | `/auth/reset-password` | **Pública** | Corpo `{ token, password }`; token inválido/expirado → **400**. |
| `GET` | `/auth/me` | **requireAuth** | Perfil do utilizador autenticado. |
| `PATCH` | `/auth/profile` | **requireAuth** | Nome / avatar no modelo User/Profile. |
| `POST` | `/auth/change-password` | **requireAuth** | `{ currentPassword, newPassword }`. |
| `GET` | `/me/profile` | **requireAuth** | Perfil aluno/app (JSON estendido). |
| `PATCH` | `/me/profile` | **requireAuth** | Atualiza progresso, favoritos, etc. |
| `GET` | `/me/favorites/books` | **requireAuth** | Livros favoritos do perfil. |

---

## 4. Rotas administrativas e utilizadores

| Método | Rota | Permissão |
|--------|------|-----------|
| `GET` | `/admin/audit-logs` | **requireAdmin** (query: `limit`, `offset`, `book_id`, `action_code`) |
| `GET` | `/users` | **requireAdmin** |
| `POST` | `/users` | **requireAdmin** |
| `PATCH` | `/users/:id` | **requireAdmin** |
| `DELETE` | `/users/:id` | **requireAdmin** |

---

## 5. Livros e importação

| Método | Rota | Permissão |
|--------|------|-----------|
| `GET` | `/books` | **requireAuth** (qualquer papel autenticado) |
| `GET` | `/books/:id` | **requireAuth** |
| `POST` | `/books` | **requireCmsEditor** |
| `PATCH` | `/books/:id` | **requireCmsEditor** (inclui `workflow_status` / `workflowStatus`) |
| `DELETE` | `/books/:id` | **requireCmsEditor** |
| `POST` | `/books/import-pptx` | **requireCmsEditor** |

---

## 6. Autores e categorias

| Método | Rota | Permissão |
|--------|------|-----------|
| `GET` | `/authors` | **requireCmsEditor** |
| `GET` | `/authors/:id` | **requireCmsEditor** |
| `POST` | `/authors` | **requireAdmin** |
| `PATCH` | `/authors/:id` | **requireAdmin** |
| `DELETE` | `/authors/:id` | **requireAdmin** |
| `GET` | `/categories` | **requireAuth** |
| `GET` | `/categories/:id` | **requireAuth** |
| `POST` | `/categories` | **requireAdmin** |
| `PATCH` | `/categories/:id` | **requireAdmin** |
| `DELETE` | `/categories/:id` | **requireAdmin** |

---

## 7. Média (prefixo `/media/*`)

Todas as rotas abaixo usam **requireCmsEditor** (`admin` ou `editor`):

| Método | Rota |
|--------|------|
| `GET` | `/media/list` |
| `GET` | `/media/signed-get` |
| `POST` | `/media/upload` |
| `POST` | `/media/replace` |
| `POST` | `/media/folder` |
| `DELETE` | `/media/object` |
| `POST` | `/media/rename` |
| `POST` | `/media/move` |
| `POST` | `/media/presign` |

> **Nota:** ficheiros estáticos locais `GET /media/*` (storage) são servidos pelo próprio servidor Fastify para desenvolvimento; regras diferentes do proxy em produção (Nginx).

---

## 8. Conteúdo CMS (atividades, LIBRAS, puzzle, pinturas)

Todas usam **requireCmsEditor** (`admin` ou `editor`):

| Recurso | Listagem | Detalhe | Criar | Atualizar | Apagar | Extra |
|---------|----------|---------|-------|-----------|--------|-------|
| Atividades | `GET /activities` | `GET /activities/:id` | `POST /activities` | `PATCH /activities/:id` | `DELETE /activities/:id` | query `is_published` |
| LIBRAS | `GET /libras-lessons` | `GET /libras-lessons/:id` | `POST /libras-lessons` | `PATCH /libras-lessons/:id` | `DELETE /libras-lessons/:id` | `PATCH /libras-lessons/reorder` |
| Puzzle | `GET /puzzle-games` | `GET /puzzle-games/:id` | `POST /puzzle-games` | `PATCH /puzzle-games/:id` | `DELETE /puzzle-games/:id` | |
| Pinturas | `GET /coloring-pages` | `GET /coloring-pages/:id` | `POST /coloring-pages` | `PATCH /coloring-pages/:id` | `DELETE /coloring-pages/:id` | |

---

## 9. API da app infantil (`/app/*`)

Todas usam **requireAppUser**. Retornam apenas conteúdo **publicado** (livros: `workflow_status = published`; demais: `is_published = true`).

| Método | Rota | Notas |
|--------|------|--------|
| `GET` | `/app/books` | Lista leve (sem `pages_v2` completo) |
| `GET` | `/app/books/:id` | Detalhe com `pages_v2` hidratado; query `view=v2\|legacy\|both` |
| `GET` | `/app/activities` | |
| `GET` | `/app/activities/:id` | |
| `GET` | `/app/libras-lessons` | Ordenado por `sort_order` |
| `GET` | `/app/puzzle-games` | |
| `GET` | `/app/coloring-pages` | |

Token de **aluno** ou **professor** que chame `PATCH /puzzle-games/:id` (CMS) recebe **403**.

As listagens de livros (`GET /books`, `GET /app/books`, `GET /me/favorites/books`) devolvem a projeção de cartão (`BOOK_CARD_SELECT`, sem `pages`/`pages_v2`) e o campo **`cover_thumb_url`**: miniatura PNG 400×300 da capa (`.thumbs/{nome}.thumb.png`, gerada no upload), ou `null` se a capa não tiver miniatura. Use-a em grelhas/cartões; a capa original fica para o detalhe.

### Decisão: o app Flutter deve usar `/app/books` (out/2026)

Hoje o app (`luditeca_app`, `LuditecaApiService`) chama `GET /books` e `GET /books/:id`. Essas rotas são do CMS: só exigem login e devolvem **todos** os livros, inclusive `draft`, `review` e `archived`. Um aluno vê rascunhos no catálogo e consegue abri-los.

O app deve migrar para `GET /app/books` e `GET /app/books/:id`:

- filtram `workflow_status = published` (o detalhe devolve 404 para os outros estados);
- o envelope é o mesmo (`{ data, total, limit, skip }`), com o mesmo cartão e o mesmo `cover_thumb_url`; o detalhe usa a mesma hidratação e o mesmo `view=v2|legacy|both`;
- `requireAppUser` aceita `aluno`, `professor`, `admin` e `editor`, os mesmos papéis que usam o app hoje;
- o `total` passa a contar só os publicados, o que também reduz a paginação.

A troca é só no app: basta mudar os dois caminhos em `LuditecaApiService`, sem mudar o parse. As rotas `/books*` ficam como estão para o CMS. `GET /me/favorites/books` ainda não filtra por estado: um favorito que voltou a rascunho continua a aparecer na lista, embora o detalhe via `/app/books/:id` dê 404.

---

## 10. Outros

| Método | Rota | Permissão |
|--------|------|-----------|
| `GET` | `/health` | **Pública** |

---

## 11. Portal Next.js (CMS) — rotas de página e quem acede

Comportamento resumido (ver `frontend/pages/*`, `frontend/components/Layout.js`, `frontend/lib/roles.js`):

| Rota | Acesso |
|------|--------|
| `/login`, `/forgot-password`, `/reset-password` | Qualquer visitante. |
| `/`, `/books`, `/books/new`, `/books/[id]/edit`, `/books/[id]/edit-v2`, `/profile` | Utilizador autenticado com papel **admin** ou **editor** (CMS). |
| `/authors`, `/authors/*`, `/categories`, `/categories/*` | Só **admin** (links no layout). |
| `/admin`, `/admin/puzzle`, `/admin/coloring`, `/admin/activities`, `/admin/libras` | **admin** ou **editor** (hub e gestão de conteúdo). |
| `/admin/users`, `/admin/audit` | Só **admin**. |
| `/app`, `/app/library`, `/app/activities`, `/app/libras`, `/app/puzzle`, `/app/coloring` | **aluno**, **professor** (e **admin**/**editor** para testes). |

Se um **aluno** ou **professor** aceder a rotas do CMS, o `Layout` redireciona para `/app`.

---

## 12. Resumo visual (matriz rápida)

Legenda por coluna: **books GET** = `GET /books` e `GET /books/:id` (`requireAuth`); **books escrita** = `POST|PATCH|DELETE /books` (`requireCmsEditor`).

```
                    │ login │ registo* │ forgot/reset │ auth/me+ │ books GET │ books escrita │ media │ authors GET │ authors escrita │ cat. GET │ cat. escrita │ users │ audit │
────────────────────┼───────┼──────────┼────────────────┼──────────┼───────────┼─────────────────┼───────┼───────────────┼─────────────────┼──────────┼──────────────┼───────┼───────│
Público             │  ✓   │   ✓*     │       ✓        │    ✗     │     ✗     │        ✗        │  ✗    │       ✗       │        ✗        │    ✗     │      ✗       │  ✗    │  ✗    │
professor / aluno   │  —   │    —     │       —        │    ✓     │     ✓     │        ✗        │  ✗    │       ✗       │        ✗        │    ✓     │      ✗       │  ✗    │  ✗    │
editor              │  —   │    —     │       —        │    ✓     │     ✓     │        ✓        │  ✓    │       ✓       │        ✗        │    ✓     │      ✗       │  ✗    │  ✗    │
admin               │  —   │    —     │       —        │    ✓     │     ✓     │        ✓        │  ✓    │       ✓       │        ✓        │    ✓     │      ✓       │  ✓    │  ✓    │
```

\*Registo só se `ENABLE_PUBLIC_REGISTER=true`.

---

*Última atualização alinhada ao código em `luditeca-vps/backend` e `frontend`.*
