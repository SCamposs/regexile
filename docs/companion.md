# Regexile Companion para Windows

## Capturar um painel

1. Abra [Regexile Companion.exe](../build/companion-v2/Regexile%20Companion.exe) na pasta do build. Mantenha os arquivos vizinhos junto do executável.
2. Crie ou selecione o perfil do personagem no Companion. Em **Ajustes**, habilite **Alt + Shift + C** ou outra combinação disponível.
3. No Path of Exile 2 em modo janela ou janela sem bordas, abra um painel do personagem com os rótulos e valores visíveis. Pressione o atalho com o jogo em primeiro plano. O Companion lê um quadro da janela e processa o texto localmente.
4. Revise o que entrou na ficha. Se a leitura não identificar o personagem, confirme o perfil antes de aplicar. Para acrescentar dados de outro painel, abra-o e acione o atalho de novo.

A captura depende do idioma, da escala e de um painel legível. Leituras inválidas preservam as observações anteriores. A ficha guarda origem e horário por campo e mostra o que ainda está desconhecido. Elementos escondidos, recortes da árvore e tooltips sem contexto não comprovam a build inteira. [Política de leitura da GGG](https://www.pathofexile.com/developer/docs/index#api-policies-and-third-party-requirements).

Você pode complementar o perfil com XML ou código do PoB2 e colar o texto de uma peça copiada no jogo. Uma peça candidata continua separada do equipamento observado. O PoB2 fornece uma referência importada. A data da importação local não indica uma sincronização com a conta.

Para importar sem arquivo, atualize **Passive Tree and Jewels** e **Items and Skills** no PoB2. Na mesma aba **Import/Export**, use **Generate → Copy**. Depois, em **Equipamento** no Companion, clique em **Colar código do PoB2**. O clique importa o código que acabou de ser copiado e atualiza a referência local. O PoB2 é quem consulta a conta da GGG. [Geração do código no PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ImportTab.lua#L183-L209).

Para atualizar a referência sem escolher o arquivo de novo, reimporte o seu personagem no PoB2, salve o mesmo XML e clique em **Recarregar arquivo salvo** no Companion. A associação vale durante a sessão, por perfil. Salvar no PoB2 grava a build aberta. A consulta à conta acontece quando você reimporta as passivas e os itens no PoB2. [Importação do PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ImportTab.lua#L53-L156).

## Consultar a build no Codex

Na área de conexão do Companion, libere o acesso para o perfil ativo. Em **Settings → MCP servers** no Codex local, adicione um servidor STDIO. Use o executável Node e o caminho do arquivo `mcp.cjs` da sua instalação. A interface do Companion mostra a configuração desta cópia do aplicativo.

Configuração TOML equivalente para uma instalação no exemplo abaixo.

```toml
[mcp_servers.regexile-companion]
command = "C:/Program Files/nodejs/node.exe"
args = ["C:/Projetos/regexile/build/companion-v2/mcp.cjs"]
env_vars = ["LOCALAPPDATA"]
```

Com o servidor disponível, pergunte no Codex “Consulte o Regexile Companion e veja quais resistências são conhecidas e quando foram lidas”. A ferramenta `get_current_character` relê o perfil ativo sempre que chamada. Atualizações aparecem na próxima consulta. Trocar de personagem revoga a autorização anterior. Você também pode retirar o acesso a qualquer momento. O Codex pode transmitir os dados lidos à OpenAI para responder à conversa. [MCP no Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

## Build local

Use Windows x64, Node.js 22, Microsoft Edge WebView2 Runtime, .NET Framework e Visual Studio Build Tools com C++ e Windows SDK. Execute `npm ci` e `npm run companion:build` na raiz do repositório. O build empacota a UI React/Base UI, o bridge, o OCR local e o servidor MCP. O SDK WebView2 e os arquivos OCR são baixados com versões e SHA-256 fixados. O executável usa o Node selecionado no momento da compilação. Gere novamente se mudar de instalação do Node. Veja os [pré-requisitos e limites da captura](../desktop/capture/README.md).

O build é local e sem assinatura. O projeto web mantém sua própria ficha Markdown. Veja o [redesenho e critérios de aceitação](companion-redesign.md).

## Verificação local

- `npm run companion:check` usa o executável empacotado para ler uma imagem sintética, confirma a identidade antes de gravar, consulta a ficha via MCP e verifica atualização e revogação sem reiniciar o cliente.
- `node scripts/check-panel-capture.mjs` testa o OCR local com duas escalas e rejeição de alvos inválidos. Gere o auxiliar com `node scripts/build-panel-capture.mjs` antes de rodar esse teste isolado.
- `node desktop/ui/check.mjs` verifica os fluxos da interface em Chromium headless com a ponte WebView2 simulada. Inclui teclado, acessibilidade e o modo compacto.

O caminho com a janela real do PoE2 ainda precisa de uma verificação interativa do atalho, do foco e da leitura na resolução e no idioma usados pelo jogador.
