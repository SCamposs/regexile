# Equipamento no Companion

O quadro usa a importação do personagem selecionado, com as correções já aprovadas, o conjunto de itens e o conjunto de armas da revisão em análise. A árvore tem uma seção de joias própria. Uma peça encaixada pode depender de uma passiva concedida. A inspeção por si só não confirma que o motor aplicou seus efeitos.

O ponteiro e o foco do teclado mostram a prévia no painel ao lado. Escape encerra a prévia. Clique, toque ou Enter seleciona o slot. O Companion lembra o último slot de cada perfil. O painel mostra as propriedades disponíveis, agrupa modificadores e mantém o texto original acessível. Um slot vazio veio explicitamente sem item. “Sem dados” indica ausência de informação suficiente no snapshot.

Para simular uma troca, cole o texto em inglês de um item identificado. O Companion sugere o slot quando há apenas uma posição compatível, mesmo considerando as posições que estão vazias. Escolha manualmente entre os anéis ou as armas quando houver ambiguidade. As variações são do PoB2 para a habilidade e configuração selecionadas. Alterar o item ou o slot invalida o resultado. A comparação não altera o item equipado.

## Origem das imagens

A [referência da GGG](https://www.pathofexile.com/developer/docs/reference) documenta os campos de ícone e dimensões de um item. A ponte atual importa um snapshot do PoB2. O modelo em `src/domain/pob/types.ts` conserva texto, atributos e faixas de modificadores, sem um catálogo de URLs oficiais estáveis por base, variante ou item único. Também não identificamos nesse fluxo uma autorização de redistribuição de um catálogo de arte. Consulte as [orientações da GGG](https://www.pathofexile.com/developer/docs) antes de integrar outra fonte.

Os glifos vetoriais em `desktop/ui/slot-art.tsx` são desenhos originais do Regexile. São distribuídos com a versão do Companion e funcionam offline. Representam a posição de equipamento, com símbolos de categoria para bases conhecidas como arcos e aljavas segundo `src/domain/item-classes.json`. A cor e o texto indicam a raridade informada. Os desenhos não identificam uma variante específica. Nenhum nome, descrição ou URL de item é enviado a um serviço de imagens.

## Verificação

Execute `node --import tsx desktop/ui/check-equipment.mjs` para testar o componente com uma ponte sintética em Chromium headless. O cenário cobre foco, Escape, toque, seleção, uma arma do segundo conjunto, raridades, joia, modificadores, texto desconhecido, comparação e troca ambígua. As capturas ficam em `build/companion-gear-preview`. Este teste não executa o PoB2 nem uma janela nativa.
