# Melhorias das telas do CMS (painel editorial)

Análise feita em 09/12/2026 no CMS em produção (luditeca.com), logado como admin, em tela de desktop (1440×900) e de celular (375×812), e lendo o código de `frontend/`.
**Este documento só lista o que fazer. Nada foi aplicado.**

Prioridade: **P0** = erro visível ou risco de perder dados · **P1** = atrapalha o uso todo dia · **P2** = acabamento e consistência.

---

## Resumo: as 10 primeiras coisas a fazer

| # | Prior. | Tela | Melhoria |
|---|---|---|---|
| 1 | P0 | Livros | Capas aparecem **em branco** em todos os cards (bug de nome de campo) |
| 2 | P0 | Livros | Título dos livros **quase invisível** (texto escuro sobre fundo escuro) |
| 3 | P0 | Livros, Área Admin, Usuários | Trocar estado/perfil num `<select>` grava na hora, sem confirmação |
| 4 | P0 | Telemetria | Colunas da tabela se sobrepõem e ficam ilegíveis |
| 5 | P1 | Todas | Português de Portugal misturado com o do Brasil |
| 6 | P1 | Celular | Cabeçalho ocupa ~20% da tela vazio; botões pequenos demais para o dedo |
| 7 | P1 | Livros / Área Admin | Duas telas diferentes para listar os mesmos livros |
| 8 | P1 | Criar/editar livro | 5 caminhos diferentes (new, new-wizard, new-legacy, edit-flow, edit-v2) |
| 9 | P1 | Livros | Sem paginação, ordenação nem visão em lista |
| 10 | P2 | Todas | Três camadas de CSS brigando entre si (Argon + 2 temas próprios) |

---

## 1. Lista de livros (`/books`, arquivo `pages/books/index.js`)

**P0: capas em branco.**
- Os 20 cards mostram um retângulo branco de 160px no lugar da capa.
- Causa: a tela lê `book.cover_image` (linha 85), mas a API devolve `coverImage` e `cover_thumb_url`.
- Usar `cover_thumb_url` (miniatura, mais leve) e cair para `coverImage` se ela não existir.
- Sem capa, mostrar um marcador com a inicial do título e a cor do tipo de livro, não um bloco branco.

**P0: título ilegível.**
- O `<h4>` do card herda a cor padrão do Argon `#32325d` sobre o fundo `#1e293b`: contraste ≈ 1,3:1 (o mínimo para leitura é 4,5:1).
- Definir a cor dos títulos de card no tema escuro (`luditeca-ds.css`) em vez de depender do Argon.

**P0: mudança de estado sem confirmação.**
- Cada card tem um `<select>` "Estado editorial" (Rascunho/Revisão/Publicado/Arquivo) que grava ao mudar.
- Um clique errado tira um livro do app das crianças.
- Trocar por um menu de ações ("Publicar", "Mandar para revisão", "Arquivar"), com confirmação ao **despublicar** ou **arquivar**, e um aviso "Desfazer" por alguns segundos.

**P1: informação duplicada.**
- O card mostra o estado duas vezes: na etiqueta "PUBLICADO" e no `<select>`.
- Deixar só a etiqueta e mover a ação para o menu.

**P1: card pouco útil.**
- "Sem descrição" aparece em todos e ocupa espaço.
- Melhor mostrar: capa, título, tipo, autor, nº de páginas, última edição ("editado há 2 dias por …").

**P1: lista sem controle.**
- Os 20 livros aparecem de uma vez, sem paginação, ordenação (título, data, estado) nem filtro rápido por estado/tipo.
- Adicionar:
  - "chips" de filtro acima da grade: Todos · Rascunho · Revisão · Publicado · Arquivo, com contadores;
  - ordenação;
  - alternância grade ↔ tabela compacta;
  - paginação ou rolagem infinita quando passar de ~24 livros.

**P1: busca escondida.**
- A caixa "Pesquisar catálogo" ocupa um card inteiro, e "Filtros avançados" esconde os filtros.
- Juntar tudo numa barra única: busca + filtros visíveis.

**P2: textos confusos.**
- "Assistente v2 disponível nos links alternativos" não diz ao editor o que fazer; remover.
- O botão "Novo livro" deve ser o botão principal da página, no topo à direita, e abrir a escolha de tipo.

**P2: excluir.**
- O botão vermelho "Excluir" fica no card, ao lado de "Editar".
- Movê-lo para o menu "⋯" e, de preferência, trocar a exclusão definitiva por "Arquivar", com exclusão só na lixeira.

## 2. Área Admin (`/admin`, `pages/admin/index.js`, 546 linhas)

**P1: duplica a lista de livros.**
- A aba "Livros" é outra lista dos mesmos livros, com outro visual: tabela em vez de cards, e o mesmo `<select>` de estado que grava na hora.
- Decidir uma única tela de livros (sugestão: a de `/books` melhorada, com a visão em tabela).
- A Área Admin vira um **painel inicial** com números: livros por estado, rascunhos parados há mais de 30 dias, usuários novos, erros recentes da telemetria e atalhos.

**P1: abas e atalhos misturados.**
- Libras, Atividades, Quebra-cabeça e Pinturas existem só como abas dentro de "Área Admin".
- Os botões "Utilizadores / Trilha / Telemetria" no topo repetem o menu lateral.
- Sugestão: levar Libras, Atividades, Quebra-cabeça e Pinturas para o menu lateral em "Conteúdo", ao lado de Livros, e tirar os botões repetidos.

**P2: estado ilegível na tabela.** A etiqueta de estado aparece abaixo do `<select>` como uma faixa verde sem texto legível.

## 3. Usuários (`/admin/users`)

**P0: perfil muda sem confirmação.**
- O `<select>` de Perfil na tabela grava ao mudar.
- Promover alguém a **Administrador** ou rebaixar um admin precisa de confirmação explícita: "Tornar fulano@… administrador?".
- Impedir que o admin rebaixe a si mesmo e que o último admin seja removido.

**P0: admin define a senha do usuário.**
- O formulário "Criar novo usuário" pede que o admin digite a senha do usuário.
- Melhor: gerar um convite ou link para a pessoa definir a própria senha (o fluxo de "esqueci a senha" já existe).
- Se mantiver a senha: mostrar regras (mínimo 8 caracteres), botão de mostrar/ocultar, e não deixar criar com senha fraca.

**P1: botões coloridos demais.**
- "Editar" (azul-claro) e "Excluir" (vermelho) em todas as linhas chamam mais atenção que os dados.
- Usar um menu "⋯" por linha.
- "Excluir" com confirmação digitando o e-mail, para contas de admin/editor.

**P1: tabela sem busca, filtro nem paginação.** Hoje são 4 usuários; com alunos reais serão centenas. Adicionar busca por e-mail/nome, filtro por perfil e paginação.

**P2: rótulos.**
- Título "Usuários", menu "Utilizadores", coluna "ROLE" (em inglês).
- Padronizar em "Usuários" e "Perfil".

## 4. Autores e Categorias (`/authors`, `/categories`)

**P1: telas vazias e desalinhadas.**
- A busca ocupa metade da largura num card separado.
- A tabela de 1 autor tem a coluna "Biografia" com "—".
- Juntar busca e botão "Novo autor" numa só barra.
- Mostrar quantos livros cada autor tem, com link para a lista filtrada.
- Esconder colunas vazias.

**P1: criar e editar em página separada** (`/authors/new`, `/authors/[id]/edit`) para formulários de 2–3 campos.
- Usar um painel lateral ou modal na própria lista; economiza navegação.

**P2:** o avatar do autor é um círculo cinza; usar as iniciais.

## 5. Criar e editar livro

**P1: caminhos demais.** Hoje existem:
- `/books/new` (escolha de tipo);
- `/books/new-wizard` (assistente por capítulos/PPTX);
- `/books/new-legacy` (formulário antigo);
- `/books/[id]/edit-flow` (etapas: ficha → conteúdo → publicação);
- `/books/[id]/edit-v2` (editor visual, 1730 linhas).

O rodapé do edit-flow manda para outro assistente ("Livro com canvas ou PowerPoint? Usar o assistente…").
- Manter **um** fluxo de criação (escolher tipo → ficha → conteúdo → publicar) com a importação de PPTX como opção dentro da etapa "Conteúdo".
- Remover `new-legacy` depois de confirmar que ninguém usa.

**P1: o indicador de etapas quase não se lê.** O stepper "1 Ficha / 2 Conteúdo / 3 Publicação" tem texto cinza pequeno em pílulas cinza. Aumentar, numerar com destaque e marcar as etapas concluídas.

**P1: formulário estreito numa tela larga.** A ficha usa ~60% da largura e deixa o resto vazio.
- Em desktop: duas colunas, com os campos à esquerda e a capa grande e uma prévia de como o livro aparece no app à direita.

**P1: salvar.**
- Mostrar "Salvo às 10:42" ou "Alterações não salvas".
- Avisar ao sair com alterações pendentes.
- Hoje os botões são só "Cancelar" e "Seguinte".

**P2: campos.**
- "Faixa etária" é texto livre ("Ex.: 4–7 anos"); usar seleção de faixas fixas, para filtrar no app.
- "Descrição" vazia em todos os livros: marcar como recomendada no checklist de publicação (`lib/bookPublishChecklist.js` já existe).

**P2: editor visual.** `edit-v2.jsx` tem 1730 linhas, o que dificulta qualquer melhoria visual. Antes de mexer no design dele, dividir em componentes (painéis já estão em `components/editor/v2/panels`).

## 6. Telemetria e Trilha de ações (`/admin/telemetry`, `/admin/audit`)

**P0: tabela ilegível.**
- As colunas MENSAGEM, HTTP, MS e REQUEST_ID se sobrepõem: o texto de uma passa por cima da outra.
- Cortar texto longo com "…", mostrar o completo ao clicar na linha (painel de detalhes) e dar largura fixa às colunas numéricas.

**P1: falta resumo.**
- São 279 registros listados crus.
- Colocar acima: erros nas últimas 24h, rotas mais lentas e gráfico de erros por dia.
- Colorir o nível (warn amarelo, error vermelho).

**P1: filtros.** "Categoria (contém)" exige saber o nome interno ("http, client.video…"). Trocar por lista de opções e adicionar filtro por data.

**P2:** a coluna UTILIZADOR mostra "—" em quase tudo; esconder quando vazia ou mostrar "sistema".

## 7. Celular e tablet

**P1: cabeçalho gigante.**
- No celular, o topo ocupa ~150px com o menu "☰", o logo, uma engrenagem e o avatar, empilhados e com espaço vazio.
- Reduzir para uma barra de ~56px: ☰ · título da página · avatar.

**P1: alvos de toque pequenos.**
- 14 botões ou seletores com menos de 32px de altura só na tela de Usuários (recomendado: 44px).
- A tabela de usuários e a de livros transbordam na horizontal.
- No celular, trocar tabelas por listas de cartões.

**P1: rolagem lateral.**
- A página fica mais larga que a tela (383px numa tela de 375px), então tudo "balança" para o lado.
- Achar o elemento que estoura (provavelmente tabelas e a barra superior) e limitar com `max-width: 100%`.

## 8. Navegação (menu lateral)

**P1: muitos grupos para poucos itens.** São 5 grupos (Conteúdo, Catálogo, Sistema, Conta, Experiência) para 9 links, com círculos coloridos diferentes em cada ícone. Sugestão:
- **Conteúdo:** Livros, Libras, Atividades, Quebra-cabeça, Pinturas.
- **Catálogo:** Autores, Categorias.
- **Administração** (só admin): Usuários, Trilha de ações, Telemetria.
- "Perfil" e "Sair" vão para o menu do avatar, no topo.
- "App (preview)" vira um botão "Ver no app" no topo.

**P2:**
- Ícones monocromáticos da mesma cor, e cor só no item ativo.
- Destacar o item ativo com barra lateral, além do fundo.

## 9. Textos (pt-PT → pt-BR)

**P1.** O CMS mistura o português de Portugal com o do Brasil. Ocorrências encontradas em `pages/` e `components/`:

| Hoje (pt-PT) | Trocar por (pt-BR) | Ocorrências |
|---|---|---|
| ficheiro(s) | arquivo(s) | ~32 |
| guardar / Guardar | salvar / Salvar | ~31 |
| Seguinte | Próximo | 9 |
| Utilizador(es) | Usuário(s) | 8 |
| Estado editorial | Status | 6 |
| registado | cadastrado | backend |
| ecrã | tela | 1 |
| Carregar imagem | Enviar imagem | 1 |

- Também as mensagens de erro da API (ex.: "Registo público desativado", "Email já registado").
- "Arquivo" é usado como estado editorial e passa a conflitar com "arquivo" (ficheiro). Renomear o estado para **"Arquivado"**.
- Sugestão: centralizar os textos num arquivo (`lib/strings.js`) para revisar tudo num lugar só.

## 10. Base visual (afeta todas as telas)

**P2: três camadas de CSS.**
- `_app.js` carrega o Argon Dashboard (~16 mil linhas, tema claro), depois `argon-luditeca.css` (736 linhas) e `luditeca-ds.css` (1092 linhas), que tentam deixá-lo escuro.
- Cada componente do Argon não sobrescrito aparece com a cor errada; é a origem do título ilegível e das etiquetas sem contraste.
- Plano gradual:
  1. definir as cores, espaçamentos e raios em `styles/tokens.css` como única fonte;
  2. sobrescrever os componentes do Argon usados (card, table, badge, form-control, btn) a partir desses tokens;
  3. a longo prazo, trocar Argon/reactstrap por componentes próprios ou uma biblioteca atual, tela por tela.

**P2: contraste geral.**
- Textos secundários (`text-muted`) e rótulos pequenos (`text-xs`, ~11px) ficam abaixo do contraste mínimo no fundo escuro.
- Revisar com o checklist de acessibilidade (WCAG AA): contraste 4,5:1 e tamanho mínimo de 12–13px.

**P2: estados vazios e carregamento.**
- Listas vazias mostram só a tabela sem linhas.
- Usar uma mensagem com ação ("Nenhum autor ainda. Criar o primeiro") e um esqueleto de carregamento no lugar do spinner.

**P2: tema claro opcional.** Existe `lib/cmsTheme.js`. Se já houver alternância, garantir que as correções acima funcionem nos dois temas.

---

## Ordem sugerida de execução

1. **Correções rápidas (1–2 dias):**
   - capas (§1);
   - cor dos títulos (§1);
   - telemetria sobreposta (§6);
   - confirmação ao mudar estado e perfil (§1, §2, §3);
   - rolagem lateral no celular (§7).
2. **Textos pt-BR (1 dia):** §9, com o arquivo central de textos.
3. **Lista de livros nova + fim da duplicação na Área Admin (3–5 dias):** §1, §2.
4. **Menu lateral e cabeçalho do celular (2 dias):** §7, §8.
5. **Um único fluxo de criação e edição (1–2 semanas):** §5; começar dividindo `edit-v2.jsx`.
6. **Base visual (contínuo):** §10, uma tela por vez, junto das outras mudanças.

Cada etapa sobe pelo deploy automático (`docs/DEPLOY.md`). Vale acrescentar um teste para cada bug do item 1, como o nome do campo da capa, para ele não voltar.
