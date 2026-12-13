using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Regexile {
  sealed class PanelCaptureException : Exception {
    public PanelCaptureException(string message) : base(message) {}
  }

  static class PanelCapture {
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();

    // Call directly from the manual hotkey handler, before the app takes focus.
    // The helper checks the foreground HWND again before and after capture.
    public static async Task<string[]> ReadAsync(CancellationToken token) {
      var foreground=GetForegroundWindow();
      if(foreground==IntPtr.Zero) throw Failure(2);
      return await RunAsync(unchecked((ulong)foreground.ToInt64()).ToString(CultureInfo.InvariantCulture),token);
    }

    // Draws a known panel in memory. The check never reads the desktop.
    public static Task<string[]> CheckAsync(CancellationToken token) {
      return RunAsync("--check",token);
    }

    static async Task<string[]> RunAsync(string argument,CancellationToken token) {
      token.ThrowIfCancellationRequested();
      var executable=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"panel-capture.exe");
      if(!File.Exists(executable))
        throw new PanelCaptureException("O componente local de captura está ausente. Recompile o Companion.");
      var start=new ProcessStartInfo(executable,argument) {
        UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true,
        StandardOutputEncoding=new UTF8Encoding(false,true),
      };
      // The helper needs the Windows runtime and local language pack. Its
      // command line contains only the foreground HWND or the fixture flag.
      using(var child=new Process {StartInfo=start}) {
        try { child.Start(); }
        catch(System.ComponentModel.Win32Exception) { throw new PanelCaptureException("Não foi possível iniciar o componente de captura."); }
        var output=child.StandardOutput.ReadToEndAsync();
        var timeout=Task.Delay(TimeSpan.FromSeconds(12),token);
        try {
          if(await Task.WhenAny(output,timeout)!=output) {
            token.ThrowIfCancellationRequested();
            throw new PanelCaptureException("A captura expirou. Volte ao painel do PoE2 e tente novamente.");
          }
          token.ThrowIfCancellationRequested();
          var result=await output;
          if(!child.WaitForExit(500)) throw Failure(5);
          if(child.ExitCode!=0) throw Failure(child.ExitCode);
          if(String.IsNullOrWhiteSpace(result) || result.Length>32768) throw Failure(5);
          return result.Split(new[]{"\r\n","\n"},StringSplitOptions.RemoveEmptyEntries);
        } finally {
          try { if(!child.HasExited) child.Kill(); }
          catch(InvalidOperationException) {}
          catch(System.ComponentModel.Win32Exception) {}
        }
      }
    }

    static PanelCaptureException Failure(int code) {
      switch(code) {
        case 2: return new PanelCaptureException("Abra um painel do Path of Exile 2 e deixe o jogo em primeiro plano.");
        case 3: return new PanelCaptureException("O Windows não obteve uma imagem do PoE2. Confira o foco e use janela sem bordas.");
        case 4: return new PanelCaptureException("O OCR local está indisponível. Confira a pasta ocr do Companion e o Microsoft Visual C++ Redistributable x64.");
        default: return new PanelCaptureException("Não foi possível ler texto nesta captura. Abra um painel legível e tente novamente.");
      }
    }
  }
}
