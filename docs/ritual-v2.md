# Ritual v2 no PoE2 1.0

A receita ativa `poe2-1.0.0c-ritual-v2.2` está em `/farms/current/ritual`. As revisões congeladas permanecem em `/farms/archive/0.5.5/ritual` e `/farms/archive/1.0.0/ritual`. A URL histórica `/farms/ritual` mantém a versão técnica 1.0.0 e seus fragmentos de seção. As sessões registram o snapshot da receita e a variante. A troca de revisão exige ação explícita no planner.

## Execução (v2.2)

Tribute Economy e Reroll Engine recomendam Tier 15 e 30%+ Pack Size. Confira seis afixos explícitos e três slots ativos manualmente. Corrupção opcional. Reinicie a ordem dos altares a cada Head, contando seis mapas com Ongoing Chants. O orçamento conservador considera 1.000 Tribute por reroll restante e 500–1.000 de margem. As sessões v2.0 e v2.1 mantêm seus critérios até a troca explícita.

## Tribute Economy (v2.1)

A variante recomendada usa dois Rare Ritual Tablets e Freedom of Faith. Reduced Reroll Cost e Reduced Deferral Cost têm famílias distintas e podem ocupar os dois sufixos do Tribute Engine. O Omen Engine combina chance de Omens e deferral. O alvo de 50% de redução combinada é bruto, antes do efeito dos Tablets, Patient Devotion e do custo aumentado de Freedom of Faith. O cálculo usa a mesma hipótese da v2.0. A checagem final é a taxa do Favour no altar, inclusive com Partial Translations a 0%.

A árvore reutiliza o grafo Ritual da 1.0 e destaca Tainted em Traveller’s Woe e Contrition em Invigorated Sacrifices (ID 20223). O caminho até Contrition passa por 18887 → 31156 → 41045 → 13672 → 57558 → 33010 → 20223. Use Repetition ou Attrition conforme o custo de revives para a build. Jado prioriza Partial Translations (T3). Unexpected Missions (T1) é opcional com Waystones corrompidas. Confira os efeitos em [Ritual](https://poe2db.tw/us/Ritual), [Invigorated Sacrifices](https://poe2k.com/db/passives/atlas-invigorated-sacrifices) e [Masters of the Atlas](https://poe2db.tw/us/Masters_of_the_Atlas).

Dois ciclos de dez mapas informados pelo autor da estratégia registraram 30% de redução de reroll, 55–59% de redução de deferral e 68–69% de chance aumentada de Omens nos Tablets. Um ciclo usou três Tablets em todos os mapas. Os relatos sustentam a proposta de economia de Tribute. São uma amostra pequena, com uma build de clear rápido e valores de mercado históricos. O guia evita extrapolar lucro por mapa ou por hora.

As sessões conservam a revisão e a variante gravadas. Novas sessões começam na variante aberta no guia da v2.1. Tribute Economy é a primeira aba. Atualizar explicitamente uma sessão v2.0 preserva o setup Standard ou City anterior. A revisão v2.0 continua identificável para sessões existentes. As chaves antigas Standard e City agora aparecem como Reroll Engine e Citadel na receita ativa.

## Evidência do patch

O trabalho cruza as [notas de lançamento](https://poe2db.tw/us/Version_1.0.0), as [notas oficiais 1.0.0c](https://pathofexile2.com/community/post/12865), a [transcrição e hotfixes](https://poe2k.com/db/patch-notes/hotfixes) e o [export RePoE 1.0.0.5.3](https://github.com/repoe-fork/poe2/tree/2e0642bd1010e1c8ecfa8a24980883f9e8399da6/data). O site da GGG serve as notas por JavaScript, então a transcrição forneceu o texto pesquisável. O hotfix 5 mudou o respawn dos chefes invasores de Civil Contentment, uma opção que a receita não usa.

| Export fixo | SHA-256 |
| --- | --- |
| `data/mods.json` | `99447183d6159b39ff4c994247d710e48f9a4f461a4fa86ff9754e954bc9bda6` |
| `data/passive_skill_trees/Atlas.json` | `854f64c56ce29ba36b3cb2b1ab87479f396c49446ed391174fbfc43411cbd997` |

A projeção de todos os modificadores de domínio `tablet` permaneceu idêntica à de 1.0.0.2.4 para texto, famílias, stats, tipo, nível mínimo e pesos de geração. O planner reutiliza esse pool. A [página de Ritual Tablet](https://poe2db.tw/us/Ritual_Tablet) cruza as nove linhas específicas de Ritual. Os identificadores abaixo omitem o prefixo `Tower` do export.

| Sufixo | Família publicada | Roll |
| --- | --- | --- |
| Increased Tribute | `RitualTributeIncrease` | 18–30% |
| Reduced Reroll Cost | `RitualRerollCostIncrease` | 20–30% |
| Reduced Deferral Cost | `RitualDeferCostIncrease` | 20–30% |
| Reappear Sooner | `RitualDeferSpeed` | 25–40% |
| Additional Rerolls | `RitualAdditionalReroll` | 1–3 |
| Chance for Free Reroll | `RitualChanceForNoCost` | 3–6% |
| Revived Monsters more likely to be Magic | `RitualRareMonsters` | 35–70% |
| Revived Monsters more likely to be Rare | `RitualMagicMonsters` | 25–40% |
| Increased Omen Chance | `RitualOmenChance` | 35–70% |

Os nomes internos das famílias Magic/Rare estão invertidos em relação ao texto do cliente. O parser usa a linha inglesa inteira e a família declarada. Em raros, cada tipo de afixo tem limite de dois e respeita o teto total desbloqueado. Os pares propostos ocupam dois sufixos de famílias distintas no mesmo item. As cópias conservam os padrões originais nos arquivos e a auditoria exercita os filtros em modificadores e cabeçalhos sintéticos, até o limite de 250 caracteres. O teste dos filtros no cliente permanece pendente.

## Caminhos no Atlas

Foram verificadas as arestas do export atual com busca a partir das raízes. As prioridades core formam uma união de 28 nós conectados antes de contabilizar escolhas internas, dentro de um Atlas de 75 pontos. As prioridades da subárvore Ritual formam uma união de 32 nós a partir da raiz `18887`. Mesmo contando Tainted separadamente, ficam dentro do orçamento de 36 pontos. Isso inclui os caminhos de passagem e Royal Lenience como situacional. Pontos e desbloqueios são distintos. A página agrupa as opções segundo o uso e mantém visíveis os requisitos de progressão. Os caminhos verificados não constituem um código de importação.

- `62548 → 21690 → 15208` liga Tempting Offers a Patient Devotion. `39561 → 37467 → 58867` liga Traveller’s Woe a Spreading Darkness. O ramo que parte de `50796` liga Ongoing Chants, Umbral Gathering, Hour of the Nameless e Royal Lenience por passivas de Tribute.
- `32649 → 55675 → 36527` mostra a ligação entre os dois Overlord e The Chosen Path. `45829 → 39067 → 50672 → 56668` conecta History of the Precursors a Civil Turmoil, Adversary’s Hoard e Matriarch’s Power. Divine Power `23554` também conecta os dois nós de poder das Halls.
- The Journey Ahead, Nemesis Rising e Evolving Throngs pedem o Eastern ou Western Gateway e atuam em áreas de nível 70+. Pack Size adiciona 10% em The Journey Ahead, e Magic Pack Size adiciona 30% ao tamanho dos grupos mágicos em Evolving Throngs. As opções de densidade e de conteúdo pertencem a seletores distintos.
- Cartography é uma opção de History of the Precursors. Após o Burning Monolith, aplica-se a áreas City elegíveis de nível 75+ e reduz o efeito explícito dos Tablets em 25%. Verifique o slot ativo no dispositivo ao entrar em Citadels e áreas especiais. O efeito dos Tablets sobre Increased Waystones Found deixou de escalar Crisis Fragments na 1.0. O Waystone Drop Chance da Waystone continua aplicável.
- Jado usa um nó por tier. Mysterious Gifts tem chance de 5% em Rare Strongbox Monsters e 1% em Unique Monsters. Nenhuma projeção de Cryptic Keys inclui monstros revividos no altar.

O componente de árvore do guia atual projeta as 37 posições e as 36 conexões da subárvore Ritual do export acima. Os tooltips incluem os requisitos cruzados com [PoE2DB](https://poe2db.tw/us/Ritual) e as opções de [Invigorated Sacrifices](https://poe2k.com/db/passives/atlas-invigorated-sacrifices). A rota **Deferral first** destaca quatro nós sem contar a raiz. **Farm priorities** destaca 30 nós em Reroll Engine e a rota própria de Tribute Economy na outra variante. Os destaques indicam prioridade de alocação. A meta é completar a árvore. Nas duas variantes, Tainted em Traveller’s Woe e Spreading Darkness favorecem o grupo de cintos, amuletos de defesa e frascos. Os 50% valem para o grupo, sem probabilidade publicada para cada cinto. O contador mede nós destacados e a árvore ilustra a recomendação do guia, sem importar ou aplicar alocações no jogo.

## Deferral e validação

- Patient Devotion e o sufixo de deferral têm o stat `map_ritual_defer_reward_tribute_cost_+%`. Freedom of Faith tem `map_ritual_offered_and_defer_rewards_tribute_cost_+%`, com roll de 10–15%. Reduced Reroll Cost usa outro stat.
- A hipótese soma efeitos dos Tablets de Matriarch, Partial Translations e Cartography e aplica o coeficiente ao saldo dos rolls de deferral e da penalidade de Freedom. Patient Devotion entra como redução separada de 50 pontos percentuais. A calculadora expõe o piso e o teto da rolagem de Jado, a margem até 100%, e permite comparar um custo estimado em Tribute com o valor lido no altar quando se conhece a taxa base. A fórmula interna, seus arredondamentos e caps carecem de reprodução no jogo.
- Na configuração Standard com dois rolls de 30%, Freedom de 10%, Matriarch e Patient Devotion, a estimativa a 0% de Jado é 107,5%. Em City, dois rolls de 25% com Cartography ficam em 88% nessas mesmas condições. O terceiro Tablet de economia só faz sentido se o custo real já estiver coberto.
- A versão 1.0 combina dados revisados, adequação dos filtros ao texto inglês, checagem offline do planner e navegação testada. Taxas reais de deferral, elegibilidade de mapas específicos e rentabilidade dependem de execução em jogo. A v2.0 não registrou amostra de retorno. Os dois relatos de execução da v2.1 estão documentados acima.

Os assets de Head of the King, Tablets, Waystone e Jado vêm do [registro de assets](../public/game-assets/SOURCES.md), incluindo o ícone de Keen Appraisal adicionado nesta revisão. Os símbolos auxiliares reutilizam os ícones monocromáticos do projeto.
