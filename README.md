# ts-lsp-mcp

Servidor **MCP (Model Context Protocol)** que expõe o **Language Server nativo do TypeScript 7** (`tsc --lsp --stdio`, compilador escrito em Go) para agentes de código e IDEs compatíveis com MCP.

Este repositório é um fork mantido com correções práticas para **Windows** e **busca de símbolos em servidor frio**, baseado em [`trophygeek/ts-lsp-mcp`](https://github.com/trophygeek/ts-lsp-mcp) (licença MIT).

```text
Agente / Cliente MCP (Antigravity / OpenCode / Freebuff / Claude Code / VS Code)
        │  MCP sobre stdio
        ▼
   ts-lsp-mcp (Node.js)
        │  LSP (JSON-RPC sobre stdio)
        ▼
   tsc --lsp --stdio   (TypeScript 7 nativo, binário Go)
```

---

## O que é e para que serve

Ao analisar código TypeScript/JavaScript com agentes de IA, depender apenas de `grep`/busca textual costuma gerar falsos positivos (comentários, strings, nomes iguais em arquivos diferentes) e falha em rastrear imports com alias, re-exports ou tipos inferidos.

O `ts-lsp-mcp` resolve isso conectando o agente diretamente ao compilador do **TypeScript 7**:

- **Navegação semântica real**: ir para definição, encontrar todas as referências no projeto, ir para definição de tipo e listar implementações.
- **Inspeção de tipos**: obter a assinatura inferida e JSDoc (`ts_hover`) sem precisar ler o arquivo inteiro.
- **Diagnósticos do compilador**: checar erros de tipo de um arquivo (`ts_diagnostics`) usando exatamente o mesmo `tsconfig.json` do projeto.
- **Somente leitura por design**: não expõe ferramentas de rename/edição; alterações continuam no fluxo normal e revisável de edição de arquivos do agente.
- **Ciclo de vida preguiçoso (lazy)**: o processo LSP só sobe na primeira chamada de ferramenta e é reiniciado automaticamente se cair.
- **Verdade do disco**: antes de cada consulta, o arquivo alvo é relido do disco e sincronizado via `didOpen`/`didChange`.

### Por que usar este fork?

Além do projeto original, este fork inclui duas correções importantes:

1. **Resolução do `tsc` local no Windows (`src/config.ts`)**: shims `.bin/tsc` gerados pelo npm no Windows são scripts de shell/cmd e falham ao serem executados diretamente com `spawnSync`. Agora o servidor lê o `package.json` do pacote `typescript` local e executa o entrypoint via `process.execPath` (`node.exe`), validando corretamente a versão `>= 7`.
2. **Busca de símbolos em servidor frio (`src/resolve.ts`)**:
   - Quando `file` é informado junto com `symbol`, o servidor abre o arquivo (`didOpen`) e consulta `textDocument/documentSymbol` (suportando tanto árvore hierárquica com `selectionRange` quanto resposta plana), em vez de depender de `workspace/symbol` ainda não populado.
   - Quando apenas `symbol` é informado e `workspace/symbol` retorna vazio (ou sem match exato), a mensagem informa explicitamente que o índice do workspace pode estar incompleto/não pronto e orienta a passar `file`, evitando falsos negativos.
3. **Testes automatizados (`test/`)**: suite cobrindo resolução no Windows (`test/config.test.mjs`) e resolução de símbolos (`test/resolve.test.mjs`).

---

## Ferramentas MCP disponíveis

Todas as posições (`line` e `column`) são **1-based** (como exibido em editores).

| Ferramenta | O que faz |
| --- | --- |
| `ts_definition` | Vai para a definição de um símbolo (`symbol` ou `file` + `line` + `column`) |
| `ts_type_definition` | Vai para a declaração do **tipo** do símbolo |
| `ts_implementations` | Encontra implementações concretas de uma interface ou membro abstrato |
| `ts_references` | Lista todas as referências reais no projeto inteiro (segue aliases/re-exports) |
| `ts_hover` | Mostra o tipo inferido e JSDoc do símbolo |
| `ts_document_symbols` | Lista a estrutura de um arquivo (`declarations` por padrão ou `depth: "all"`) |
| `ts_workspace_symbols` | Busca fuzzy de símbolos no workspace |
| `ts_diagnostics` | Executa checagem de tipos em um arquivo e retorna erros com contexto |
| `ts_server_info` | Mostra qual binário/versão do TypeScript 7 está sendo usado |

### Exemplos de chamada de alvo

```jsonc
{ "symbol": "greet", "file": "src/example.ts" }    // recomendado em servidor frio
{ "symbol": "offerSpotToWaitlist" }                // busca no índice do workspace
{ "file": "src/example.ts", "line": 10, "column": 17 } // posição exata (1-based)
```

---

## Requisitos

- **Node.js ≥ 18.17** (para executar o `ts-lsp-mcp`)
- **TypeScript 7** disponível para o projeto alvo, por qualquer uma das opções:
  - `npm install -D typescript@^7` no projeto alvo (**recomendado**), ou
  - `npm install -g @typescript/native-preview` (fornece `tsgo`), ou
  - caminho explícito via `--lsp-path` ou variável `TS_LSP_SERVER_PATH`.

Ordem de resolução do binário:
1. `--lsp-path` / `TS_LSP_SERVER_PATH`
2. `node_modules/.bin/tsc` local do projeto (versão `>= 7`)
3. `node_modules/.bin/tsgo` local do projeto
4. `tsgo` no `PATH`
5. `tsc` no `PATH` (versão `>= 7`)

> Um `tsc` do TypeScript `<= 6` não possui a flag `--lsp` e é rejeitado com uma mensagem explicativa.

---

## Instalação e build

```bash
git clone https://github.com/GBShadow/ts-lsp-mcp.git
cd ts-lsp-mcp
npm install
npm run build
```

### Teste rápido (`--self-test`)

Antes de conectar no seu cliente MCP, valide a resolução do TypeScript 7 e o handshake LSP em um projeto real:

```bash
node dist/index.js --root /caminho/do/seu/projeto --self-test
```

No Windows (PowerShell):

```powershell
node C:\caminho\para\ts-lsp-mcp\dist\index.js --root "C:\caminho\do\seu\projeto" --self-test
```

---

## Como configurar nos clientes MCP

### Configuração padrão (`mcp.json` — Freebuff / outros hosts stdio)

```json
{
  "mcpServers": {
    "typescript7-lsp": {
      "command": "node",
      "args": ["/caminho/para/ts-lsp-mcp/dist/index.js"]
    }
  }
}
```

### OpenCode (`~/.config/opencode/opencode.json`)

```json
{
  "mcp": {
    "typescript7-lsp": {
      "type": "local",
      "command": ["node", "/caminho/para/ts-lsp-mcp/dist/index.js"],
      "enabled": true
    }
  }
}
```

### Antigravity (`agy`)

```bash
agy mcp add typescript7-lsp -- node /caminho/para/ts-lsp-mcp/dist/index.js
```

### Claude Code

```bash
claude mcp add ts-lsp -- node /caminho/para/ts-lsp-mcp/dist/index.js --root /caminho/do/seu/projeto
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "ts-lsp": {
      "type": "stdio",
      "command": "node",
      "args": [
        "/caminho/para/ts-lsp-mcp/dist/index.js",
        "--root",
        "${workspaceFolder}"
      ]
    }
  }
}
```

> Em projetos onde o cliente já inicia o servidor com o `cwd` na raiz do repositório, `--root` pode ser omitido.

---

## Flags e variáveis de ambiente

| Flag | Variável de ambiente | Descrição |
| --- | --- | --- |
| `--root <dir>` | `TS_LSP_PROJECT_ROOT` | Diretório raiz do projeto alvo (padrão: `cwd`) |
| `--lsp-path <bin>` | `TS_LSP_SERVER_PATH` | Caminho explícito para o binário TS 7 (`tsc` ou `tsgo`) |
| `--self-test` | — | Resolve o binário, faz handshake LSP e encerra |

---

## Desenvolvimento e testes

```bash
npm run dev       # executa direto de src/ com tsx
npm run build     # compila src/ -> dist/
npm run typecheck # checagem de tipos sem emitir arquivos
npm run lint      # ESLint

# testes unitários
npx --no-install tsx --test test/config.test.mjs test/resolve.test.mjs
```

### Estrutura do projeto

```text
src/
  index.ts          entrypoint CLI e transporte MCP stdio
  config.ts         resolução do binário TS 7 (incl. suporte Windows)
  session.ts        ciclo de vida do LSP (lazy start e restart)
  resolve.ts        resolução de símbolo (documentSymbol + workspace/symbol)
  lsp/
    jsonrpc.ts      framing JSON-RPC (Content-Length)
    client.ts       cliente LSP (handshake, requests, diagnósticos)
    documents.ts    sincronização didOpen/didChange a partir do disco
  mcp/
    server.ts       registro das ferramentas MCP
  util/
    position.ts     conversão 1-based ⇄ 0-based e caminho ⇄ URI
    snippet.ts      recortes de código para contexto/diagnósticos
test/
  config.test.mjs   testes de resolução do shim npm no Windows
  resolve.test.mjs  testes de resolução de símbolos (frio/workspace/ambíguo)
```

---

## Limitações conhecidas

- **Uma linguagem e uma raiz por instância**: arquivos fora de `--root` são rejeitados.
- **Linguagens embutidas ainda não suportadas pelo TS 7 LSP**: SFCs Vue, Svelte, Astro, MDX e templates Angular dependem da API do TS 6. Arquivos `.ts`, `.tsx`, `.js` e `.jsx` são totalmente suportados.
- **Code-fixes / refatorações**: o LSP nativo do TypeScript 7 não expõe o contrato `getCodeFixesAtPosition` da ponte TS 5.x, e este servidor é propositalmente somente leitura.
- **Colunas em UTF-16**: padrão do protocolo LSP (linhas com emoji/caracteres fora do BMP podem variar na contagem de coluna).

---

## Créditos e licença

- Projeto original: [`trophygeek/ts-lsp-mcp`](https://github.com/trophygeek/ts-lsp-mcp)
- Licença: [MIT](LICENSE)
