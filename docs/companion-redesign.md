# Regexile Companion · captura do personagem

O jogador abre o painel do personagem, aperta um atalho e continua jogando. O Companion lê uma imagem da janela do PoE2, extrai os campos que consegue identificar e atualiza a ficha local. Quando o jogador pergunta sobre a build no Codex, o assistente consulta essa ficha pelo MCP. O Companion reúne e mostra os dados. A conversa fica no cliente que o jogador já usa.

## Durante o jogo

O atalho principal captura o painel que estiver aberto. O overlay confirma o resultado em uma faixa compacta com o horário e os campos atualizados. Em outro painel, o mesmo atalho complementa a ficha. O usuário pode consultar o detalhe no app quando precisar verificar uma leitura. Para equipamentos, o texto copiado de um item continua útil para trazer os modificadores completos e exige uma ação separada.

| Fonte | Pode atualizar | Como tratar lacunas |
| --- | --- | --- |
| Painel do personagem | Nível, atributos, vida, escudo, mana, espírito e resistências, conforme o painel e a legibilidade | Ler título, rótulo e valor juntos. Um campo cortado ou de leitura incerta fica sem confirmação. |
| Equipamento ou tooltip visível | Peças, espaços e valores que estejam legíveis na janela | Um tooltip sozinho não comprova que a peça está equipada. Modificadores ocultos ficam desconhecidos. |
| Texto de item | Nome, base, qualidade, propriedades e modificadores presentes na cópia | Registrar como item em avaliação. Associar à build somente quando o espaço equipado for comprovado ou confirmado. |
| Habilidades e passivas | Campos que o painel mostra, conforme formatos validados | Uma área recortada da árvore não identifica a alocação completa. A importação opcional do PoB2 complementa o estado. |
| Registro local | Eventos reconhecidos de área e nível | Guardar como contexto recente. O evento pode ser de outro personagem. |

A captura precisa funcionar com uma leitura por tecla manual e aviso claro. O processamento deve ocorrer no próprio computador. O fluxo precisa testar a viabilidade de obter exatamente uma imagem da janela selecionada, com a captura encerrada logo após a leitura, sem varrer menus nem enviar ações ao jogo. O suporte a idioma, escala, recorte e modo de janela depende de validação com exemplos. [Política da GGG](https://www.pathofexile.com/developer/docs/index#api-policies-and-third-party-requirements) · [Captura de janelas no Windows](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/screen-capture).

O estado guarda personagem, valor, unidade, origem e horário por campo. Uma leitura inválida preserva o último valor verificado e indica a falha. Após trocar de personagem, as observações ficam isoladas até confirmar a identidade. Valores importados e simulados aparecem com suas origens. Uma imagem reconhecida pode atualizar resistências sem apagar itens capturados em outro momento.

## Interface

Reaproveitar React, Base UI, tokens CSS e componentes do Regexile web. O host Windows fica responsável pelo atalho, pela captura e pela janela. Usar WebView2 com uma interface empacotada localmente é a direção proposta para compartilhar esses componentes entre web e desktop.

- Uma barra de título única com marca, fixar, minimizar e fechar. A faixa deve arrastar a janela e conservar teclado, estados de foco e escala do Windows.
- Sobre o jogo, mostrar o resultado da captura e o acesso aos detalhes. A janela principal organiza estado do personagem, equipamento e conexão MCP.
- Usar Tabs, Button, Dialog e Scroll Area do Base UI onde couber. Aplicar os tokens do Regexile e personalizar a barra de rolagem com o primitivo, preservando contraste e uso por teclado. A referência ao Awakened é a interação com o jogo por atalho. [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) · [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2).
- Tirar do Companion a aba de chat, o login OpenAI e a configuração de chave de modelo. O item copiado e a importação do PoB2 ficam como fontes complementares.

## A mesma build no MCP

O MCP precisa retornar o estado estruturado do próprio Companion em cada consulta. Deve incluir dados disponíveis, origem, horário, lacunas e candidatos em avaliação. A captura continua sendo acionada pelo jogador. O MCP pode ler as categorias liberadas no app. A autorização é persistente e revogável, assim o jogador não repete uma exportação para cada pergunta.

- **Codex local.** Conectar uma vez por STDIO. A ferramenta lê o estado mais recente disponibilizado pelo Companion. O Codex usa a conta da própria sessão. [Documentação MCP do Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
- **Possível etapa futura para ChatGPT web.** O mesmo contrato pode usar um servidor remoto autenticado com acesso restrito aos campos liberados. O acesso web depende do plano e das permissões do workspace. O Companion desta entrega se conecta ao Codex local. [Disponibilidade de servidores MCP no ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

## Critérios de aceitação

1. Em capturas representativas do jogo, medir o acerto por campo em painéis reais, com escalas diferentes e exemplos incompletos. Confirmar que ausências e leituras ambíguas não viram números inventados.
2. Atualizar dois painéis do mesmo personagem e consultar a build combinada pelo Codex sem copiar a ficha. Fechar e reabrir o Companion, conferir a revisão e revogar a leitura.
3. Confirmar que trocar de personagem isola os estados e que o MCP não ganha uma ação de captura, acesso a imagens ou controle do jogo.
4. Verificar visualmente a barra única, a rolagem, o painel compacto e os componentes compartilhados. Exercitar teclado, foco, escala e o acionamento manual em janela sem bordas.
