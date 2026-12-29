# Regexile Companion no Linux x64

O pacote portátil usa GTK 3, WebKitGTK 4.1, Python 3.12 ou mais recente, PyGObject, GnuTLS e zlib. Inclui Node.js, o motor PoB2 0.28.0 com LuaJIT nativo e o runtime do túnel MCP. A plataforma de referência é Nobara 44 com KDE Plasma e Wayland.

## Abrir e importar

1. Extraia o arquivo `Regexile-Companion-v1.10.1-linux-x64.tar.gz` em uma pasta gravável pelo seu usuário. Mantenha os arquivos juntos e execute `./companion-linux/regexile-companion` a partir do diretório onde extraiu o pacote.
2. Crie um perfil com o nome exato do personagem ou informe esse nome em **Ajustes → PoB2 → Configuração do PoB2**.
3. Clique em **Build → Importar e avaliar**. Quando a GGG abrir no navegador, autorize o Path of Building em até 60 segundos. A importação continua automaticamente. Todos os componentes de importação acompanham o pacote.
4. Clique em **Atualizar e reavaliar** para consultar a conta novamente. Se cancelar ou a consulta falhar, o Companion mantém a referência anterior.

### Como a importação funciona

O Companion inicia uma instância do Path of Building 2 incluída no pacote, sem janela ou servidor gráfico. O PoB2 executa seus módulos originais de login, retorno do navegador, renovação da sessão e consulta do personagem. O Companion encaminha o endereço de autorização validado ao navegador da sessão gráfica. A ponte usa o endereço local de loopback com uma chave nova por execução. A versão de cálculo é um processo separado, sem os módulos de rede do importador. O editor aberto pelo jogador fica independente.

A pasta `$XDG_DATA_HOME/Regexile/Companion/pob2` é privada e contém a sessão do PoB2, inclusive dados sensíveis em Settings.xml. Não a compartilhe. Para desconectar localmente, feche o Companion e remova essa pasta. Cada execução usa uma cópia temporária dos scripts e remove os dados de trabalho ao encerrar. Não é preciso instalar Wine, selecionar um executável Windows ou modificar o PoB2 do jogador.

### Alternativas locais

**Abrir XML** vincula um arquivo a um perfil. **Recarregar arquivo** relê o arquivo salvo em disco. **Importar da conta** substitui esse vínculo depois de uma importação bem-sucedida. **Colar código** aceita a exportação de Import/Export do PoB2. O limite de entrada é 1 MiB. Ambas as opções funcionam sem login.

Em **Definir foco da build**, escolha uma referência de planejamento. O arquivo `.build` da GGG descreve um plano. Para calcular o personagem use uma importação pelo PoB2.

A barra do Companion permite arrastar, minimizar, maximizar, restaurar e fechar a janela. No KDE, a opção de manter uma janela acima das demais fica no menu de janela do KWin, acessível por Alt+F3. A decisão de posicionamento cabe ao compositor.

## Dados e MCP

Os perfis ficam em `$XDG_DATA_HOME/Regexile/Companion/characters.json`, normalmente em `~/.local/share/Regexile/Companion/characters.json`. Esse arquivo inclui a build e o caminho do XML vinculado. Faça uma cópia com o aplicativo fechado antes de trocar de versão. Os caminhos e as credenciais são locais a cada computador.

Em **Ajustes → MCP**, habilite o acesso para o perfil ativo e copie a configuração gerada para o Codex. Depois de mover o aplicativo, gere a configuração novamente. **Atualização pelo MCP** exige permissão separada. Com XML vinculado, relê o arquivo. Caso contrário usa a sessão do PoB2 sem abrir o navegador. A troca entre XML e conta revoga a permissão. As propostas de alteração continuam sujeitas à aprovação no aplicativo.

O túnel opcional usa o comando `secret-tool` e um serviço de credenciais compatível com Secret Service. Cadastre o ID do túnel e digite a chave na janela nativa. A chave fica no cofre da sessão. A troca de perfil interrompe o túnel. Reconecte para autorizar outro perfil. Consulte o [guia de MCP](companion-mcp.md) para o acesso remoto e os dados envolvidos.

Em **Ajustes → Geral**, consulte as atualizações. O canal portátil seleciona releases estáveis com o arquivo Linux x64 e o SHA-256 publicado no GitHub. A atualização exige permissão de escrita no diretório pai e suporte à troca atômica de diretórios. A versão anterior fica na pasta oculta `.regexile-update-*/companion-linux` ao lado da instalação. Se precisar voltar, feche o aplicativo e abra o executável da cópia anterior. O atualizador do Windows continua usando o ZIP Windows.

## Compilar e verificar

No Nobara, os pacotes da interface são `gtk3`, `webkit2gtk4.1` e `python3-gobject-base`. O pacote `libsecret` fornece o comando do cofre. Para compilar, use Node 22, npm, Git, GCC, Make, curl, pkg-config, xz e os cabeçalhos de GnuTLS, Nettle, GMP e zlib, unzip, tar e os utilitários GNU. Rode na raiz do projeto.

```bash
npm ci
bash scripts/engine/setup-linux.sh
npm run companion:build
./build/companion-linux/regexile-companion
```

O preparo extrai apenas as fontes e dados do motor da versão 1.10.1 validada por SHA-256. Compila LuaJIT, luautf8, libcurl, Lua-cURL e LuaSocket com revisões fixadas. Para atualizar o PoB2, revise em conjunto o arquivo de referência, a revisão em `worker.ts`, o manifesto, a árvore e a extensão Reverie.

```bash
npx next typegen
npm run typecheck
npm test
REGEXILE_ENGINE_ROOT=.local/engine-linux npm run test:engine
REGEXILE_ENGINE_ROOT=.local/engine-linux node --import tsx --test tests/engine/worker.test.ts
npm run companion:check
node scripts/check-companion-tunnel.mjs
npm run companion:package:linux
/usr/bin/python3 -I scripts/check-linux-package.py
```

O último teste usa uma janela na sessão gráfica, um perfil temporário, um serviço local de teste e credenciais sintéticas. O arquivo portátil fica em `build/`. Para comparar os cálculos com o executável Windows publicado, execute `node scripts/check-engine-parity.mjs` com Wine instalado. Esse teste usa seu próprio prefixo em `.local/wine-reference`. O motor distribuído para Linux roda nativamente.
