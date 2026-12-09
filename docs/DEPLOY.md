# Deploy automático (GitHub Actions → VPS)

Todo `git push` para a branch `main` dispara o pipeline em `.github/workflows/ci-cd.yml`:

```
push/PR ─┬─ backend   tipos, testes unitários, testes de integração e segurança da API (Postgres real), build
         ├─ frontend  testes (vitest) + build de produção do Next
         ├─ security  npm audit (alta/crítica = falha) + gitleaks (segredos nos commits novos)
         └─ docker    build das imagens api/web, como na VPS
                 │
                 └─ tudo verde E push na main ─→ deploy na VPS ─→ verifica https://luditeca.com
```

Pull requests e outras branches só correm os testes. Nada vai para produção sem os 4 jobs verdes.

Na VPS, `scripts/deploy.sh`:

1. atualiza `/opt/luditeca-vps` para `origin/main` (só fast-forward; se a VPS tiver alterações locais, aborta sem mexer em nada);
2. constrói as imagens novas com o site antigo ainda no ar;
3. troca os containers `api`/`web` e recarrega o nginx (evita o 502 de 09/12/2026);
4. espera `/api/health` e `/login` responderem; **se falharem em ~90 s, volta sozinho ao commit anterior**.

As migrations do Prisma correm automaticamente no arranque da API.

---

## Configuração (uma vez só)

### 1. Subir este código para o GitHub

```powershell
cd C:\Users\luisr\Desktop\apps\Luditeca\luditeca-vps
git add -A
git commit -m "CI/CD: testes de back/front/segurança e deploy automático"
git push origin main
```

O primeiro push já corre os testes. O deploy vai falhar até terminar os passos 2 a 5. É normal.

### 2. Atualizar a VPS à mão uma última vez

O script de deploy precisa de existir na VPS antes do primeiro deploy automático:

```powershell
ssh -i $env:USERPROFILE\.ssh\globaltec_vps root@187.127.0.245 "cd /opt/luditeca-vps && git pull --ff-only && chmod +x scripts/deploy.sh && FORCE=1 ./scripts/deploy.sh"
```

Isto também aplica a correção do nginx e fecha a porta 4000 da API para a internet.

### 3. Criar a chave SSH só para o GitHub

No seu PC (sem senha, porque é usada pelo robô):

```powershell
ssh-keygen -t ed25519 -N '""' -C "github-actions-luditeca" -f $env:USERPROFILE\.ssh\luditeca_deploy
```

Autorize-a na VPS **restrita a correr só o deploy**. Mesmo que a chave vaze, não abre um shell:

```powershell
$linha = 'command="/opt/luditeca-vps/scripts/deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ' + (Get-Content $env:USERPROFILE\.ssh\luditeca_deploy.pub)
$linha | ssh -i $env:USERPROFILE\.ssh\globaltec_vps root@187.127.0.245 "cat >> ~/.ssh/authorized_keys"
```

Teste (deve imprimir `[deploy …] Já está em … Nada a fazer.`):

```powershell
ssh -i $env:USERPROFILE\.ssh\luditeca_deploy root@187.127.0.245
```

### 4. Gravar os segredos no GitHub

Em **github.com/globalteceducacional/luditeca-vps → Settings → Secrets and variables → Actions → New repository secret**:

| Nome | Valor |
|---|---|
| `VPS_HOST` | `187.127.0.245` |
| `VPS_SSH_KEY` | conteúdo inteiro de `luditeca_deploy` (a chave **privada**, sem `.pub`) |
| `VPS_KNOWN_HOSTS` | saída de `ssh-keyscan -t ed25519 187.127.0.245` |

Para copiar a chave privada:

```powershell
Get-Content $env:USERPROFILE\.ssh\luditeca_deploy -Raw | Set-Clipboard
```

Depois de gravar, apague-a da área de transferência (copie outra coisa qualquer).

### 5. (Recomendado) Proteger a `main`

**Settings → Branches → Add rule** para `main`:
- *Require status checks to pass*: marque `Backend`, `Frontend`, `Segurança`, `Imagens Docker`.
- *Require a pull request before merging* (se trabalharem mais pessoas).

Opcional: em **Settings → Environments → production**, adicione *Required reviewers* para cada deploy precisar de um clique de aprovação.

---

## Dia a dia

**Fluxo simples (direto na main):**

```powershell
git add -A
git commit -m "Descrição da melhoria"
git push
```

Acompanhe em **GitHub → Actions**. Em ~5–8 min está no ar. Se algum teste falhar, o deploy não acontece; o erro aparece no job vermelho.

**Fluxo com revisão (recomendado):**

```powershell
git checkout -b melhoria/nome-curto
git push -u origin melhoria/nome-curto
```

Abra um Pull Request: os testes correm no PR. Ao fazer *Merge*, o deploy dispara.

**Voltar uma versão:** faça `git revert <commit>` e `git push`. O pipeline publica a reversão.
Deploy manual de emergência na VPS: `ssh root@187.127.0.245 /opt/luditeca-vps/scripts/deploy.sh`.

---

## Correr os testes no seu PC

```powershell
# Backend: unitários (sem base de dados)
cd backend; npm test

# Backend: integração + segurança (cria/limpa a base luditeca_test; nunca toca na luditeca)
$env:TEST_DATABASE_URL = "postgresql://USUARIO:SENHA@localhost:5432/luditeca_test"
npm run test:integration

# Frontend
cd ..\frontend; npx vitest run
```

O que os testes de segurança cobrem (`backend/test/integration/security.test.ts`):
- tokens inválidos, forjados, expirados, `alg: none` e com papel inventado → 401;
- matriz de permissões: aluno/professor/editor não acedem a rotas de admin; aluno/professor não criam livros;
- aluno não consegue promover-se a admin pelo perfil;
- listagens não expõem hashes de senha;
- login com SQL injection / tipos inesperados → 4xx, nunca 500;
- `/media` bloqueia *path traversal*;
- CORS só para origens permitidas.

## Exceções conhecidas da auditoria

`audit-ci.json` lista vulnerabilidades aceites temporariamente, com motivo:

- `GHSA-ggr8-5vv4-36mx` (deepmerge-ts, alta): vem do CLI `prisma` (`@prisma/config`), usado só para migrations; só há correção no Prisma 7 (atualização maior). Remover quando migrarem para o Prisma 7.
