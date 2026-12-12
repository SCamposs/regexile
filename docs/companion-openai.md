# Perguntar à IA no Companion

A consulta é opcional. Para aproveitar o histórico de uma conversa existente, copie a ficha revisada para o chat. A resposta no painel é uma consulta independente. O login do aplicativo não abre suas conversas anteriores.

## Usar o plano do ChatGPT

1. Escolha **Continue with ChatGPT**. O navegador abre a autorização oficial. Escolha conta e espaço de trabalho, confira o nome Regexile Companion e autorize o uso do plano se desejar.
2. Confira a conta ativa no painel. Cada conexão recebe um identificador local estável. Ao adicionar outra, selecione o perfil certo antes de enviar a pergunta.
3. Revise a pergunta e toda a ficha. Confira também o provedor selecionado. Envie apenas se quiser compartilhar esse conteúdo com a OpenAI.
4. Consulte [Gerenciar uso](https://chatgpt.com/settings/usage) para acompanhar o consumo e revisar os limites. A permissão de identidade por si só não habilita o uso do plano.

A OpenAI [documenta essa integração para projetos pessoais que rodam localmente](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt). O acesso depende da elegibilidade da conta e das permissões do espaço de trabalho. Consultas elegíveis podem consumir franquia ou créditos. A extensão das permissões para distribuição pública ou serviço hospedado precisa ser verificada antes de mudar o escopo do produto.

**Sair** solicita a revogação da sessão renovável e limpa os tokens locais. Mantém o vínculo da conta com o cadastro para um próximo login. **Esquecer** também remove esse vínculo local. A remoção local não exclui o cadastro na OpenAI. Se o painel não confirmar a revogação, desconecte o aplicativo nas configurações do ChatGPT.

## Usar uma chave própria de API

O provedor API usa a variável de ambiente `OPENAI_API_KEY` do processo do Companion. Configure-a em um ambiente privado antes de abrir o app. Não cole a chave na pergunta ou na ficha. Não a inclua em argumentos, no repositório ou no pacote de distribuição. O padrão é [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini), com limite de 2048 tokens de saída. Para selecionar outro modelo compatível com a Responses API, defina `REGEXILE_OPENAI_MODEL`.

O uso da API tem cobrança própria. O aplicativo nunca muda do plano para a chave por conta própria e não reenviará a pergunta automaticamente se a rede cair. Uma consulta interrompida pode já ter gerado consumo.

## Dados e limites

- No modo ChatGPT, o aplicativo pede o [catálogo de modelos da conta](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) e usa o primeiro modelo marcado como visível na ordem do catálogo. O resultado informa o modelo. O catálogo pode mudar.
- A entrada aceita uma pergunta de até 2.000 unidades UTF-16 e uma ficha de até 32 KiB em UTF-8. O pedido de inferência contém esses dois campos e instruções fixas de análise. O assistente não lê o jogo, a área de transferência ou outras conversas. Confira se a ficha e a pergunta não contêm dados que você quer manter privados.
- O pedido usa a Responses API pública com `store: false`, `stream: true` e sem ferramentas. O painel só recebe o texto após `response.completed`. A opção de armazenamento desabilitada não impede o processamento dos dados pela OpenAI nem constitui promessa de retenção zero. Consulte os [controles de dados da API](https://developers.openai.com/api/docs/guides/your-data).
- O navegador retorna a `127.0.0.1` em porta temporária, apenas durante o login. O retorno exige o estado correto. O aplicativo verifica PKCE, assinatura do ID token via JWKS, emissor, destinatário, validade, nonce, identidade da conta e permissão do plano. O token de identidade é descartado após a verificação. Na reconexão, o navegador pode pedir que você escolha a conta novamente. Consulte o [fluxo oficial de registro](https://developers.openai.com/siwc/token-sharing-open-source/sign-in).
- O cofre local em `%LOCALAPPDATA%\Regexile\Companion\assistant.dpapi` usa [DPAPI CurrentUser](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata.protect). Guarda o identificador opaco da instalação, os registros das contas e os tokens de acesso e renovação. Outros programas executados sob o mesmo usuário do Windows podem ter acesso a esses dados. Use um perfil de confiança. O Windows PowerShell executa o acesso ao cofre sem perfil, em janela oculta. Os tokens passam por canais de entrada e saída privados. O arquivo é substituído atomicamente sob bloqueio exclusivo para serializar a [renovação das sessões](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions).
- A entrada aguarda até 3 minutos no navegador. A consulta aguarda até 90 segundos após acessar o cofre. Em caso de recusa ou limite de uso, consulte as [orientações de recuperação](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery) antes de tentar novamente.

## Validação

O teste `node --import tsx --test tests/companion/assistant.test.ts` usa tokens fictícios, um emissor simulado com assinaturas locais, callbacks na interface de loopback e respostas em fluxo simuladas. Em Windows o teste do cofre usa um diretório temporário separado. A autorização com uma conta real, a disponibilidade do plano e a inferência cobrada pertencem ao teste manual do titular. O teste automático não abre navegador nem chama a OpenAI.
