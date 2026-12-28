using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Regexile {
  sealed class Host {
    const string Page = "https://regexile-companion.test/index.html";
    const string Origin = "https://regexile-companion.test/";
    const int PayloadLimit = 12 * 1024 * 1024;

    [DllImport("user32.dll")] static extern short GetKeyState(int key);
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

    readonly string folder = AppDomain.CurrentDomain.BaseDirectory;
    static string nodeExecutable;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = PayloadLimit, RecursionLimit = 32 };
    readonly CancellationTokenSource shutdown = new CancellationTokenSource();
    readonly Window window;
    readonly CompanionWindowFrame.Session placement;
    readonly WebView2 view = new WebView2 {
      DefaultBackgroundColor = System.Drawing.Color.FromArgb(16,17,22)
    };
    readonly RemoteTunnel remote;
    readonly CompanionUpdates updates;
    readonly DispatcherTimer stateWatcher = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
    readonly string characterFile;
    DateTime observedWrite;
    HwndSource source;
    Process bridge, importProcess;
    bool importReady, cancelPending;
    bool busy, closing, closeWhenIdle, readingState;

    Host() {
      window = new Window {
        Title = "Regexile Companion", Width = 1060, Height = 760,
        WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.CanResize,
        WindowStartupLocation = WindowStartupLocation.CenterScreen,
        Background = new SolidColorBrush(Color.FromRgb(16,17,22))
      };
      string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      characterFile=Path.Combine(local,"Regexile","Companion","characters.json");
      observedWrite=File.GetLastWriteTimeUtc(characterFile);
      stateWatcher.Tick += async (_,e) => await ObserveCharacterFile();
      window.Closed += (_,e) => stateWatcher.Stop();
      remote=new RemoteTunnel(folder,Path.Combine(local,"Regexile","RemoteMcp"),NodeExecutable,
        data=>Post(new {@event="remote",data}));
      updates=new CompanionUpdates(folder,data=>Post(new {@event="updates",data}),shutdown.Token);
      CompanionWindowFrame.Attach(window,view);
      placement=new CompanionWindowFrame.Session(window,Path.Combine(local,"Regexile","Companion","window.txt"));
      window.SourceInitialized += (_,e) => {
        source = HwndSource.FromHwnd(new WindowInteropHelper(window).Handle);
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
      core.Settings.IsZoomControlEnabled = false;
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
        if (!e.Request.Uri.StartsWith(Origin,StringComparison.Ordinal) &&
            !(e.ResourceContext==CoreWebView2WebResourceContext.Image && e.Request.Uri.StartsWith("data:image/png;base64,",StringComparison.Ordinal)))
          e.Response = env.CreateWebResourceResponse(null,403,"Forbidden","");
      };
      core.WebMessageReceived += Receive;
      core.Navigate(Page);
      stateWatcher.Start();
      updates.Start();
    }

    async Task ObserveCharacterFile() {
      if (busy || readingState || !IsSafePage()) return;
      readingState=true;
      try {
        var updated=File.GetLastWriteTimeUtc(characterFile);
        if (updated==observedWrite) return;
        var state=await Call(new {action="characterState"},10,false);
        if (!busy && IsSafePage() && File.GetLastWriteTimeUtc(characterFile)==updated) {
          observedWrite=updated;
          Post(new {@event="state",data=state});
        }
      } catch (UserError) {} catch (IOException) {} catch (TimeoutException) {}
      finally { readingState=false; }
    }

    bool IsSafePage() { return !closing && view.CoreWebView2 != null && view.CoreWebView2.Source == Page; }
    void Post(object message) {
      if (IsSafePage()) view.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }
    void WindowState() {
      Post(new { @event="window", data=new { maximized=window.WindowState == System.Windows.WindowState.Maximized, pinned=window.Topmost } });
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
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs args) {
      if (!IsSafePage() || args.Source != Page || args.WebMessageAsJson.Length > PayloadLimit) return;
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
          window.WindowState=window.WindowState == System.Windows.WindowState.Maximized
            ? System.Windows.WindowState.Normal : System.Windows.WindowState.Maximized;
          return null;
        case "window.close": window.Close(); return null;
        case "build.cancel": CancelImport(); return null;
        case "window.pin": window.Topmost=Flag(payload,"pinned"); WindowState(); return null;
        case "updates.status": return updates.View();
        case "updates.check": return await updates.Check(true);
        case "updates.periodic": return updates.SetPeriodic(Flag(payload,"enabled"));
        case "updates.install": return await updates.Install(Property(payload,"version"),()=>!busy && bridge==null,RestartAfterUpdate);
      }
      if (updates.Installing) throw new UserError("Aguarde a atualização do Companion.");
      switch (action) {
        case "recommendations.read": return await Call(new {action},10,false);
        case "corrections.status": return await Call(new {action},10,false);
        case "mcp.catalog": return await Call(new {action},25,false);
        case "ledger.list": case "market.leagues": case "market.quote": case "focus.preview": case "collection.list": case "build.history": return await Call(Merge(payload,"action",action),110,false);
        case "build.equipment": return await Call(Merge(payload,"action",action),35,false);
        case "build.art": case "build.artLookup": return await Call(Merge(payload,"action",action),16,false);
        case "remote.status": return remote.View();
        case "remote.help": OpenMcpHelp(Property(payload,"page")); return null;
        case "remote.configure":
          var dialog=new RemoteCredentialDialog(window);
          var accepted=dialog.ShowDialog()==true;
          using(var secret=dialog.TakePassword()) {
            if (accepted)
              RemoteAction(()=>remote.Configure(Property(payload,"tunnelId"),secret));
          }
          return remote.View();
        case "remote.connect": RemoteAction(remote.Connect); return remote.View();
        case "remote.disconnect": RemoteAction(remote.Disconnect); return remote.View();
        case "remote.automatic": RemoteAction(()=>remote.SetAutomatic(Flag(payload,"enabled"))); return remote.View();
        case "remote.remove": RemoteAction(remote.Remove); return remote.View();
      }
      if (busy) throw new UserError("Aguarde a operação atual.");
      busy = true;
      try {
        switch (action) {
          case "app.read":
            var state = await Call(new { action="characterState" });
            state["mcpCommand"]="[mcp_servers.regexile-companion]\ncommand = "+
              json.Serialize(NodeExecutable().Replace('\\','/'))+"\nargs = ["+
              json.Serialize(Path.Combine(folder,"mcp.cjs").Replace('\\','/'))+"]\nenv_vars = [\"LOCALAPPDATA\"]";
            state["mcpExecutable"]=NodeExecutable();
            state["mcpScript"]=Path.Combine(folder,"mcp.cjs");
            remote.SelectProfile(Property(state,"activeId"),true);
            state["remote"]=remote.View();
            WindowState();
            return state;
          case "budget.plan": return await Call(Merge(payload,"action",action),165);
          case "build.analysis": case "build.compare": return await Call(Merge(payload,"action",action),105);
          case "build.tree": return await Call(Merge(payload,"action",action),112);
          case "build.update":
            return await Call(new {action="pobManagedRefresh",profileId=Property(payload,"profileId")},112,true,true);
          case "pob.install": return await InstallPobLink();
          case "item.add":
            return await Call(new {action="characterItem",profileId=Property(payload,"profileId"),raw=Property(payload,"text")});
          case "focus.open": return OpenFocus();
          case "characterSetFocus": case "characterClearFocus":
          case "ledger.add": case "ledger.share": case "ledger.remove":
          case "collection.price": case "collection.add": case "collection.favorite": case "collection.remove":
          case "history.clear": case "history.retention": case "history.save": case "history.remove":
          case "build.artPreference": case "characterGearPlanAccess": case "characterClearGearPlan":
          case "characterState": case "characterCreate": case "characterSelect": case "characterDelete":
          case "characterAccess": case "characterDiscardItem": case "characterClearSession": case "characterPobLink": break;
          case "characterEditsAccess": case "characterRefreshAccess": case "characterPassivePlanAccess":
          case "characterClearPassivePlan": case "buildApprove": case "buildReject": case "buildUndo":
          case "buildRestore": case "buildReconcile": break;
          default: throw new InvalidDataException();
        }
        var result=await Call(Merge(payload,"action",action));
        if (action=="characterCreate" || action=="characterSelect" || action=="characterDelete")
          remote.SelectProfile(Property(result,"activeId"),false);
        return result;
      } finally { busy = false; }
    }
    async void RestartAfterUpdate() {
      await Task.Delay(450);
      if (!closing) QueueClose();
    }
    static void RemoteAction(Action action) {
      try { action(); }
      catch (InvalidOperationException error) { throw new UserError(error.Message); }
    }
    void OpenMcpHelp(string page) {
      string address;
      switch (page) {
        case "tunnels": address="https://platform.openai.com/settings/organization/tunnels"; break;
        case "keys": address="https://platform.openai.com/settings/organization/api-keys"; break;
        case "plugins": address="https://chatgpt.com/#settings/Connectors"; break;
        case "openai-guide": address="https://developers.openai.com/api/docs/guides/secure-mcp-tunnels"; break;
        case "local-guide": address=Path.Combine(folder,"MCP-INTEGRATION.txt"); break;
        default: throw new InvalidDataException();
      }
      Process.Start(new ProcessStartInfo(address) {UseShellExecute=true});
    }
    static IDictionary<string,object> Merge(IDictionary<string,object> values,string name,object value) {
      if (values == null) values = new Dictionary<string,object>();
      values[name] = value;
      return values;
    }
    object OpenFocus() {
      var picker = new OpenFileDialog { Filter="Plano de build|*.build;*.xml;*.txt|Todos os arquivos|*.*",CheckFileExists=true };
      if (picker.ShowDialog(window)!=true) return new {text=""};
      using (var stream = File.OpenRead(picker.FileName)) {
        if (stream.Length>1024*1024) throw new UserError("Escolha um arquivo de até 1 MiB.");
        using (var reader = new StreamReader(stream))
          return new {text=reader.ReadToEnd()};
      }
    }

    async Task<object> InstallPobLink() {
      var picker=new OpenFileDialog { Filter="Executável do PoB2|*.exe",CheckFileExists=true,
        Title="Selecione o executável do Path of Building 2" };
      var usualFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Path of Building Community (PoE2)");
      if(Directory.Exists(usualFolder)) {
        picker.InitialDirectory=usualFolder;
        picker.FileName="Path of Building-PoE2.exe";
      }
      if(picker.ShowDialog(window)!=true) return await Call(new {action="characterState"});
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
    void CancelImport() {
      if (importProcess==null) return;
      cancelPending=true;
      if (!importReady) return;
      try { importProcess.StandardInput.Close(); }
      catch (IOException) {}
      catch (InvalidOperationException) {}
    }
    static async Task SendRequest(Stream pipe,byte[] bytes) {
      await pipe.WriteAsync(bytes,0,bytes.Length).ConfigureAwait(false);
      // Managed refresh keeps stdin open for cancellation. Deliver the line before waiting for a reply.
      await pipe.FlushAsync().ConfigureAwait(false);
    }
    IDictionary<string,object> ReadReply(string result) {
      if (String.IsNullOrWhiteSpace(result))
        throw new UserError("A ponte local encerrou sem responder. Reinicie o Companion e tente novamente.");
      try {
        var values=json.DeserializeObject(result) as IDictionary<string,object>;
        if (!Flag(values,"ok"))
          throw new UserError(Property(values,"message") ?? "Os dados não puderam ser validados.");
        return values;
      } catch (ArgumentException) {
      } catch (InvalidOperationException) {
      } catch (InvalidDataException) {}
      throw new UserError("A resposta da ponte local é inválida. Confira se o Companion está atualizado.");
    }
    async Task<IDictionary<string,object>> Call(object command,int timeoutSeconds=35,bool track=true,bool cancellable=false) {
      var start = new ProcessStartInfo(NodeExecutable(),"\""+Path.Combine(folder,"bridge.cjs")+"\""+(cancellable?" --cancellable":"")) {
        CreateNoWindow=true, UseShellExecute=false, WorkingDirectory=folder,
        RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true,
        StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
      };
      start.EnvironmentVariables.Clear();
      foreach (string name in new[]{"SystemRoot","WINDIR","USERPROFILE","LOCALAPPDATA","APPDATA","TEMP","TMP","PATH"}) {
        var value=Environment.GetEnvironmentVariable(name);
        if (!String.IsNullOrEmpty(value)) start.EnvironmentVariables[name]=value;
      }
      start.EnvironmentVariables["REGEXILE_ENGINE_ROOT"]=Path.Combine(folder,"engine");
      using (var process = new Process { StartInfo = start }) {
        try { process.Start(); }
        catch (Win32Exception) { throw new UserError("Não foi possível iniciar a ponte local. Confira a instalação do Node.js e as permissões do Companion."); }
        if (track) bridge = process;
        if (cancellable) importProcess = process;
        try {
          var output = process.StandardOutput.ReadToEndAsync();
          var stderr = process.StandardError.ReadToEndAsync();
          var bytes=Encoding.UTF8.GetBytes(json.Serialize(command)+(cancellable?"\n":""));
          var write=SendRequest(process.StandardInput.BaseStream,bytes);
          var timeout=Task.Delay(TimeSpan.FromSeconds(timeoutSeconds), shutdown.Token);
          if (await Task.WhenAny(write,timeout) != write)
            throw new UserError("Tempo esgotado ao enviar o pedido à ponte local. Reinicie o Companion e tente novamente.");
          await write;
          if (cancellable) importReady=true;
          if (!cancellable || cancelPending) process.StandardInput.Close();
          var response=Task.WhenAll(output,stderr);
          if (await Task.WhenAny(response,timeout) != response)
            throw new UserError(cancellable ? "O PoB2 não respondeu a tempo. Confira a conexão e se há uma autorização pendente no navegador." :
              "A ponte local demorou para responder. Tente novamente.");
          await response;
          var result=await output;
          if (cancellable && cancelPending && String.IsNullOrWhiteSpace(result))
            throw new UserError("Atualização do PoB2 cancelada.");
          return ReadReply(result);
        } catch (IOException) {
          throw new UserError(cancelPending && cancellable ? "Atualização do PoB2 cancelada." :
            "A comunicação com a ponte local foi interrompida. Tente novamente.");
        } finally {
          if (cancellable) { importProcess=null; importReady=false; cancelPending=false; }
          if (track) bridge=null;
          Stop(process);
          if (track && closeWhenIdle) QueueClose();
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
        CancelImport();
        return;
      }
      closing=true;
      placement.Save();
      shutdown.Cancel();
      updates.Dispose();
      remote.Dispose();
      Stop(bridge);
      view.Dispose();
    }

    sealed class UserError : Exception { public UserError(string message):base(message) {} }
    [STAThread] public static int Main(string[] args) {
      using (var update=new Mutex(false,CompanionUpdateFiles.LockName(CompanionUpdateFiles.Folder(AppDomain.CurrentDomain.BaseDirectory)))) {
        try { if (!update.WaitOne(0)) return 0; } catch (AbandonedMutexException) {}
        update.ReleaseMutex();
      }
      // Set the background before WebView2 creates its first surface.
      Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR","FF101116");
      var app = new Application();
      return app.Run(new Host().window);
    }
  }
}
