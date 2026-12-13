# Regexile Companion para Windows

O Companion compara um item copiado no Path of Exile 2 com o equipamento de uma build local. Você escolhe quando atualizar a referência, quando fazer cálculos e quando compartilhar. A janela em português é independente do jogo. O catálogo e o workspace web continuam em inglês.

## Abrir pela primeira vez

1. Nesta instalação, abra [Regexile Companion.exe](../build/companion/Regexile%20Companion.exe). Mantenha o executável e `bridge.cjs` juntos, na pasta original. A janela usa o Node instalado na máquina. O servidor Next e as chaves do workspace são dispensáveis.
2. No [PoB2 da comunidade](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ImportTab.lua), use uma build separada do guia. Em **Import/Export**, autorize o próprio PoB2, escolha a liga e o personagem e importe **Passive Tree and Jewels** e **Items and Skills**. Desmarque **Ignore weapon swap** para trazer os dois conjuntos. Confira a habilidade principal, as armas, a penalidade de resistência e a configuração de combate. Salve o XML ou gere o código de exportação.
3. No Companion, escolha **Abrir build** para um XML ou um código salvo em TXT de até 1 MiB. Também é possível colar o código diretamente na tela inicial. Para testar sem uma conta use [a Deadeye de exemplo](../tests/pob/ice-shot.xml).
4. Para manter o painel visível ao lado do jogo, marque **Fixar**. Use o modo janela sem bordas. **Esc** minimiza. Para reabrir sem ler uma cópia use a barra de tarefas.
5. No jogo em inglês, posicione o cursor sobre uma peça identificada e pressione **Ctrl+C**. Cole em **Comparar** e clique em **Comparar item**. Para pular essa etapa, selecione um atalho em **Ajustes** e use-o depois de copiar. O atalho é global, dura só nesta sessão e lê a área de transferência uma vez por acionamento. Por padrão fica desligado.

A referência é uma importação do arquivo. A data mostrada diz quando você o abriu. Uma mudança de personagem, de passivas, de habilidades ou de conjunto exige atualizar o PoB2 e abrir de novo o arquivo correto. Salvar uma build já aberta no PoB2 não consulta novamente a conta. O Regexile não usa cookies de jogo nem consulta endpoints particulares. A [API de personagens](https://www.pathofexile.com/developer/docs/reference#account-characters) requer autorização. Consulte as [condições de registro e uso de overlays](https://www.pathofexile.com/developer/docs/index).

## Comparar e confirmar

Uma cópia precisa ter cabeçalho em inglês, base reconhecida, raridade e nível do item. Cada item ocupa um espaço já equipado no conjunto ativo. Se houver dois anéis compatíveis, escolha a posição. Descarte uma proposta antes de propor outra no mesmo lugar. Uma cópia rejeitada mantém a comparação anterior. Diversas peças podem ser avaliadas juntas.

**Efeito direto das peças** soma linhas reconhecidas. Uma linha ausente ou ignorada pode alterar o resultado. **Calcular no PoB2** usa o motor local com a mesma configuração antes e depois. O cálculo pode ficar indisponível por falta do motor, de uma seleção coerente ou de suporte a algum modificador. Confira o aviso e o resultado no PoB2. Nenhum cálculo observa os buffs, a vida atual ou o dano real de combate.

**Já equipei no jogo** pede confirmação de todas as propostas e atualiza a referência em memória. A próxima simulação parte dessa nova referência. **Voltar à importação** desfaz as confirmações e descarta as propostas. Nenhum desses comandos equipa itens no jogo ou reescreve o XML. Ao fechar, a build, os itens, as perguntas e as respostas da janela são descartados.

Em **Ajustes**, escolher manualmente um `Client.txt` local permite uma leitura limitada de eventos recentes de área ou nível. Confira o personagem. A captura pode refletir outro personagem, idioma ou grupo. Remova os eventos antes de compartilhar quando houver dúvida. O arquivo não é observado em segundo plano.

## Escolher o destino

| Objetivo | Ação |
| --- | --- |
| Continuar uma conversa existente | Revise **Ficha** e use **Copiar ficha** para colar no chat ou **Salvar .md** para anexar. |
| Usar a versão web do Regexile | Em **Builds & plans**, escolha a build ou uma proposta salva e use **GPT sheet · PT-BR**. Confira o contexto e as omissões antes de copiar ou baixar. A versão web não inicia o Companion. |
| Compartilhar com um projeto local | **Compartilhar ficha** grava a última versão aprovada em `%LOCALAPPDATA%\Regexile\Shared\atual.md`. Conecte apenas a pasta Shared a um [projeto local compatível](https://learn.chatgpt.com/docs/projects). Peça para reler o arquivo a cada atualização. |
| Consultar com MCP | O [servidor STDIO próprio do Companion](companion-sources.md) oferece apenas `get_current_character`. A ficha aprovada independe de builds, backups e planos do servidor MCP do workspace. |
| Receber uma resposta no painel | Em **Ajustes**, conecte uma conta elegível ou configure a opção separada da API. Revise a ficha e a pergunta antes de confirmar **Enviar à OpenAI**. Leia [permissões, consumo e armazenamento](companion-openai.md). |

A pasta compartilhada é local, em texto simples. Outros programas com acesso ao seu perfil podem lê-la. O arquivo continua após minimizar, fechar, importar outra build ou limpar a sessão. **Retirar acesso** remove a cópia gerenciada e interrompe novas leituras pelo MCP. Essa ação preserva cópias no histórico, em anexos e em outros destinos. Evite editar o arquivo gerenciado por fora. Se o recibo não conferir, o servidor não entrega os dados e o Companion evita sobrescrever ou remover o arquivo.

## Reproduzir a instalação

Em Windows x64 com .NET Framework 4.8, Node.js 22.24 e as dependências do repositório instaladas, execute na raiz do projeto.

```powershell
npm run companion:build
npm run companion:check
```

O build usa o compilador do .NET Framework, incorpora a interface e o ícone do projeto e empacota o serviço local em JavaScript com esbuild. O caminho do Node usado para compilar fica incorporado no executável. Gere novamente após mover o Node ou mudar os fontes. Os arquivos em `build/` não são versionados. Este é um build local sem assinatura.

O cálculo completo requer o [motor PoB2 para Windows](../README.md#optional-native-runtime-for-real-calculations). O modo sem motor pode ser testado com `REGEXILE_ENGINE=off`. O teste `companion:check` usa perfis temporários, dados sintéticos e a árvore visual da janela renderizada sem exibi-la. Em nenhum momento ele registra o atalho, envia perguntas, lê a área de transferência ou acessa o jogo. Veja [pesquisa comparativa e implantação local](companion-sources.md).

## Validação da fase 3

- A compilação de produção passou com Next.js 16.3.6. Os nove testes Playwright passaram no Chromium headless, incluindo a prévia e o download da ficha no fluxo de builds. O teste de banco confirma que outro usuário não consegue ler a ficha e que a exportação preserva a revisão salva.
- A suíte TypeScript passou em série, incluindo os testes nativos do PoB2 com prazo de até 60 s por avaliação. A build de teste passou de 669 para 706 de vida com as duas trocas. Os modificadores dos itens somavam +35 de vida.
- Na integração com ChatGPT, os testes usam autorização e respostas simuladas e verificam o armazenamento com DPAPI real do Windows. A ativação com uma conta elegível e o primeiro uso do atalho dentro do PoE2 continuam como verificações interativas.
