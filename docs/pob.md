# Builds PoB2 e árvore passiva

Referência de 12/12/2026 para Path of Exile 2 em inglês. O importador e o worker usam [PoB2 v0.25.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.25.0), revisão `9a094f80853e72e5ca4a71530363dd5ea478dcb0`. A árvore exibida e os IDs de passivas vêm do [export oficial da GGG 1.0.0](https://github.com/grindinggear/poe2-skilltree-export/tree/73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18).

## Do arquivo ao plano

1. Exporte um XML ou o código de compartilhamento no PoB2. Em Builds, importe o arquivo ou cole o código e use **Preview build**. Para experimentar sem dados pessoais, abra `tests/pob/ice-shot.xml`.
2. Confira a classe, o nível e o contexto. Nessa amostra, Endgame usa o vínculo B, conjunto de equipamentos 8, habilidades 4, árvore 2, configuração 3, grupo 1 e arma 1. Os avisos indicam informações ausentes e estatísticas guardadas pelo PoB2.
3. Para comparar outra configuração, escolha um vínculo ou mude os conjuntos individualmente. Escolha o grupo principal quando ele estiver indefinido. Salve um snapshot com nome, papel e observações. O XML ou código original continua disponível no backup privado.
4. Em uma comparação, escolha a troca de equipamento, revise os requisitos e confira os impactos disponíveis. Para reproduzir um cenário com duas peças, compare as variantes de Helmet e Boots de `tests/pob/ice-shot.xml` e `tests/pob/ice-upgrade.xml`.
5. Use XML PoB2 para voltar ao aplicativo de planejamento. Para o jogo, exporte `.build` e confira as inclusões e omissões. O [guia oficial de formatos](https://www.pathofexile.com/developer/docs/game) descreve a pasta local BuildPlanner no Windows e no SteamOS. O Regexile não grava na pasta do cliente.

## Importação e contexto

* O [ImportTab](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ImportTab.lua) gera XML comprimido com zlib e Base64 com substituições de URL. O leitor aceita XML UTF-8 ou o próprio código. O servidor aceita também um link público no formato `https://pobb.in/<id>`. O caminho de leitura segue [BuildSiteTools.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Modules/BuildSiteTools.lua#L29). Em 12/12/2026, uma [referência pública](https://www.reddit.com/r/pathofexile2builds/comments/1wiw337/10d_budget_build_ice_shot_showcase/) retornou código PoB2 com 22 itens e árvore 0_5. Foi possível salvar e recuperar o código em banco descartável. Essa árvore histórica fica fora do cálculo 1.0.

Somente o ID público é interpolado no caminho HTTPS fixo. A conexão usa o IPv4 público validado no próprio lookup, recusa redirects, exige texto simples e limita tempo a sete segundos e corpo a 1 MiB. O servidor verifica de novo o código pelo SHA-256 da prévia antes de salvar. Para um link via MCP, envie `providerDigest` com a mesma URL. O backup conserva o link e o código congelado. O resumo exclui o link. Outros provedores exigem arquivo ou código.
* A raiz exigida é `PathOfBuilding2`. [GameVersions.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/GameVersions.lua) distingue `targetVersion="0_1"` de `treeVersion="1_0"`. O primeiro é um identificador interno do PoB2. O importador não promove árvores históricas para a versão atual.
* [Build.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Modules/Build.lua) e [TreeTab.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/TreeTab.lua) usam ordinais iniciados em 1 para a árvore ativa e o grupo principal. Os grupos removidos ficam separados. Os IDs de equipamento, habilidades e configuração são próprios de seus conjuntos. O leitor respeita os tokens de vínculo explícitos, como `{A,B}`, e conjuntos únicos compartilhados. Com vários conjuntos sem IDs de vínculo, o usuário escolhe as relações manualmente. Títulos iguais por si só não criam vínculos. Também são preservadas referências explícitas de uma extensão XML `Loadouts` quando válidas.
* O XML original preserva detalhes não projetados. A visualização inclui conjuntos, vínculos, atributos, variantes de itens, texto, intervalos de modifiers, gemas, flags das três armas, passivas, joias, overrides, entradas de combate e blocos customizados. O diff compara o contexto ativo. Ordenar os conjuntos, as listas de nós, as gemas ou os campos não gera mudança por si só. Quando ModRange depende do índice da linha, sua ordem permanece relevante.
* A seleção de outro contexto descarta a aplicabilidade do cache de estatísticas. Trocas na exportação criam IDs novos nos slots selecionados. Os demais conjuntos mantêm os itens compartilhados. A saída XML alterada remove os totais salvos e precisa ser recalculada no PoB2. O serializador recompõe o XML semanticamente e pode normalizar espaços, aspas, CDATA e comentários. O original armazenado permanece intacto.
* [saxes](https://github.com/lddubeau/saxes) lê dados sem carregar DTD e o importador recusa instruções de processamento, entidades customizadas e credenciais reconhecíveis. [Node zlib](https://nodejs.org/docs/latest-v22.x/api/zlib.html) limita o tamanho expandido antes de decodificar UTF-8. Limites do domínio incluem entrada de 1 MiB, expansão de 4 MiB, 20.000 elementos, 32 níveis, 120.000 atributos, 4.096 itens, 100 conjuntos por tipo e 256 vínculos. O parser verifica o prazo de 2 segundos a cada bloco de 16 KiB. Trata-se de um limite cooperativo. Não insira credenciais nem compartilhe o backup sem revisar o texto importado.

## Build Planner v1 experimental

`plannerSchema` valida com [Zod](https://zod.dev/api) o subconjunto emitido do [formato da GGG](https://www.pathofexile.com/developer/docs/game). A saída é um único objeto JSON com nome, ascendência quando identificada, passivas, habilidades, suportes e sugestões de equipamento. O relatório de omissões acompanha a prévia, fora do arquivo. A exportação não equipa itens e não representa o backup privado.

* A projeção cruza os hashes numéricos dos nós com os IDs oficiais da GGG. Por exemplo, a passiva 4 tem nome inglês Shock Chance e ID `lightning14`. O [exportador do PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Modules/BuildExportPoE2.lua) usa `stringId`. Na [árvore do PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/TreeData/1_0/tree.lua), esse campo pode conter o nome. O Regexile usa `nodes[hash].id` do dataset oficial.
* O PoB2 grava `allocMode` diretamente. Para nós compartilhados, arma 1 e arma 2 o Regexile conserva os valores 0, 1 e 2. O [teste do PoB2 para a terceira arma](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/spec/System/TestBuildExportPoE2_spec.lua) espera 3, mas a documentação da GGG limita `weapon_set` a 0–2. A projeção deixa essas passivas de fora e avisa. A terceira arma continua preservada em XML, na comparação da árvore e nos respectivos slots de inventário do plano.
* Apenas os [IDs reais de gemas](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Data/Gems.lua) com papel conhecido entram na saída. Há caminhos no singular, como `Metadata/Items/Gem/SkillGemIceShot`. Gemas meta, habilidades concedidas e grupos com seleção de gema ambígua ficam de fora. Nível e qualidade são sugestões textuais. Os [IDs de inventário](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Data/InventorySlots.lua) usam o slot exato, inclusive posição horizontal dos frascos e charms.
* A validação local confirma o schema e os vínculos projetados. O carregamento desse arquivo no cliente do jogo continua pendente.

## Árvore e manutenção

Ao abrir a visualização, busque nome, efeito ou ID. A lista oferece os mesmos detalhes do mapa. Arraste ou use as setas para mover, + e − para ampliar ou reduzir, Home para recentralizar a seleção. Uma segunda árvore compatível habilita a lista de alterações. A visualização segue as coordenadas exportadas e desenha conexões visíveis em segmentos retos. Nós sem ícone mapeado usam um marcador simples. Os IDs desconhecidos são listados separadamente. A árvore não calcula caminhos, requisitos ou efeitos agregados.

Os dados vêm dos [recursos oficiais de exportação](https://www.pathofexile.com/developer/docs/data). Consulte [procedência e condições](../public/game-assets/SOURCES.md) e a [licença do PoB2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/LICENSE.md). Os geradores leem dados literais e verificam hashes. Para reproduzir os artefatos em uma pasta de trabalho limpa, use checkouts das revisões acima contendo `data.json`, `assets/skills.json`, `assets/skills.webp`, `src/Data/Gems.lua` e `src/Data/InventorySlots.lua`.

```powershell
node tests/pob/update-ids.mjs .local/ggg .local/engine
node tests/pob/update-tree.mjs .local/ggg
node --import tsx --test "tests/pob/*.test.ts"
```

Para atualizar, revise o formato, os vínculos e a licença da nova versão antes de mudar os hashes e os testes de cobertura. Mantenha a versão do mapa, o gerador e a projeção do plano sincronizados.

## Execução local do PoB2

Em Windows x64 com Git e MinGW-w64, rode os comandos abaixo na raiz do projeto. A pasta ignorada `.local/engine` fica reservada à instalação do motor. O setup confere a revisão, o repositório e os hashes SHA-256 das DLLs do runtime antes de compilar o host. Não use essa pasta para guardar builds ou modificar o código do PoB2.

```powershell
.\scripts\engine\setup.ps1
npm run test:engine
node --import tsx --test "tests/engine/*.test.ts"
```

O smoke exige o motor instalado. Na suíte comum, os testes que iniciam o processo nativo ficam marcados como pulados em ambientes sem o runtime. `REGEXILE_ENGINE=off` desliga o cálculo local. O worker fica desabilitado na Vercel. A comparação de campos continua disponível nesses casos.

Para cada lado da troca, o worker projeta o contexto escolhido em XML sem cache salvo, notas de slot, seção de importação ou URLs de árvore. Árvores que dependem só de URLs exigem nova exportação no PoB2. O host recebe o XML pela entrada padrão. O argumento do processo contém apenas o caminho fixo do script local. O bootstrap carrega a versão fixada do [HeadlessWrapper](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/HeadlessWrapper.lua) e os módulos permitidos. Antes de interpretar a build, o script desativa abertura de arquivos e compilação de texto Lua e limita o carregamento aos módulos já preparados. Falhas nativas retornam mensagens genéricas para evitar vazamento de dados.

Cada processo tem limite de 1 GiB e um único processo ativo via Windows Job Object. Cada avaliação tem até 15 s, com redução opcional por `REGEXILE_ENGINE_TIMEOUT_MS` entre 1 e 14999. O cancelamento interrompe a avaliação em andamento. Há uma comparação de cada vez por instância do worker e até 32 resultados em memória, indexados por SHA-256 da revisão e do XML projetado completo. Reinicie a aplicação e o servidor MCP ao atualizar o motor. O host roda sob a conta local e não oferece isolamento de máquina virtual para execução de código de terceiros.

Após o recálculo, o worker confere a árvore, os conjuntos, a configuração, o grupo, a arma selecionada e a arma efetiva. A habilidade calculada precisa vir de uma gema habilitada no grupo escolhido. O índice de habilidade, o ID da gema, a variante e o efeito são conferidos quando disponíveis. Isso detecta a substituição silenciosa por ataque desarmado no [CalcSetup](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Modules/CalcSetup.lua). Efeitos concedidos sem origem verificável ficam sem simulação.

Em cada slot alterado e nos slots principais equipados, conferimos o ID projetado no XML contra o item reconhecido pelo [ItemsTab](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ItemsTab.lua), a compatibilidade com o slot e a presença efetiva no cálculo. Um item descartado ou um modifier ativo sinalizado pelo motor como incompleto interrompe a comparação numérica. O PoB2 pode ter limitações adicionais de mecânica sem avisar. O campo TotalDPS descreve a saída configurada da habilidade. Projéteis secundários, sobreposição de procs, triggers, burst e duração de congelamento exigem análise separada.

## Evidência e limites

`multiple-sets.xml` é uma fixture sintética para combinações e terceira arma. Não pressupõe acesso à terceira arma para uma classe específica. `headless-v0.25.0.xml` saiu de `newBuild()` no [HeadlessWrapper](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/HeadlessWrapper.lua). `ice-shot.xml` e `ice-upgrade.xml` são saídas reais de `build:SaveDB("code")` para entradas artificiais de nível 44 sem dados pessoais. Removemos tabulações em linhas vazias das três saídas. A origem dessas saídas é o motor local, sem uso do jogo.

No smoke nativo das duas trocas, a vida passou de 669 para 706, a resistência a fogo de −33 para −42 e a de frio de −38 para −21. Tanto o XML quanto o texto sintético em formato de clipboard inglês com `Item Class: Helmets` e `Item Class: Boots` deram os mesmos resultados. Os dois lados mantiveram Ice Shot e a mesma seleção de conjuntos. O campo AverageHit estava ausente. Esses resultados descrevem somente as fixtures e as condições testadas.

A suíte de regressão cobre motor desligado, cancelamento, timeout, entrada XML tratada como dados, bases inválidas, slot incompatível, modifier desconhecido e habilidade divergente ou desativada. Com o elmo `Invalid Test Base`, o PoB2 descartava o item e devolvia números para um slot vazio. O worker agora informa que não conseguiu equipar todos os itens e omite os números.
