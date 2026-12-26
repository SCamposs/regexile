# Equipamento no Companion

O quadro usa a importação do personagem selecionado, com as correções já aprovadas, o conjunto de itens e o conjunto de armas da revisão em análise. A árvore tem uma seção de joias própria. Uma peça encaixada pode depender de uma passiva concedida. A inspeção por si só não confirma que o motor aplicou seus efeitos.

O ponteiro e o foco do teclado mostram a prévia no painel ao lado. Escape encerra a prévia. Clique, toque ou Enter seleciona o slot. O Companion lembra o último slot de cada perfil. O painel mostra as propriedades disponíveis, agrupa modificadores e mantém o texto original acessível. Um slot vazio veio explicitamente sem item. “Sem dados” indica ausência de informação suficiente no snapshot.

Para simular uma troca, cole o texto em inglês de um item identificado. O Companion sugere o slot quando há apenas uma posição compatível, mesmo considerando as posições que estão vazias. Escolha manualmente entre os anéis ou as armas quando houver ambiguidade. As variações são do PoB2 para a habilidade e configuração selecionadas. Alterar o item ou o slot invalida o resultado. A comparação não altera o item equipado.

## Origem das imagens

A partir da 1.7, use **Atualizar e reavaliar** para obter imagens. A ponte local preserva o identificador, o ícone e as dimensões dos [itens da importação do PoB2](https://www.pathofexile.com/developer/docs/reference). A atualização do MCP usa a mesma ponte. Os dados visuais ficam associados à última importação do perfil, fora do código exportado e das respostas do MCP. O PoB2 continua responsável pelo login. A distribuição do Companion não inclui um catálogo de arte da GGG.

Para importações antigas sem ícones, o Companion verifica a última resposta local da instalação configurada do PoB2. Só aproveita imagens quando o nome do personagem e os IDs dos itens coincidem. Essa leitura não altera a ficha nem inicia o PoB2. Se a resposta local já foi substituída, use **Atualizar e reavaliar**.

Em **Ajustes → PoB2**, o controle **Carregar imagens dos itens** permite desativar a busca e o uso de imagens no perfil. Quando ativo, o Companion consulta apenas os PNGs do domínio `web.poecdn.com` associados à importação. O provedor recebe o endereço IP e o caminho da imagem. O pedido não inclui cookies, nome da conta, ficha ou credenciais. O cache local em `%LOCALAPPDATA%\Regexile\Companion\item-art-v1` tem limite de 32 MiB e expiração de 30 dias. A opção desativada não apaga arquivos já armazenados.

O quadro associa equipamentos e joias pelo identificador individual preservado pelo PoB2. Para runas, exige a peça correta e o nome do encaixável. Para candidatos e referências, a reutilização é restrita a únicos reconhecidos por nome e base sem variante ambígua na importação. Um item corrigido, sem imagem identificável, indisponível ou ainda carregando usa os desenhos originais de `desktop/ui/slot-art.tsx`. Os vetores indicam a categoria ou o slot. Consulte as [orientações da GGG](https://www.pathofexile.com/developer/docs) antes de integrar outra fonte.

## Comparações e prioridades

Selecione uma peça para fixar a inspeção. Compare o texto de outro item para calcular a troca no PoB2. A comparação com o foco usa os itens da etapa correspondente, sem tratar semelhança com o guia como ganho calculado. Reimporte referências anteriores à 1.7 se faltarem dados detalhados. Autorize sugestões de equipamento em Ajustes para receber prioridades pela IA. A ordem é uma recomendação e não altera o equipamento.

## Verificação

Execute `node --import tsx desktop/ui/check-equipment.mjs` para testar o componente com uma ponte sintética em Chromium headless. O cenário cobre foco, Escape, toque, seleção, uma arma do segundo conjunto, raridades, joia, modificadores, texto desconhecido, comparação e troca ambígua. As capturas ficam em `build/companion-gear-preview`. Este teste não executa o PoB2 nem uma janela nativa.
