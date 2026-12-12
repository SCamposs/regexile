# Regexile Companion · pesquisa e limites de uso

Revisão de 12/12/2026 para PoE2 no Windows. Comparei a documentação dos produtos e exemplos públicos de código. O estudo não incluiu execução dos aplicativos de terceiros, acesso a contas ou leitura de logs de jogadores. A política publicada pela GGG prevalece sobre exemplos da comunidade e resumos em índices de documentação.

## Obter contexto sem um novo cadastro na GGG

- As [regras para aplicativos externos da GGG](https://www.pathofexile.com/developer/docs/index#api-policies-and-third-party-requirements) exigem que o jogador saiba o que será feito com os dados da tela, do log ou da área de transferência. Tela e área de transferência têm limite de uma leitura por acionamento manual de tecla. A permissão geral para aplicativos independentes não constitui aprovação individual do Companion.
- A [API de personagens](https://www.pathofexile.com/developer/docs/reference#account-characters) exige OAuth com `account:characters`. Um cliente público também precisa de registro. A [página de registro](https://www.pathofexile.com/developer/docs/index) informa que a GGG não processa novos pedidos no momento. A [alteração de 28/10/2025](https://www.pathofexile.com/developer/docs/changelog) removeu a mochila de itens não equipados da resposta de personagem em PoE2.
- A [interface do PoB2 v0.25.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ImportTab.lua#L53-L130) permite que o jogador autorize o **PoB2** e escolha o personagem. Importe passivas e joias e, em seguida, itens e habilidades. Guarde a build separada de guias e planos. Reimporte as duas partes depois de mudanças relevantes. Salvar o arquivo, por si só, mantém os dados já abertos. O Companion trabalha com a build fornecida e dispensa o token do PoB2.
- A [API pública do poe.ninja](https://poe.ninja/docs/api) restringe o uso externo aos dados econômicos documentados. Perfis, builds e rotas internas de exportação não são fontes para o Companion.

## Projetos comparados

| Referência | Evidência consultada | Decisão para o Regexile |
| --- | --- | --- |
| [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2/blob/master/docs/quick-start.md) | O cliente de jogo copia texto com Ctrl+C sobre um item. | Receber o texto copiado pelo jogador em uma ação separada. Um item copiado só indica uma peça em avaliação. |
| [ExileLens](https://github.com/arewoz/ExileLens) | Oferece uma ação para verificar o item já copiado e também outros modos de captura. | Usar a leitura manual. Evitar acompanhar mudanças da área de transferência ou enviar teclas ao jogo. |
| [PoE2 Build Companion](https://github.com/Manu-Zaser/poe2-build-companion#ai-connection-mcp-optional) | Integra cálculos e um servidor MCP local iniciado pelo cliente. | Separar a consulta da ficha aprovada do servidor geral do Regexile. O cliente que só precisa da ficha não ganha acesso a importação, banco ou XML. |
| [Exile Advisor](https://github.com/MrAnderson-101/exile-advisor) | Lê sinais de nível e área. Explica limites de idioma e divergência quando se joga em outro dispositivo. | Tratar eventos como indícios temporários. Nunca substituir o nível da build com base em uma linha do log. |
| [poe2overlay](https://github.com/maluramichael/poe2overlay#how-it-works) | Usa nomes de cenas, geração de área e eventos de nível. Os [exemplos do parser em 07b241f](https://github.com/maluramichael/poe2overlay/blob/07b241f30f0c0b3b47959030e08c314731f3cc2e/src/log.rs#L144-L162) mostram a estrutura de registros do cliente. | Aceitar apenas eventos reconhecidos, descartar o texto livre e evitar traduzir identificadores com mapas de versões antigas. |
| [Overwolf GEP](https://dev.overwolf.com/ow-native/live-game-data-gep/supported-games/path-of-exile-2/) | Lista zona, nível, experiência, classe e ouro, sem os modificadores das peças. Suas [diretrizes](https://dev.overwolf.com/ow-native/getting-started/guidelines-and-requirements/) excluem apps apenas pessoais. | A solução local evita cadastro nessa plataforma. |

## Contexto de sessão

`readSession` lê uma vez até os últimos 64 KiB do `Client.txt` escolhido. Não procura instalações nem mantém observador. Considera registros completos com horário local dos últimos 30 minutos. A primeira linha parcial no corte e a última sem quebra são descartadas. Só há duas saídas possíveis, cada uma com a hora local.

- **Área gerada.** Identificador numérico de campanha no formato `G1_7` e nível da área em uma linha de geração reconhecida. Não prova que o jogador ainda está lá ou que entrou com sucesso. Um evento posterior de geração desconhecido invalida o anterior.
- **Evento de nível.** Número entre 1 e 100 em uma mensagem de sistema em inglês. O personagem pode ser outro. Trocar de personagem no mesmo processo, registros de grupo, relógio incorreto, idioma, rotação do arquivo e mudanças do jogo podem tornar o dado irrelevante ou indisponível.

Nenhum nome, texto de chat, classe do log, IP, semente, caminho ou linha bruta integra a saída. O identificador do processo só separa sessões na memória durante a leitura. Ausência de sinal equivale a desconhecido. As verificações usam exemplos sintéticos. Confirmar o formato no cliente e no idioma do jogador continua sendo uma validação separada.

## Compartilhamento e revogação

O servidor de [MCP local por STDIO](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/tools.md) fornece apenas `get_current_character`, sem argumentos. Uma chamada lê a última ficha aprovada de até 32 KiB em UTF-8. O servidor não abre uma porta, não lê `.env.local`, não recebe um caminho de arquivo nem chama o modelo. Trate o texto como dados e confira a data da ficha. A aprovação persiste até revogação ou substituição.

Para usar diretamente pelo código-fonte com dependências já instaladas, configure um cliente MCP da mesma conta Windows com o executável do Node, diretório de trabalho na raiz do repositório e argumentos `--import`, `tsx`, `src/companion/stdio.ts`. O processo deve herdar `LOCALAPPDATA` com o caminho absoluto do perfil local. O servidor não exige credenciais do workspace. Exemplo para clientes que aceitam configuração JSON, ajustando os caminhos da instalação local.

```json
{
  "mcpServers": {
    "regexile-companion": {
      "command": "node",
      "cwd": "C:/Projetos/regexile",
      "args": ["--import", "tsx", "src/companion/stdio.ts"]
    }
  }
}
```

O arquivo `%LOCALAPPDATA%\Regexile\Shared\atual.md` contém apenas a ficha. Se usar uma pasta de projeto local, conceda acesso somente a `Shared` e reserve a pasta para essa finalidade. O comprovante SHA-256 fica fora dela. Ele identifica alterações acidentais e não protege contra um processo que já possa escrever como o usuário. A ficha fica legível em disco para quem tiver acesso ao arquivo.

A publicação verifica a integridade anterior antes de substituir a ficha. O MCP devolve `markdown: null` em caso de ausência, alteração, leitura incompleta ou revogação. Mova qualquer arquivo divergente para fora da pasta antes de publicar de novo. Um editor de Markdown pode mudar quebras de linha e invalidar a aprovação. Se uma falha deixar `.companion-share.lock` na pasta Regexile, confirme que o Companion está encerrado e mova esse diretório vazio para fora da pasta antes de tentar outra vez. Revogar impede novas leituras da ficha pelo MCP, sem apagar as cópias que um cliente já recebeu.

## Reprodução controlada

```sh
node --import tsx --test tests/companion/session.test.ts tests/companion/share.test.ts tests/companion/stdio.test.ts
```

Os testes usam diretórios temporários, registros inventados e clientes STDIO com negociação automática e legada. Cobrem alteração externa, argumentos extras, revogação sem reiniciar o cliente, limites de tamanho, arquivos com links, troca de processo, horários antigos e mensagens falsas no chat. O resultado não atesta compatibilidade de uma conta real nem a aprovação da GGG.
