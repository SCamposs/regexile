# Regexile Companion para Windows

## Atualizações do aplicativo

O Companion verifica as releases públicas do Regexile ao abrir. Em **Ajustes → Atualizações**, use **Verificar agora** ou desligue a verificação de hora em hora. A verificação ao abrir continua ativa.

Quando houver uma versão estável mais recente, a barra superior mostra um indicador. Abra o aviso e escolha **Atualizar e reiniciar**. O Companion baixa o ZIP oficial, confere o SHA-256, substitui os arquivos do aplicativo e reabre na mesma pasta. Isso também funciona com o ZIP portátil. Os perfis ficam no armazenamento local do Companion.

O canal usa releases públicas do GitHub e dispensa conta ou token. Para publicar uma versão atualizável, avance `desktop/companion-version.json` e publique a tag `companion-vX.Y.Z` com o ZIP `Regexile-Companion-vX.Y.Z-windows-x64.zip` e o digest SHA-256 fornecido pelo GitHub. Uma instalação anterior à inclusão do atualizador recebe a primeira versão compatível pelo instalador ou pelo ZIP.

Registre os destaques em `highlights` no manifesto da versão e em uma lista sob **Novidades** na release do GitHub. As notas da próxima versão aparecem em **Ajustes** e na confirmação do download. As notas incluídas no pacote aparecem após um reinício de atualização e podem ser reabertas em **Ajustes**.

## Importar e reavaliar

1. Abra o Companion e crie um perfil com o nome exato do personagem.
2. Em **Build → Conectar PoB2**, selecione o executável oficial do PoB2 uma vez. O Companion guarda a instalação e prepara uma extensão local. Se o nome do perfil for um apelido, salve o nome do personagem em **Configuração do PoB2**.
3. Clique em **Importar e avaliar**. Para as próximas consultas, use **Atualizar e reavaliar**.

O Companion inicia o PoB2 em uma área de trabalho privada do Windows e encerra essa instância após a importação. Se a sessão precisar de autorização, o próprio PoB2 inicia o login da GGG no navegador. O login, o callback e a renovação da sessão ficam no PoB2. A extensão envia ao Companion a build importada, produzida separadamente da build do editor. [Importação no PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.28.0/src/Classes/PoEAPI.lua) · [API de personagens](https://www.pathofexile.com/developer/docs/reference#characters-get).

Feche uma janela que já esteja usando a mesma instalação antes de atualizar pelo Companion. Isso evita sessões simultâneas do PoB2 na mesma pasta. A extensão guarda o Launch.lua original em `Launch.lua.regexile-original`. Se uma atualização do PoB2 retirar a extensão, selecione a instalação novamente em **Build**. A ponte guarda o novo Launch.lua em um backup com o sufixo do hash do conteúdo e preserva o backup anterior. Para desinstalar a ponte, restaure somente o backup que corresponde ao Launch.lua atual ou retire o bloco REGEXILE POB2 LINK do arquivo.

Uma falha de importação preserva a referência anterior. A simulação usa a build efetiva, formada pela referência do PoB2 e pelas correções confirmadas. **Equipamento** organiza as peças por encaixe e compara uma peça em inglês com o slot selecionado. **Árvore** usa o mapa do PoB2 e simula rotas conectadas de um a cinco pontos para dano ou defesa.

## Corrigir a build

Em **Ajustes → MCP local**, ative a leitura do personagem e ligue **Permitir propostas de correção** se quiser receber propostas do Codex. Copie um item identificado em inglês para o cliente local e indique o slot ou o ID do encaixe da joia. Abra **Build → Revisar proposta do MCP local** para ler o antes e o depois e confirmar ou rejeitar o lote.

Em **Correções e histórico**, use **Desfazer última alteração**, **Reverter esta alteração** ou **Restaurar referência**. A reversão gera outro registro. Se uma mudança posterior afetou o mesmo slot, encaixe ou par de armas, revise essa mudança primeiro. A restauração pede confirmação e recupera a referência importada vigente.

Depois de atualizar pelo PoB2, correções já incluídas na importação aparecem como incorporadas. Correções compatíveis exigem **Manter correção** antes de voltar à build efetiva. Mudanças incompatíveis ou sem posição equivalente ficam suspensas para revisão. Use **Usar referência atual** para descartar uma correção pendente. Propostas abertas expiram quando a referência muda.

Nesta versão, o Companion aceita correções de equipamento e de itens em encaixes alocados. A edição de gemas, grupos e passivas no PoB2 continua no próprio PoB2. Uma comparação é temporária. A confirmação no Companion grava uma correção separada e preserva o snapshot de origem e os arquivos do personagem.

Ao testar uma versão nova, guarde uma cópia de `%LOCALAPPDATA%\Regexile\Companion\characters.json` se precisar voltar à v1.1.0. A versão anterior não lê os novos campos de correções gravados depois da atualização.

## Receber sugestões do Codex

O [guia de integração MCP](companion-mcp.md) também cobre o acesso remoto experimental pelo ChatGPT, com configuração, privacidade e solução de problemas.

Em **Ajustes → Codex via MCP**, ligue **Ativar MCP** e copie a configuração STDIO para o Codex local. Se já tiver uma entrada de um pacote anterior, atualize o caminho do mcp.cjs e recarregue a conexão. Use **Build → Copiar pedido de análise** para iniciar a conversa no Codex.

O Codex pode consultar a ficha, simular a build e uma troca de equipamento, e enviar prioridades de equipo e passivas para **Sugestões do Codex**. Clique em uma passiva sugerida para navegar até ela. As ferramentas conferem a revisão da importação. Atualizar a build descarta a revisão anterior. Desativar o MCP ou mudar de perfil revoga a autorização. As permissões antigas de leitura precisam ser ativadas novamente para usar as ferramentas novas.

A análise da IA usa o Codex. O Companion executa cálculos localmente e guarda as sugestões no perfil. O acesso pelo MCP pode enviar os dados que o Codex consultou à OpenAI. [MCP no Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

## Foco e perfis

Para excluir os dados de um personagem no Companion, selecione-o em **Build → Excluir perfil** e confirme. O perfil no jogo e os arquivos do PoB2 ficam intactos.

Em **Build → Definir foco da build**, abra um plano de progressão .build no formato Build Planner do PoE2, como os exportados pelo Mobalytics ou importe um código/XML do PoB2. O Codex recebe o foco como referência para as sugestões. O arquivo de progressão inclui metas por faixa de nível. O PoB2 fornece os itens, habilidades e alocações dos conjuntos selecionados no arquivo de referência.

## Build e testes locais

Para executar o pacote, use Windows x64 com WebView2. O Companion procura Node.js 22 na pasta do executável e na instalação do Windows. Em uma VM sem Node instalado, coloque o `node.exe` x64 oficial ao lado de `Regexile Companion.exe`. Mantenha o restante do pacote na mesma pasta.

Para compilar, use também MinGW-w64 e o compilador do .NET Framework 4.x. Execute `npm ci`, prepare o motor com `powershell -File scripts/engine/setup.ps1 -Desktop` e rode `npm run companion:build`. Para mudar o diretório de saída, passe o caminho como argumento.

- `npm run companion:check` testa, com dados sintéticos, foco, importação local, geometria da árvore, cálculo e publicação de recomendações via MCP.
- `node desktop/ui/check.mjs` testa os fluxos da interface em Chromium headless. Para um pacote fora de build/companion-managed, passe a pasta desse pacote como argumento.

## Distribuição pública

O Companion pode ser distribuído como ZIP portátil. Para gerar o instalador privado da prévia com MCP remoto, compile o pacote experimental e execute `node scripts/build-companion-installer.mjs` com o NSIS no PATH. Para indicar um compilador local, use a variável `REGEXILE_MAKENSIS`. O instalador é por usuário e adiciona um atalho no menu Iniciar e uma entrada de desinstalação. WebView2 e Node.js 22 são pré-requisitos do aplicativo.

Para uma release versionada, passe a pasta do pacote, o caminho do instalador e a versão, por exemplo `node scripts/build-companion-installer.mjs build/companion-remote-preview build/Regexile-Companion-Setup.exe 1.1.0`.

O pacote inclui dados e o sprite da árvore do PoE2. A licença do código do PoB2 e os avisos empacotados devem acompanhar a distribuição. A permissão para redistribuir os assets da GGG precisa ser verificada separadamente. [Proveniência dos assets](../public/game-assets/SOURCES.md) · [Licenças do PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.28.0/LICENSE.md)

A ponte delega a autenticação ao PoB2 instalado. Antes de publicar a integração, confirme com a GGG se o uso do cliente OAuth do PoB2 por uma extensão distribuída pelo Companion atende à regra de um produto por registro. [Orientações para clientes OAuth](https://www.pathofexile.com/developer/docs/index#developer-guidelines)

## Recuperação da Reverie e atualização do motor

A extensão local em [reverie.lua](../scripts/engine/reverie.lua) e [reverie.mjs](../scripts/engine/reverie.mjs) adapta apenas a cópia empacotada do PoB2. O cálculo usa o valor importado da armadura, a qualidade, a duração e os modificadores do frasco. A recuperação contínua funciona sem ativação manual e não dispara custos de uso. Apenas o personagem recebe a recuperação. Frascos únicos não participam. Dois frascos de vida não únicos ou efeitos desconhecidos permanecem como estimativa parcial.

O MCP expõe `ReverieLifePerSecond` e `LifeRegenRecovery`. O saldo já inclui a contribuição da armadura. Não some as duas métricas. A estimativa não mede dano recebido em jogo.

Antes de publicar, confira a versão estável indicada pelo instalador e as notas do patch de PoE2. A referência atual é [PoB2 0.28.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.28.0), com passivas de 1.0.1. Ao atualizar a revisão, verifique se o suporte já existe no upstream antes de reaplicar a extensão, para evitar contagem dupla. Execute `npm run test:engine` com `REGEXILE_ENGINE_ROOT` apontando para o diretório engine do pacote Windows. A revisão e os pontos de aplicação da extensão são verificados durante o build.
