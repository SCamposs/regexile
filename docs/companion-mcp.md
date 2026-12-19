# Integração MCP do Companion

## Visão geral

O Companion fornece a ficha importada do PoB2, os alvos escolhidos no foco da build, simulações de equipamento e opções de passivas. O assistente escolhido pelo jogador interpreta esses dados. As integrações são opcionais.

| Integração | Onde usar | O que fica disponível |
| --- | --- | --- |
| MCP local | Codex e clientes MCP que iniciam servidores via stdio | Consultar, simular e salvar recomendações no Companion |
| MCP remoto experimental | ChatGPT web ou outro cliente compatível com Secure MCP Tunnel | Consultar e simular para o perfil expressamente autorizado |

## Local MCP

Abra **Ajustes → MCP local**, ative o acesso para o personagem selecionado e copie a configuração. O trecho usa os caminhos da instalação em uso. A troca de personagem revoga o acesso local.

No Codex, adicione o trecho ao arquivo de configuração e recarregue a conexão. Em outro cliente MCP, use o mesmo executável Node.js, o script `mcp.cjs` da instalação do Companion como argumento e a variável de ambiente `LOCALAPPDATA`. O transporte local dispensa túnel e chave de runtime. [Configuração MCP no Codex](https://developers.openai.com/codex/mcp) · [Transporte stdio](https://modelcontextprotocol.io/specification/latest/basic/transports)

Experimente pedir ao Codex para consultar a build atual, avaliar um item e publicar as sugestões na aba **Build**. A publicação salva sugestões locais.

## Remote MCP — ChatGPT

A prévia Windows com MCP remoto inclui a versão Windows x64 fixada do runtime oficial. O Companion inicia o cliente em segundo plano e o acompanha enquanto estiver aberto. O cliente faz conexões HTTPS de saída para a OpenAI e inicia o mesmo servidor via stdio.

Você precisa de um túnel existente ou criado por você na organização da Platform, de uma chave de runtime e de um workspace compatível com servidores MCP personalizados. A documentação de suporte lista ChatGPT Business e Enterprise/Edu para conexões personalizadas com suporte completo, sujeitas às permissões do workspace. Se a opção **Adicionar servidor MCP personalizado → Túnel** não estiver disponível, confira a elegibilidade na sua conta. [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) · [Requisitos do ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

O Regexile não chama uma API de geração de texto nessa integração. As páginas oficiais consultadas descrevem requisitos e limites do túnel, mas não especificam uma tarifa própria nem garantem gratuidade. O plano do ChatGPT e os serviços de geração usados pelo seu cliente podem ter condições de cobrança próprias. Por isso, o recurso permanece experimental. [Limites do túnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels#limits) · [Preços da API](https://developers.openai.com/api/docs/pricing)

### Crie ou selecione um túnel

1. Em [Tunnels na Platform](https://platform.openai.com/settings/organization/tunnels), reabra um túnel seu ou crie um chamado **Regexile Companion**. A descrição sugerida é `Private MCP tunnel connecting the Regexile Companion to ChatGPT for Path of Exile 2 data analysis.`
2. Associe a organização da Platform e o workspace do ChatGPT que pode acessar a build. Mantenha as associações limitadas às contas e aos workspaces autorizados.
3. Copie o Tunnel ID para **Ajustes → MCP remoto**. O Companion não cria o túnel na Platform.

### Cadastre a chave e conecte

1. Em [Runtime API keys](https://platform.openai.com/settings/organization/api-keys), crie uma chave **Restricted** chamada **Regexile Companion Tunnel**, com **Tunnels Read + Use**. A identidade dona da chave também precisa dessas permissões no túnel. Uma chave administrativa tem privilégios desnecessários aqui. [Permissões do túnel](https://github.com/openai/tunnel-client/blob/master/docs/permissions.md)
2. Use **Cadastrar chave** e insira a chave na janela nativa protegida. A chave de runtime autentica o cliente do túnel. Guarde-a fora de scripts e conversas.
3. Clique em **Conectar** para autorizar o perfil selecionado. Só prossiga para o ChatGPT quando o Companion indicar comunicação com a OpenAI.
4. Se quiser reconectar ao abrir o Companion, marque **Conectar ao abrir o Companion**. O Windows reutiliza a chave protegida no mesmo usuário. Desconectar manualmente desliga a conexão automática. Trocar para outro perfil encerra o túnel e exige autorizá-lo explicitamente se você quiser compartilhar a nova build.

### Adicione o plugin privado

1. Com o Companion conectado, abra [Plugins do ChatGPT](https://chatgpt.com/#settings/Connectors). Vá a **Explorar catálogo → Adicionar (+) → Adicionar servidor MCP personalizado**.
2. Use **Regexile Companion** como nome e, se quiser, `Access local Path of Exile 2 data provided by the Regexile Companion.` como descrição. Em **Conexão**, escolha **Túnel** e cole o Tunnel ID salvo.
3. Em **Autenticação**, selecione **Sem autenticação**. O Companion usa a Runtime API Key para autenticar o túnel. Essa chave fica no Companion. A conta e o workspace restringem o acesso ao túnel. Se o workspace exigir OAuth próprio no servidor MCP, esta integração fica indisponível.
4. Confirme a criação da conexão privada, confira as ferramentas descobertas e selecione o plugin em uma conversa nova. Envie **“Use o Regexile Companion para consultar meu personagem ativo e resumir a build importada.”**

O Companion mostra a disponibilidade do processo, a prontidão do runtime, o polling recente e a descoberta observada. A descoberta não implica que um plugin foi instalado ou que uma chamada foi concluída no ChatGPT. Confirme essa chamada na conversa.

## Segurança e privacidade

- O host nativo recebe a chave no `PasswordBox` do Windows e grava somente o ciphertext protegido pelo DPAPI do usuário atual. O renderer recebe ID, flags e estados. Não há exportação da chave. Uma falha do DPAPI impede a conexão.
- O executável oficial empacotado é verificado por SHA-256 antes do uso. A chave fica no ambiente do processo do túnel enquanto ele precisa dela. O intermediário nativo remove essa variável antes de iniciar o Node.js. Respostas e erros brutos do cliente não são gravados pelo Companion.
- O servidor remoto oferece leitura da ficha e simulações. A gravação de sugestões segue disponível no MCP local. A ficha, os itens candidatos e o foco podem chegar à OpenAI e ao cliente que fez a consulta. Textos e atributos de jogo são dados não confiáveis.
- O Companion bloqueia duas instâncias próprias com o mesmo Tunnel ID no perfil Windows. Se você já usa o mesmo túnel por um processo externo, pare esse processo antes de conectar pelo Companion. O app gerencia apenas a árvore de processos que ele iniciou.
- **Desconectar** encerra o runtime local. **Remover credenciais** apaga a configuração e a chave protegida deste computador. Para invalidar a chave para qualquer uso, revogue-a na [Platform](https://platform.openai.com/settings/organization/api-keys).
- DPAPI protege a cópia local em repouso. Processos maliciosos sob o mesmo usuário, administradores do computador e comprometimento do sistema ficam fora dessa proteção. O serviço da OpenAI participa do transporte remoto. [Limites de registro da OpenAI](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels#logging-boundaries)

## Solução de problemas

| Situação | O que conferir |
| --- | --- |
| Chave inválida, expirada ou revogada | Substitua a chave pelo campo nativo. Confirme Tunnels Read + Use e a organização do túnel. |
| Tunnel ID incorreto | Copie o identificador inteiro na Platform. Verifique se pertence à organização e ao workspace em uso. |
| Conectando ou reconectando | Confira HTTPS de saída para a OpenAI e o estado da rede. Se um runtime manual já estiver rodando, encerre-o antes de tentar novamente. |
| O túnel aparece conectado, mas o plugin não descobre ferramentas | Confira o workspace, as permissões de MCP personalizado e se escolheu **Túnel**. Mantenha o Companion aberto durante a descoberta e tente uma chamada em uma conversa nova. |
| Runtime indisponível ou atualização necessária | Instale uma versão do Companion que inclua o runtime experimental verificado. |
| Companion encerrado ou computador reiniciado | Abra o Companion novamente. Com a conexão automática habilitada, o mesmo perfil selecionado e a chave válida, o cliente reconecta sem terminal. |

## Validação e empacotamento

O build padrão mantém o MCP local. O build experimental usa `npm run companion:build -- build/companion-remote-preview --with-remote-mcp`. O build inclui um cliente Windows x64 fixado, sua licença e os avisos de redistribuição. Consulte a origem e os hashes em `scripts/tunnel-runtime.mjs`.

No Windows, `node scripts/check-companion-remote-windows.mjs` exercita o controlador nativo com credenciais fictícias. `node scripts/check-companion-tunnel.mjs build/companion-remote-preview` verifica o binário oficial e o stdio contra um servidor de teste em loopback. Esses testes usam dados sintéticos.

Para validar na sua conta, conecte seu túnel pelo Companion, confirme o polling, instale o plugin privado e execute o exemplo de consulta em uma conversa. Confira se a resposta corresponde ao perfil selecionado. Depois encerre o Companion e confirme que a conversa perde acesso. Abra o Companion com a conexão automática habilitada e confirme que a consulta volta a funcionar.
