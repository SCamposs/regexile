using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Regexile {
  sealed class Host {
    const string Page = "https://regexile-companion.test/index.html";
    const string Origin = "https://regexile-companion.test/";
    const int HotkeyId = 0x5247;
    const int HotkeyMessage = 0x0312;
    const uint NoRepeat = 0x4000;
    const int PayloadLimit = 12 * 1024 * 1024;

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window, int id, uint flags, uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window, int id);
    [DllImport("user32.dll")] static extern short GetKeyState(int key);
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

    readonly string folder = AppDomain.CurrentDomain.BaseDirectory;
    static string nodeExecutable;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = PayloadLimit, RecursionLimit = 32 };
    readonly CancellationTokenSource shutdown = new CancellationTokenSource();
    readonly Dictionary<string,string> referencePaths = new Dictionary<string,string>();
    readonly Window window;
    readonly WebView2 view = new WebView2();
    HwndSource source;
    Process bridge;
    string[] pendingLines;
    string pendingAt;
    bool busy, modal, compact, enabled, closing, closeWhenIdle;
    double fullHeight = 710, fullWidth = 850;
    string hotkey = "off";

    Host() {
      window = new Window {
        Title = "Regexile Companion", Width = fullWidth, Height = fullHeight,
        MinWidth = 410, MinHeight = 480, WindowStyle = WindowStyle.None,
        ResizeMode = ResizeMode.CanResize, Content = view,
        WindowStartupLocation = WindowStartupLocation.CenterScreen,
        Background = new SolidColorBrush(Color.FromRgb(16,17,22))
      };
      WindowChrome.SetWindowChrome(window, new WindowChrome {
        CaptionHeight = 0, ResizeBorderThickness = new Thickness(6), GlassFrameThickness = new Thickness(0)
      });
      window.SourceInitialized += (_,e) => {
        source = HwndSource.FromHwnd(new WindowInteropHelper(window).Handle);
        source.AddHook(Dispatch);
      };
      window.StateChanged += (_,e) => WindowState();
      window.Closing += Close;
      window.Loaded += async (_,e) => {
        try { await Initialize(); }
        catch (Exception) {
          MessageBox.Show(window,"Não foi possível iniciar o WebView2. Confira o runtime Microsoft Edge WebView2 e os arquivos da pasta do Companion.","Regexile Companion");
          window.Close();
        }
      };
    }

    async Task Initialize() {
      string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(appData,"Regexile","WebView"));
      if (closing) return;
      await view.EnsureCoreWebView2Async(env);
      if (closing) return;
      var core = view.CoreWebView2;
      core.SetVirtualHostNameToFolderMapping("regexile-companion.test",Path.Combine(folder,"ui"),CoreWebView2HostResourceAccessKind.Deny);
      core.Settings.AreHostObjectsAllowed = false;
      core.Settings.AreDevToolsEnabled = false;
      core.Settings.AreDefaultContextMenusEnabled = false;
      core.Settings.IsStatusBarEnabled = false;
      core.Settings.IsBuiltInErrorPageEnabled = false;
      core.NewWindowRequested += (_,e) => e.Handled = true;
      core.DownloadStarting += (_,e) => e.Cancel = true;
      core.PermissionRequested += (_,e) => e.State = CoreWebView2PermissionState.Deny;
      core.NavigationStarting += (_,e) => e.Cancel = e.Uri != Page;
      core.FrameNavigationStarting += (_,e) => e.Cancel = true;
      core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
      core.WebResourceRequested += (_,e) => {
        if (!e.Request.Uri.StartsWith(Origin,StringComparison.Ordinal))
          e.Response = env.CreateWebResourceResponse(null,403,"Forbidden","");
      };
      core.WebMessageReceived += Receive;
      core.Navigate(Page);
    }

    bool IsSafePage() { return !closing && view.CoreWebView2 != null && view.CoreWebView2.Source == Page; }
    void Post(object message) {
      if (IsSafePage()) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }
    void WindowState() {
      Post(new { @event="window", data=new { maximized=window.WindowState == System.Windows.WindowState.Maximized, pinned=window.Topmost, compact } });
    }
    void CaptureState(string status,string message) {
      Post(new { @event="capture", data=new { status, message } });
    }

    static string Property(IDictionary<string,object> obj, string name) {
      object value;
      return obj != null && obj.TryGetValue(name,out value) ? value as string : null;
    }
    static bool Flag(IDictionary<string,object> obj,string name) {
      object value;
      if (obj == null || !obj.TryGetValue(name,out value) || !(value is bool))
        throw new InvalidDataException();
      return (bool)value;
    }
    void SetCompact(bool value) {
      if (compact == value) return;
      if (value) {
        if (window.WindowState == System.Windows.WindowState.Normal) {
          fullWidth = window.Width;
          fullHeight = window.Height;
        }
        window.WindowState = System.Windows.WindowState.Normal;
        window.MinHeight = 180;
        window.Height = 218;
        window.Width = 430;
      } else {
        window.Width = Math.Min(fullWidth,SystemParameters.WorkArea.Width);
        window.Height = Math.Min(fullHeight,SystemParameters.WorkArea.Height);
        window.MinHeight = 480;
      }
      compact = value;
      WindowState();
    }
    object SelectHotkey(string key) {
      uint modifiers, vk;
      switch (key) {
        case "off": modifiers=0; vk=0; break;
        case "alt-shift-c": modifiers=5; vk='C'; break;
        case "alt-shift-i": modifiers=5; vk='I'; break;
        case "ctrl-shift-j": modifiers=6; vk='J'; break;
        default: throw new InvalidDataException();
      }
      if (hotkey == key) return new { key,hotkey };
      string old = hotkey;
      if (enabled) UnregisterHotKey(source.Handle,HotkeyId);
      enabled = false;
      hotkey = "off";
      if (vk != 0) {
        if (!RegisterHotKey(source.Handle,HotkeyId,NoRepeat|modifiers,vk)) {
          if (old != "off") SelectHotkey(old);
          throw new UserError("Atalho reservado por outro aplicativo. Escolha outra combinação.");
        }
        enabled = true;
        hotkey = key;
      }
      return new { key,hotkey };
    }
    IntPtr Dispatch(IntPtr hwnd,int message,IntPtr id,IntPtr data,ref bool handled) {
      if (message == HotkeyMessage && id.ToInt64() == HotkeyId && enabled) {
        handled = true;
        if (!busy && !modal && !closing) Capture();
      }
      return IntPtr.Zero;
    }
    async void Capture() {
      busy = true;
      bool wasMinimized = window.WindowState == System.Windows.WindowState.Minimized;
      try {
        CaptureState("working","Lendo o painel do PoE2…");
        string capturedAt = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture);
        var lines = await PanelCapture.ReadAsync(shutdown.Token);
        if (closing) return;
        ClearPending();
        var state = await Call(new {action="characterCapture",lines,capturedAt});
        object pending;
        if (state.TryGetValue("pendingCapture",out pending) && pending!=null) {
          pendingLines=lines;
          pendingAt=capturedAt;
        }
        if (closing) return;
        if (wasMinimized) {
          SetCompact(true);
          window.WindowState = System.Windows.WindowState.Normal;
        }
        window.Activate();
        Post(new { @event="state", data=state });
        CaptureState(pendingLines!=null || state.ContainsKey("updatedFields") ? "done" : "error",
          Property(state,"notice") ?? "Confira os campos identificados.");
      } catch (PanelCaptureException error) {
        CaptureState("error",error.Message);
        if (wasMinimized && !closing) {
          SetCompact(true);
          window.WindowState = System.Windows.WindowState.Normal;
        }
      } catch (UserError error) {
        CaptureState("error",error.Message);
      } catch (Exception) {
        CaptureState("error","Não foi possível concluir a leitura local.");
      } finally { busy = false; }
    }
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs args) {
      if (!IsSafePage() || args.Source != Page || args.WebMessageAsJson.Length > 65536) return;
      string id = null;
      try {
        var message = json.DeserializeObject(args.WebMessageAsJson) as IDictionary<string,object>;
        id = Property(message,"id");
        string action = Property(message,"action");
        if (String.IsNullOrEmpty(id) || id.Length > 80 || action == null) return;
        object item;
        var payload = message.TryGetValue("payload",out item) ? item as IDictionary<string,object> : null;
        var data = await Command(action,payload);
        Post(new { id, ok=true, data });
      } catch (UserError error) {
        if (id != null) Post(new { id,ok=false,error=error.Message });
      } catch (Exception) {
        if (id != null) Post(new { id,ok=false,error="A ação local não pôde ser concluída." });
      }
    }

    async Task<object> Command(string action,IDictionary<string,object> payload) {
      switch (action) {
        case "window.drag":
          if (GetKeyState(1)<0) {
            ReleaseCapture();
            SendMessage(source.Handle,0xA1,new IntPtr(2),IntPtr.Zero);
          }
          return null;
        case "window.minimize": window.WindowState=System.Windows.WindowState.Minimized; return null;
        case "window.maximize":
          SetCompact(false);
          window.WindowState=window.WindowState == System.Windows.WindowState.Maximized
            ? System.Windows.WindowState.Normal : System.Windows.WindowState.Maximized;
          return null;
        case "window.close": window.Close(); return null;
        case "window.pin": window.Topmost=Flag(payload,"pinned"); WindowState(); return null;
        case "window.compact": SetCompact(Flag(payload,"compact")); return null;
        case "capture.hotkey": return SelectHotkey(Property(payload,"key"));
      }
      if (busy) throw new UserError("Aguarde a operação atual.");
      busy = true;
      try {
        switch (action) {
          case "app.read":
            var state = await Call(new { action="characterState" });
            state["hotkey"]=hotkey;
            state["mcpCommand"]="[mcp_servers.regexile-companion]\ncommand = "+
              json.Serialize(NodeExecutable().Replace('\\','/'))+"\nargs = ["+
              json.Serialize(Path.Combine(folder,"mcp.cjs").Replace('\\','/'))+"]\nenv_vars = [\"LOCALAPPDATA\"]";
            state["mcpExecutable"]=NodeExecutable();
            state["mcpScript"]=Path.Combine(folder,"mcp.cjs");
            WindowState();
            return state;
          case "build.import": return await Import(Property(payload,"profileId"));
          case "build.paste": return await PasteReference(Property(payload,"profileId"));
          case "build.refreshPob":
            var updated=await Call(new {action="pobRefresh",profileId=Property(payload,"profileId")},45);
            referencePaths.Remove(Property(payload,"profileId"));
            updated["referenceReloadAvailable"]=false;
            return updated;
          case "pob.install": return await InstallPobLink();
          case "build.reload":
            string selected=Property(payload,"profileId"), path;
            if (selected==null || !referencePaths.TryGetValue(selected,out path))
              throw new UserError("Escolha um arquivo do PoB2 primeiro.");
            return await ReadReference(selected,path);
          case "session.open": return await Session(Property(payload,"profileId"));
          case "item.add":
            return await Call(new {action="characterItem",profileId=Property(payload,"profileId"),raw=Property(payload,"text")});
          case "capture.confirm":
            string profileId=Property(payload,"profileId");
            if (pendingLines==null || String.IsNullOrEmpty(profileId))
              throw new UserError("Capture um painel antes de associá-lo a um perfil.");
            var capture=await Call(new {action="characterCapture",profileId,lines=pendingLines,capturedAt=pendingAt});
            object pending;
            if (!capture.TryGetValue("pendingCapture",out pending) || pending==null) ClearPending();
            return capture;
          case "capture.discard": ClearPending(); return await Call(new {action="characterState"});
          case "characterState": case "characterCreate": case "characterSelect":
          case "characterAccess": case "characterDiscardItem": case "characterClearSession": case "characterPobLink": break;
          case "mcp.grant": action="characterAccess"; Merge(payload,"enabled",true); break;
          case "mcp.revoke": action="characterAccess"; Merge(payload,"enabled",false); break;
          default: throw new InvalidDataException();
        }
        return await Call(Merge(payload,"action",action));
      } finally { busy = false; }
    }
    void ClearPending() {
      pendingLines=null;
      pendingAt=null;
    }
    static IDictionary<string,object> Merge(IDictionary<string,object> values,string name,object value) {
      if (values == null) values = new Dictionary<string,object>();
      values[name] = value;
      return values;
    }
    async Task<object> Import(string profileId) {
      if (String.IsNullOrEmpty(profileId)) throw new UserError("Selecione um perfil antes de importar.");
      var picker = new OpenFileDialog { Filter="Build do PoB2|*.xml;*.txt", CheckFileExists=true };
      modal = true;
      try {
        if (picker.ShowDialog(window) != true) return await Call(new { action="characterState" });
      } finally { modal=false; }
      var result=await ReadReference(profileId,picker.FileName);
      referencePaths[profileId]=picker.FileName;
      result["referenceReloadAvailable"]=true;
      return result;
    }
    async Task<IDictionary<string,object>> PasteReference(string profileId) {
      if (String.IsNullOrEmpty(profileId)) throw new UserError("Selecione um perfil antes de importar.");
      string code;
      try { code=Clipboard.GetText(TextDataFormat.UnicodeText); }
      catch (ExternalException) { throw new UserError("A área de transferência está ocupada. Tente colar novamente."); }
      if (code.Length>1048576) throw new UserError("O código do PoB2 deve ter até 1 MiB.");
      if (String.IsNullOrWhiteSpace(code) || code.TrimStart().StartsWith("<",StringComparison.Ordinal))
        throw new UserError("No PoB2, abra Import/Export e escolha Generate → Copy para copiar o código.");
      var result=await Call(new { action="characterImport",profileId,text=code });
      // A successful paste changes the reference source. Keep the previous file
      // binding if validation fails so the original reference remains usable.
      referencePaths.Remove(profileId);
      result["referenceReloadAvailable"]=false;
      return result;
    }
    async Task<IDictionary<string,object>> ReadReference(string profileId,string path) {
      FileStream stream;
      try { stream=File.OpenRead(path); }
      catch (IOException) { throw new UserError("O arquivo não está disponível. Selecione-o novamente após salvar no PoB2."); }
      catch (UnauthorizedAccessException) { throw new UserError("O Companion não conseguiu ler esse arquivo."); }
      using (var file=stream) {
        if (file.Length > 1048576) throw new UserError("Escolha um XML ou código salvo de até 1 MiB.");
        using (var reader = new StreamReader(file,new UTF8Encoding(false,true))) {
          string text = await reader.ReadToEndAsync();
          return await Call(new { action="characterImport", profileId, text });
        }
      }
    }
    async Task<object> Session(string profileId) {
      if (String.IsNullOrEmpty(profileId)) throw new UserError("Selecione um perfil antes de ler o registro.");
      var picker = new OpenFileDialog {Filter="Registro do PoE2|Client.txt",FileName="Client.txt",CheckFileExists=true};
      modal=true;
      try {
        if (picker.ShowDialog(window)!=true) return await Call(new {action="characterState"});
      } finally { modal=false; }
      return await Call(new {action="characterSession",profileId,path=picker.FileName});
    }
    async Task<object> InstallPobLink() {
      var picker=new OpenFileDialog { Filter="Executável do PoB2|*.exe",CheckFileExists=true,
        Title="Selecione o executável do Path of Building 2" };
      modal=true;
      try {
        if(picker.ShowDialog(window)!=true) return await Call(new {action="characterState"});
      } finally { modal=false; }
      return await Call(new {action="pobInstall",exe=picker.FileName});
    }

    static string NodeExecutable() {
      if(nodeExecutable!=null) return nodeExecutable;
      var folders=new List<string> { AppDomain.CurrentDomain.BaseDirectory,
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs") };
      folders.AddRange((Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator));
      foreach(var raw in folders) {
        var directory=raw.Trim().Trim('"');
        if(String.IsNullOrEmpty(directory) || !Path.IsPathRooted(directory) || directory.StartsWith(@"\\",StringComparison.Ordinal)) continue;
        try {
          var candidate=Path.Combine(directory,"node.exe");
          if(File.Exists(candidate)) return nodeExecutable=Path.GetFullPath(candidate);
        } catch(ArgumentException) {}
      }
      throw new UserError("Instale o Node.js 22 ou coloque node.exe na pasta do Companion.");
    }
    async Task<IDictionary<string,object>> Call(object command,int timeoutSeconds=35) {
      var start = new ProcessStartInfo(NodeExecutable(),"\""+Path.Combine(folder,"bridge.cjs")+"\"") {
        CreateNoWindow=true, UseShellExecute=false, WorkingDirectory=Path.GetFullPath(Path.Combine(folder,@"..\..")),
        RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true,
        StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
      };
      start.EnvironmentVariables.Clear();
      foreach (string name in new[]{"SystemRoot","WINDIR","USERPROFILE","LOCALAPPDATA","APPDATA","TEMP","TMP","PATH"}) {
        var value=Environment.GetEnvironmentVariable(name);
        if (!String.IsNullOrEmpty(value)) start.EnvironmentVariables[name]=value;
      }
      using (var process = new Process { StartInfo = start }) {
        process.Start();
        bridge = process;
        try {
          var output = process.StandardOutput.ReadToEndAsync();
          var stderr = process.StandardError.ReadToEndAsync();
          var bytes=Encoding.UTF8.GetBytes(json.Serialize(command));
          var write=process.StandardInput.BaseStream.WriteAsync(bytes,0,bytes.Length);
          var timeout=Task.Delay(TimeSpan.FromSeconds(timeoutSeconds), shutdown.Token);
          if (await Task.WhenAny(write,timeout) != write) throw new TimeoutException();
          await write;
          process.StandardInput.Close();
          if (await Task.WhenAny(output,timeout) != output) throw new TimeoutException();
          var result=await output;
          await stderr;
          var values=json.DeserializeObject(result) as IDictionary<string,object>;
          if (values == null || !Flag(values,"ok"))
            throw new UserError(Property(values,"message") ?? "Os dados não puderam ser validados.");
          var active=Property(values,"activeId");
          values["referenceReloadAvailable"]=active!=null && referencePaths.ContainsKey(active);
          return values;
        } finally {
          bridge=null;
          Stop(process);
          if (closeWhenIdle) QueueClose();
        }
      }
    }
    void QueueClose() { window.Dispatcher.BeginInvoke(new Action(window.Close)); }
    static void Stop(Process child) {
      try { if (child != null && !child.HasExited) child.Kill(); }
      catch (InvalidOperationException) {}
      catch (Win32Exception) {}
    }
    void Close(object sender,CancelEventArgs args) {
      if (bridge!=null) {
        args.Cancel=true;
        closeWhenIdle=true;
        return;
      }
      closing=true;
      shutdown.Cancel();
      if (enabled) UnregisterHotKey(source.Handle,HotkeyId);
      if (source != null) source.RemoveHook(Dispatch);
      Stop(bridge);
      view.Dispose();
    }

    sealed class UserError : Exception { public UserError(string message):base(message) {} }
    [STAThread] public static int Main(string[] args) {
      if (args.Length == 1 && args[0] == "--check") {
        try {
          var lines = PanelCapture.CheckAsync(CancellationToken.None).GetAwaiter().GetResult();
          byte[] report=Encoding.UTF8.GetBytes(String.Join("\n",lines)+"\n");
          using (Stream output=Console.OpenStandardOutput()) output.Write(report,0,report.Length);
          return 0;
        } catch (Exception error) {
          // Only the synthetic check uses stderr. Live OCR can contain player data.
          byte[] detail=Encoding.UTF8.GetBytes(error.GetType().Name+": "+error.Message+"\n");
          using (Stream output=Console.OpenStandardError()) output.Write(detail,0,detail.Length);
          return 1;
        }
      }
      var app = new Application();
      return app.Run(new Host().window);
    }
  }
}
