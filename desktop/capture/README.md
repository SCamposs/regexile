# Captura local do painel no Windows

O host chama `PanelCapture.ReadAsync` diretamente no acionamento manual, antes de ativar o overlay. O processo auxiliar verifica se o identificador recebido continua em primeiro plano e pertence a uma janela com o título do PoE2 e um executável conhecido. Janelas minimizadas, cloaked, com foco alterado ou com dimensão incompatível são recusadas.

O auxiliar usa uma sessão do Windows Graphics Capture para essa janela. Quando o primeiro quadro fica disponível, lê uma única vez e fecha a sessão. Os pixels nunca são gravados. O OCR em inglês roda no mesmo processo via Tesseract e entrega texto por um canal local para o host. O auxiliar não acessa a área de transferência, não analisa os processos de outras janelas e não envia teclas.

**Build local.** O Windows x64 precisa do Visual Studio Build Tools, componente Desktop development with C++, do SDK 10.0.26100 com C++/WinRT e do Visual C++ Redistributable x64 para as bibliotecas do Tesseract. `node scripts/build-panel-capture.mjs` usa `vswhere` para localizar as ferramentas. O primeiro build baixa dependências públicas criptograficamente fixadas em `build/ocr-deps`. As DLLs, o modelo e as licenças ficam no subdiretório `ocr` do executável. A execução não baixa nada.

**Teste controlado.** `node scripts/check-panel-capture.mjs` desenha campos sintéticos em memória em duas escalas. Verifica a transcrição dos valores e a rejeição de identificadores inválidos. A verificação não captura a tela. Compatibilidade com cada cliente e ajuste de janela, detecção de painéis reais e precisão em resoluções de jogo precisam ser medidos com uma sessão real.

[Interop de captura de janelas](https://learn.microsoft.com/en-us/windows/win32/api/windows.graphics.capture.interop/nf-windows-graphics-capture-interop-igraphicscaptureiteminterop-createforwindow) · [Windows Graphics Capture](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/screen-capture) · [API do Tesseract](https://tesseract-ocr.github.io/tessdoc/APIExample.html) · [Licenças](NOTICE.md).
