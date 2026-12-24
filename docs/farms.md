# Preparação e registro de farms

## Arquivo

`/farms` lista apenas as receitas aprovadas para a versão atual. `/farms/archive` reúne Ritual, Catalyst, Abyss Rares e Fractured Orb. A entrada principal de cada farm abre `/farms/archive/0.5.5/[slug]`, com o conteúdo, os filtros e as referências publicados na revisão `76707f9` de 28/11/2026, usando a interface refatorada. O catálogo daquele commit declarava PoE2 0.5.5 para os quatro guias. As referências de Ritual e Abyss também citam o hotfix 0.5.5d.

Ritual v2.1 está no catálogo atual em `/farms/current/ritual`, com Tribute Economy como padrão, Reroll Engine e Citadel. A [revisão técnica da estratégia](ritual-v2.md) registra as fontes, os caminhos no Atlas e os limites da calculadora. A URL `/farms/ritual` continua abrindo o guia técnico anterior e suas seções.

| Guia | Revisão anterior a 1.0 | Evidência de validação no jogo |
| --- | --- | --- |
| Ritual | Quatro slots de cidade e estratégia de deferral com Freedom of Faith. | O guia traz atribuição geral de testes. A configuração e o patch do teste não estão registrados. |
| Catalyst | Três Breach Tablets com os dois modificadores de quantidade em cada Tablet. | O guia traz atribuição geral de testes. A configuração e o patch do teste não estão registrados. |
| Abyss Rares | Quatro Abyss Tablets com +2, Delirium a 200% e Jado. | O guia traz atribuição geral de testes. A configuração e o patch do teste não estão registrados. |
| Fractured Orb | Sacred Bloom e três Ritual Tablets com +2. | O guia relata dez mapas e 100+ Divines em valor convertido. A data e o patch da execução não estão registrados. |

A revisão técnica `poe2-1.0.0-en-2026-12-12.2` está em `/farms/archive/1.0.0/[slug]`. Para os quatro farms, a revisão de dados e regras é de 12/12/2026, com validação no jogo pendente e rentabilidade não testada. Os links antigos, como `/farms/catalyst`, continuam abrindo essa revisão técnica na URL original. Isso preserva os parâmetros e os índices das seções que esses links já usavam.

Abra **Plan a session** na revisão técnica para retomar o espaço privado. O planner surgiu na revisão para 1.0.0 e usa o conjunto de regras dessa revisão. A preparação, as escolhas do Atlas e o registro de resultados dependem de dados que o jogador fornece.

## Revisão das árvores a cada patch

1. A cada patch de PoE2, compare as árvores exibidas no catálogo atual com o export do patch e confira as notas oficiais. Verifique IDs, posições, ligações, efeitos, requisitos de desbloqueio e opções internas. A árvore publicada do Ritual é definida em [ritual-atlas.ts](../src/content/ritual-atlas.ts).
2. Se houver mudanças, atualize os dados e confira se as rotas recomendadas continuam conectadas, viáveis e coerentes com o farm. Revise o texto do guia quando a estratégia depender dos nós afetados. Se o export ainda não estiver disponível, mantenha o último patch comprovado e registre a checagem como pendente.
3. Registre o patch conferido e a revisão do export na documentação do guia, inclusive quando a árvore estiver igual. Preserve as revisões arquivadas. Rode a checagem de conteúdo e os testes de navegador do guia depois de alterar a árvore.

## Percurso

1. Abra Catalyst, desbloqueie o espaço, nomeie a sessão e registre a região e o destino em **Atlas context**. Informe a quantidade de slots efetivamente ativos no dispositivo. Cole uma Waystone e um Tablet por campo ou selecione itens já salvos.
2. Teste com os textos sintéticos abaixo. Copie o segundo bloco para cada um dos três slots. Remova a linha de Wombgifts em um deles e confira a indicação do slot. Recoloque a linha. O resultado esperado é **Item requirements met**.
3. Marque a preparação, salve e abra **Run map**. O checklist é reversível. **Finish map** incrementa a contagem e limpa os passos daquele mapa. **Subtract one map** corrige uma contagem. A preparação fica separada.
4. Em **Add private log**, preencha a liga, a unidade e os minutos ativos. Registre vendas pelos valores realizados e estoque pelo preço unitário estimado. Deixe a estimativa em branco quando desconhecida. Acrescente taxas pelo painel **Currency conversion** e confira a direção antes de usá-las. [Critérios econômicos](./economy.md).
5. Use **Save session** depois das alterações. O guia reabre a última sessão salva desse farm. Selecione outra em **Saved sessions**. O botão **Refresh** atualiza o espaço privado. Se outra janela tiver editado a mesma sessão, abra a cópia mais recente ou guarde o rascunho como outra sessão.
6. Em uma sessão salva na revisão atual, **Repeat setup** abre um rascunho com o contexto, os textos e os requisitos escolhidos. Reconfira os itens e os usos. O rascunho começa sem mapas concluídos, marcações ou registro econômico. A sessão anterior fica intacta.

```text
Waystone (Tier 15)
```

```text
Breach Tablet
30% increased Quantity of Hiveblood found in Map
40% increased Quantity of Wombgifts found in Map
```

O exemplo testa o reconhecimento do tier e das linhas. O campo de slots é uma declaração manual. Antes de gastar recursos, confira no cliente os modificadores explícitos, revives, usos, restrições locais e ícones ativos. O exemplo não representa um item completo de jogo.

## Recorte de evidências da revisão técnica 1.0.0

Revisão em 12/12/2026. O [fórum oficial](https://pathofexile2.com/community/patch-notes) apresentava [1.0.0](https://pathofexile2.com/community/post/683), [Hotfix](https://pathofexile2.com/community/post/1956), [Hotfix 2](https://pathofexile2.com/community/post/2301), [Hotfix 3](https://pathofexile2.com/community/post/2591), [Hotfix 4](https://pathofexile2.com/community/post/2895) e [Hotfix 5](https://pathofexile2.com/community/post/2941). Os hotfixes revisados não mudam as linhas usadas aqui. A versão 1.0.0 refez a árvore principal do Atlas, alterou escolhas de Jado e Doryani e retirou a obtenção de quatro Omens da série Chaotic. A revisão usa texto inglês de PoE2. Não houve validação dentro do cliente nem teste de rentabilidade.

A fonte de dados é o [export RePoE 1.0.0.2.4](https://github.com/repoe-fork/poe2/tree/9f756c1867074254dee86eeb2b1c000653d588ba/data). A versão compactada em repoe-fork.github.io omite campos nulos. Após excluir esses campos, a comparação estrutural dos três arquivos compactados consultados com o export fixo passou. As referências do guia usam a revisão fixa. Os hashes SHA-256 abaixo se aplicam aos arquivos completos, antes da compactação.

| Arquivo do export | SHA-256 |
| --- | --- |
| `mods.json` | `f07c3b90cecd2167eb282117fc8cff62a1745b2150fbe8bb452c120c921a0ef3` |
| `base_items.json` | `8116f0177c49cf6bf657fc416bdabb3bba43ee2e34efdacf546ef2e247012475` |
| `passive_skill_trees/Atlas.json` | `16e28874e4bbe3b46a130966bee257de4d716cfdafe226b77bd3173dcb1d0d9c` |
| `passive_skill_trees/BrequelTree.json` | `4c7b6684fa97752d0980f571a6d5755e616212aca0377be4c27f21d4c713eb75` |

### Slots e modificadores

As [notas 0.3.1](https://poe2db.tw/us/Version_0.3.1) descrevem três slots com seis modificadores. A [atualização 0.5.0](https://poe2db.tw/us/Version_0.5.0) admitiu Tablets repetidos e restringiu mapas sem conteúdo extra. O [patch 0.5.5d](https://poe2db.tw/us/Version_0.5.5d) distinguiu slots inativos. A árvore 1.0.0.2.4 não traz o antigo Industrial Improvements. As receitas usam três slots e classificam o quarto como fora da versão corrente. Isso não infere capacidade da cidade nem de um cabeçalho parcial.

Em `mods.json`, `TowerMapAdditionalModifier` é um sufixo de Tablet com mínimo e máximo 1. O valor 2 em `EndgamePlayerHideoutGenericMapAdditionalModifier2` pertence a uma área. A tabela de [Abyss Tablet](https://poe2db.tw/us/Abyss_Tablet#ModifiersCalc) também lista 1. O filtro antigo +2 fica histórico. Não há razão para gastar Divine Orb tentando transformar um intervalo fixo em outro.

A checagem usa linhas completas e ranges dos sufixos conhecidos antes de testar o filtro curto do catálogo. Para as linhas em que PoE2DB mostra `Area` e RePoE mostra `Map`, a versão inglesa específica de Tablet em RePoE orienta o reconhecedor. A divergência precisa de texto real do cliente. O verificador faz uma triagem de cobertura das linhas, sem simular geração, probabilidade, arredondamento ou empilhamento. Os limites são de 8 KiB por texto, uma Waystone e até quatro textos de Tablet para diagnosticar a preparação histórica. A ausência de dados suficientes pode produzir `unknown`. Um conflito conhecido prevalece sobre incerteza. Por exemplo, uma única peça não pode ocupar duas funções exclusivas, e a rota não aceita três sufixos conhecidos em um Tablet.

Na revisão 2, o painel de afixos mostra a contagem reconhecida por Tablet e os usos declarados. O verificador consulta 86 prefixos e sufixos regulares com peso positivo em oito bases lançadas. Aplica os grupos de exclusão, a compatibilidade por base e o limite da receita de dois prefixos e dois sufixos no raro ou um de cada no mágico. Um terceiro sufixo de Breach invalida o exemplo de Catalyst acima, mesmo que o guia dispense essa linha. Um título de raro sem descrição, uma linha percentual desconhecida ou uma faixa inválida deixam a cobertura incerta. A classe de outro item, tiers contraditórios e o uso explícito do quarto campo geram conflitos. A ausência da linha de usos mantém a contagem desconhecida. O aplicativo não desconta usos dos textos originais ao concluir mapas.

### Revisão dos guias

| Guia | Fatos e adaptação | Limite da evidência |
| --- | --- | --- |
| Ritual | [0.5.0](https://poe2db.tw/us/Version_0.5.0) documenta Head of the King em Caer Tarth e cinco mapas. [Freedom of Faith](https://poe2db.tw/us/Freedom_of_Faith) dobra rerolls e acrescenta 10–15% ao custo de Favours. A árvore liga Tempting Offers (62548) a Patient Devotion (15208) via Increased Tribute (21690). O segundo nó reduz o custo de deferir em 50% e adianta o reaparecimento. | A rota usa um único e dois raros. A taxa para deferir e o preço de compra são decisões separadas. A ordem dos altares e das Proliferations é sugestão. O total de rerolls, o teto efetivo de redução e a dispensa de mapa para resgate não foram confirmados. |
| Catalyst | As quantidades de Hiveblood e Wombgifts em [Breach Tablet](https://poe2db.tw/us/Breach_Tablet#ModifiersCalc) têm intervalo 30–60. A rota da [Genesis Tree](https://poe2db.tw/us/The_Genesis_Tree) usa os sufixos de ID BrequelTreeCurrency 11 → 32 → 33 → 40 → 43 → 45. O ramo por 48 leva a 49_. | Os três pares são escolha da estratégia de trânsito. Sem mínimo premium, preço fixo ou promessa de lucro. Quantidade e chance de nível adicional são linhas diferentes. |
| Abyss Rares | Distribua Pit (8–12% por Pit com limite de 100% na linha), chance de quatro Abysses (20–40%) e chance aumentada de Abyssal Modifiers (20–30%) nos três Tablets com +1. Em [Masters of the Atlas](https://poe2db.tw/us/Masters_of_the_Atlas), Jado oferece Unexpected Missions, Unforeseen Threats e Partial Translations em tiers diferentes. | A receita anterior exigia quatro Tablets +2, Omens de crafting e 200% Delirium. Nenhum deles foi mantido como exigência corrente. Confira a intensidade no cliente. |
| Fractured Orb | [Corrupted Nexus](https://poe2db.tw/us/Corrupted_Nexus) descreve a limpeza da região. Healing the Land (52081) liga-se a Gift of the Cleansed (35272) e permite Fracturing Orb em monstros Cleansed. Doryani amplia modificadores, com alternativas separadas por tier. | [0.5.5](https://poe2db.tw/us/Version_0.5.5) restringia novos Sacred Blooms a Forbidden Rites. O texto atual do item cobre mapas conectados, mas não comprova disponibilidade na liga nova. As prioridades de cores e o uso de três Ritual Tablets são opcionais. Nenhum fator de multiplicação de Wisps ou drops foi inferido. |

O [export oficial de passivas](https://github.com/grindinggear/poe2-skilltree-export) cobre o personagem. RePoE publica um grafo do Atlas e do BrequelTree, mas a revisão não encontrou licença explícita para redistribuir esses grafos completos ou um conjunto equivalente de coordenadas para os mestres. Os guias apresentam as conexões verificadas em texto, com retratos e ícones do registro local, mantendo os recursos de jogo em suas respectivas condições de uso.

## Manutenção e testes

Registre uma adaptação aprovada em `src/content/farms.ts` com URL `/farms/current/[slug]` e uma nova revisão de receita. Preserve as revisões existentes em seus snapshots. Os arquivos do arquivo guardam os guias, os filtros resolvidos e as fontes. O verificador de conteúdo confere a integridade dos arquivos de arte. As regras e afixos da revisão técnica ficam vinculados ao seu identificador.

Cada sessão guarda passos, critérios, links, data e versão da receita usada. Uma edição posterior mostra a diferença antes de recalcular. Adotar uma revisão mantém os textos, o histórico econômico, o número de mapas e as marcações de passos idênticos. Passos alterados voltam a pedir confirmação. Salvar aplica a troca com a revisão do espaço privado.

Na revisão `poe2-1.0.0-en-2026-12-12.2`, a comparação mostra a versão e descarta a seleção de opcionais cujo significado mudou ao adotar a revisão. A comparação econômica exige a mesma receita completa e os mesmos opcionais.

Com os arquivos compactos `mods.min.json` e `base_items.min.json` em `.local/farms/`, execute `node --import tsx src/domain/farms/extract.ts` para conferir os hashes e a projeção de afixos de 1.0.0. Os testes usam o JSON versionado e dispensam downloads.

Execute `npm run check:content` e `node --import tsx --test tests/farms/check.test.ts`. Após o build, `npm run test:e2e -- farm.spec.ts` cobre gravação, retomada, conta de custos, taxa manual e reflow no navegador isolado. Os dados de teste são sintéticos.
