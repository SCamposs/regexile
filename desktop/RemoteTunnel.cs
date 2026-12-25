using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Threading;
using Microsoft.Win32;

namespace Regexile {
  sealed class RemoteTunnel : IDisposable {
    const string ClientDigest = "A247A5B2FB67C18EA9633932EF61D001C451E73A49AF51AAF164A0B77D24BC72";
    static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Regexile Companion/Secure MCP Tunnel/v1");
    static readonly Regex TunnelId = new Regex(@"\Atunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}\z", RegexOptions.CultureInvariant);
    static readonly Regex PollMetric = new Regex(@"(?m)^commands_poll_last_successful_timestamp_seconds(?:\{[^\r\n]*\})?\s+([0-9eE.+-]+)");
    readonly JavaScriptSerializer json = new JavaScriptSerializer {MaxJsonLength=128*1024,RecursionLimit=24};
    readonly string home, app, configFile, client, relay;
    readonly DispatcherTimer timer;
    readonly Func<string> node;
    readonly Action<object> changed;
    readonly string expectedDigest;
    Settings settings;
    string activeProfile, healthFile, error, phase;
    Process process;
    FileStream lease;
    IntPtr job;
    bool wanted, working, disposed, runtimeReady, polling, discovered;
    string[] observedTools;
    volatile bool updateRequired;
    int generation, retries;
    DateTime nextAttempt, started;

    sealed class Settings {
      public string tunnelId { get; set; }
      public string profileId { get; set; }
      public string secret { get; set; }
      public bool automatic { get; set; }
    }

    public RemoteTunnel(string folder, string data, Func<string> node, Action<object> changed) :
      this(folder,data,node,changed,ClientDigest) {}

    internal RemoteTunnel(string folder, string data, Func<string> node, Action<object> changed, string digest) {
      app=folder;
      home=data;
      this.node=node;
      this.changed=changed;
      expectedDigest=digest;
      configFile=Path.Combine(home,"remote.json");
      client=Path.Combine(app,"tunnel","tunnel-client-runtime.exe");
      relay=Path.Combine(app,"tunnel","remote-stdio.exe");
      phase="not_configured";
      try {
        settings=ReadSettings();
        if (settings!=null) phase="disconnected";
      } catch {
        settings=null;
        error="As configurações remotas não puderam ser lidas. Cadastre a conexão novamente.";
      }
      timer=new DispatcherTimer {Interval=TimeSpan.FromSeconds(3)};
      timer.Tick+=async (_,e)=>await Check();
      try { SystemEvents.PowerModeChanged+=PowerChanged; } catch (InvalidOperationException) {}
    }

    static bool ValidId(string value) { return value!=null && TunnelId.IsMatch(value); }
    Settings ReadSettings() {
      var info=new FileInfo(configFile);
      if (!info.Exists) return null;
      if (info.Length>16*1024) throw new InvalidDataException();
      var value=json.Deserialize<Settings>(File.ReadAllText(configFile));
      Guid profile;
      if (value==null || !ValidId(value.tunnelId) || !Guid.TryParse(value.profileId,out profile) ||
        String.IsNullOrEmpty(value.secret)) throw new InvalidDataException();
      return value;
    }
    public object View() {
      var configured=settings!=null;
      return new { tunnelId=configured?settings.tunnelId:null, profileId=configured?settings.profileId:null,
        automatic=configured && settings.automatic, phase, error, runtimeReady, polling, discovered, observedTools,
        processRunning=process!=null && !process.HasExited, available=File.Exists(client) && File.Exists(relay) };
    }
    void Emit() { if (!disposed) changed(View()); }

    public void SelectProfile(string id, bool initial) {
      if (disposed) return;
      activeProfile=id;
      if (settings==null) return;
      if (settings.profileId!=id) {
        if (wanted || process!=null) Stop();
        error="O acesso remoto está associado a outro perfil. Reconecte para autorizar o perfil selecionado.";
        Emit();
      } else if (initial && settings.automatic && !wanted) {
        Connect();
      }
    }

    public void Configure(string tunnelId, SecureString key) {
      Guid profile;
      if (!ValidId(tunnelId)) throw new InvalidOperationException("Informe um Tunnel ID válido.");
      if (!Guid.TryParse(activeProfile,out profile)) throw new InvalidOperationException("Selecione o personagem que será compartilhado.");
      var bytes=new byte[key.Length*2];
      var ptr=IntPtr.Zero;
      try {
        ptr=Marshal.SecureStringToGlobalAllocUnicode(key);
        Marshal.Copy(ptr,bytes,0,bytes.Length);
        if (key.Length<16 || bytes[0]!='s' || bytes[2]!='k' || bytes[4]!='-')
          throw new InvalidOperationException("Informe a Runtime API Key completa.");
        Save(new Settings { tunnelId=tunnelId, profileId=activeProfile,
          automatic=settings!=null && settings.automatic && settings.tunnelId==tunnelId,
          secret=Convert.ToBase64String(ProtectedData.Protect(bytes,Entropy,DataProtectionScope.CurrentUser)) });
        Stop();
      } catch (CryptographicException) {
        throw new InvalidOperationException("O Windows não conseguiu proteger a chave. Tente novamente com seu usuário Windows.");
      } finally {
        if (ptr!=IntPtr.Zero) Marshal.ZeroFreeGlobalAllocUnicode(ptr);
        Array.Clear(bytes,0,bytes.Length);
      }
    }

    void Save(Settings value) {
      Directory.CreateDirectory(home);
      using (var guard=new FileStream(Path.Combine(home,"settings.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)) {
        var temporary=configFile+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
          File.WriteAllText(temporary,json.Serialize(value),Encoding.UTF8);
          if (File.Exists(configFile)) File.Replace(temporary,configFile,null);
          else File.Move(temporary,configFile);
          settings=value;
        } finally { File.Delete(temporary); }
      }
    }

    public void SetAutomatic(bool value) {
      if (settings==null) throw new InvalidOperationException("Configure o túnel antes de habilitar essa opção.");
      Save(new Settings {tunnelId=settings.tunnelId,profileId=settings.profileId,secret=settings.secret,automatic=value});
      Emit();
    }

    public void Remove() {
      Stop();
      using (var guard=new FileStream(Path.Combine(home,"settings.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)) {
        File.Delete(configFile);
        settings=null;
      }
      phase="not_configured";
      Emit();
    }

    public void Connect() {
      if (settings==null) throw new InvalidOperationException("Configure o túnel e a chave antes de conectar.");
      Guid profile;
      if (!Guid.TryParse(activeProfile,out profile)) throw new InvalidOperationException("Selecione o personagem que será compartilhado.");
      if (settings.profileId!=activeProfile)
        Save(new Settings {tunnelId=settings.tunnelId,profileId=activeProfile,secret=settings.secret,automatic=settings.automatic});
      if (wanted || disposed) return;
      wanted=true;
      phase="connecting";
      error=null;
      retries=0;
      nextAttempt=DateTime.UtcNow;
      timer.Start();
      Emit();
      // Initial app.read and the renderer remain independent of the runtime.
      timer.Dispatcher.BeginInvoke(new Action(async ()=>await Check()));
    }

    public void Disconnect() {
      Stop();
      if (settings!=null && settings.automatic) SetAutomatic(false);
    }

    void Stop() {
      wanted=false;
      generation++;
      timer.Stop();
      StopProcess();
      phase=settings==null ? "not_configured" : "disconnected";
      error=null;
      Emit();
    }

    void StopProcess() {
      if (job!=IntPtr.Zero) {
        CloseHandle(job);
        job=IntPtr.Zero;
      }
      if (process!=null) {
        try { if (!process.HasExited) process.Kill(); }
        catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) {}
        process.Dispose();
        process=null;
      }
      if (lease!=null) { lease.Dispose(); lease=null; }
      if (healthFile!=null) {
        try { File.Delete(healthFile); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        healthFile=null;
      }
      runtimeReady=polling=discovered=false;
      observedTools=null;
    }

    async Task Check() {
      if (!wanted || working || disposed) return;
      var current=generation;
      working=true;
      try {
        var saved=ReadSettings();
        if (saved==null || saved.tunnelId!=settings.tunnelId || saved.profileId!=settings.profileId ||
            saved.secret!=settings.secret) {
          settings=saved;
          Stop();
          error="A configuração remota foi alterada em outra janela.";
          Emit();
          return;
        }
        settings.automatic=saved.automatic;
        if (process!=null && process.HasExited) {
          StopProcess();
          if (updateRequired) { Fail("update_required","Atualize o Companion para obter um runtime aceito pela OpenAI."); return; }
          if (++retries>4) { Fail("unavailable","O runtime foi encerrado repetidamente. Tente conectar novamente."); return; }
          nextAttempt=DateTime.UtcNow.AddSeconds(Math.Min(30,2<<retries));
          phase="reconnecting";
        }
        if (process==null) {
          if (DateTime.UtcNow<nextAttempt) return;
          if (!File.Exists(client) || !File.Exists(relay)) { Fail("unavailable","Esta instalação não inclui o runtime oficial do túnel."); return; }
          var digest=await Task.Run(()=>{
            using (var sha=SHA256.Create())
            using (var stream=File.OpenRead(client)) return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","");
          });
          if (current!=generation || disposed) return;
          if (digest!=expectedDigest) { Fail("update_required","O executável do túnel difere da versão verificada. Reinstale o Companion."); return; }
          StartProcess();
        }
        var observed=await Task.Run(()=>ReadHealth(healthFile));
        if (current!=generation || disposed) return;
        if (observed.authenticationFailed) { Fail("authentication_failed","A OpenAI recusou o acesso. Confira a chave, as permissões e o túnel."); return; }
        runtimeReady=observed.ready;
        polling=observed.polling;
        discovered=observed.discovered;
        observedTools=observed.tools;
        if (runtimeReady && polling) { phase="connected"; retries=0; }
        else if (phase=="connected" || (DateTime.UtcNow-started).TotalSeconds>45) phase="reconnecting";
        Emit();
      } catch (CryptographicException) {
        if (current==generation) Fail("authentication_failed","O Windows não conseguiu recuperar a chave. Cadastre-a novamente.");
      } catch (Exception) {
        if (current==generation) Fail("unavailable","Não foi possível iniciar o túnel. Confira a instalação e encerre outra conexão com o mesmo túnel.");
      } finally { working=false; }
    }

    void Fail(string state, string message) {
      Stop();
      error=message;
      phase=state;
      Emit();
    }

    void PowerChanged(object sender, PowerModeChangedEventArgs args) {
      if (args.Mode!=PowerModes.Suspend && args.Mode!=PowerModes.Resume) return;
      timer.Dispatcher.BeginInvoke(new Action(()=>{
        if (disposed || !wanted) return;
        generation++;
        StopProcess();
        phase="reconnecting";
        if (args.Mode==PowerModes.Suspend) timer.Stop();
        else { retries=0; nextAttempt=DateTime.UtcNow; timer.Start(); }
        Emit();
      }));
    }

    void StartProcess() {
      Directory.CreateDirectory(home);
      lease=new FileStream(Path.Combine(home,settings.tunnelId+".lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
      healthFile=Path.Combine(home,"health-"+Guid.NewGuid().ToString("N")+".url");
      var secret=ProtectedData.Unprotect(Convert.FromBase64String(settings.secret),Entropy,DataProtectionScope.CurrentUser);
      try {
        // JSON is a YAML subset. The command and all flags are app-controlled.
        var command=CommandPath(relay)+" "+CommandPath(node())+" "+CommandPath(Path.Combine(app,"mcp.cjs"))+" "+settings.profileId;
        var config=new {
          config_version=1,
          control_plane=new {base_url="https://api.openai.com",tunnel_id=settings.tunnelId,
            api_key="env:CONTROL_PLANE_API_KEY"},
          health=new {listen_addr="127.0.0.1:0",url_file=healthFile},
          log=new {level="warn",format="json"},
          mcp=new {commands=new[]{new {channel="main",command}}}
        };
        var profile=Path.Combine(home,settings.tunnelId+".yaml");
        File.WriteAllText(profile,json.Serialize(config),new UTF8Encoding(false));
        var start=new ProcessStartInfo(client,"run --profile-file "+Quote(profile)+
          " --control-plane.poll-channel main --control-plane.exit-on-required-upgrade") {
          WorkingDirectory=app,UseShellExecute=false,CreateNoWindow=true,
          RedirectStandardOutput=true,RedirectStandardError=true
        };
        start.EnvironmentVariables.Clear();
        foreach(var name in new[]{"SystemRoot","WINDIR","USERPROFILE","LOCALAPPDATA","TEMP","TMP"}) {
          var value=Environment.GetEnvironmentVariable(name);
          if (!String.IsNullOrEmpty(value)) start.EnvironmentVariables[name]=value;
        }
        start.EnvironmentVariables["LOCALAPPDATA"]=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        start.EnvironmentVariables["CONTROL_PLANE_API_KEY"]=Encoding.Unicode.GetString(secret).Trim();
        job=KillOnCloseJob();
        updateRequired=false;
        try { process=Process.Start(start); }
        finally { start.EnvironmentVariables.Remove("CONTROL_PLANE_API_KEY"); }
        if (process==null || !AssignProcessToJobObject(job,process.Handle)) throw new InvalidOperationException();
        process.OutputDataReceived+=InspectOutput;
        process.ErrorDataReceived+=InspectOutput;
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        started=DateTime.UtcNow;
      } finally { Array.Clear(secret,0,secret.Length); }
    }

    void InspectOutput(object sender, DataReceivedEventArgs e) {
      if (e.Data!=null && e.Data.IndexOf("upgrade required",StringComparison.OrdinalIgnoreCase)>=0) updateRequired=true;
    }
    static string Quote(string value) { return "\""+value+"\""; }
    // The runtime parses stdio commands as shell words, including backslash escapes.
    static string CommandPath(string value) { return Quote(value.Replace('\\','/')); }
    static IDictionary<string,object> Object(IDictionary<string,object> input,string name) {
      object value;
      return input!=null && input.TryGetValue(name,out value) ? value as IDictionary<string,object> : null;
    }
    static bool Flag(IDictionary<string,object> input,string name) {
      object value;
      return input!=null && input.TryGetValue(name,out value) && value is bool && (bool)value;
    }
    static string Value(IDictionary<string,object> input,string name) {
      object value;
      return input!=null && input.TryGetValue(name,out value) ? Convert.ToString(value,CultureInfo.InvariantCulture) : "";
    }
    internal struct Observation {
      public bool ready,polling,discovered,authenticationFailed;
      public string[] tools;
    }
    internal static Observation Observe(IDictionary<string,object> health,string metrics,DateTimeOffset now) {
      var components=Object(health,"components");
      var mcp=Object(components,"mcp");
      var plane=Object(components,"control-plane");
      var details=Object(plane,"details");
      string status=Value(details,"http_status");
      var match=PollMetric.Match(metrics);
      double stamp;
      bool fresh=match.Success && Double.TryParse(match.Groups[1].Value,NumberStyles.Float,CultureInfo.InvariantCulture,out stamp) &&
        Math.Abs(now.ToUnixTimeSeconds()-stamp)<75;
      var list=Object(Object(mcp,"details"),"tools_list");
      bool complete=Flag(list,"complete") && !Flag(list,"partial") && !Flag(list,"limited");
      var tools=new List<string>();
      object raw;
      if(complete && list.TryGetValue("tool_names",out raw) && raw is object[]) {
        foreach(var value in (object[])raw) {
          var name=value as string;
          if (name!=null && Regex.IsMatch(name,@"\A[a-z0-9_]{1,64}\z") && tools.Count<128)
            tools.Add(name);
        }
      }
      return new Observation { ready=Flag(health,"ready"),polling=fresh,
        discovered=complete, tools=tools.Count>0 ? tools.ToArray() : null,
        authenticationFailed=status=="401" || status=="403" };
    }
    Observation ReadHealth(string urlFile) {
      try {
        if (urlFile==null || !File.Exists(urlFile)) return new Observation();
        var url=File.ReadAllText(urlFile).Trim();
        if (!Regex.IsMatch(url,@"\Ahttp://127\.0\.0\.1:[0-9]{1,5}/?\z")) return new Observation();
        var health=Get(url,"/health?details=true");
        var values=json.DeserializeObject(health) as IDictionary<string,object>;
        if (Value(values,"schema_version")!="1") return new Observation();
        return Observe(values,Get(url,"/metrics"),DateTimeOffset.UtcNow);
      } catch (WebException) { return new Observation(); }
      catch (IOException) { return new Observation(); }
      catch (ArgumentException) { return new Observation(); }
    }
    static string Get(string url,string endpoint) {
      var request=(HttpWebRequest)WebRequest.Create(url.TrimEnd('/')+endpoint);
      request.Proxy=null;
      request.AllowAutoRedirect=false;
      request.Timeout=1800;
      request.ReadWriteTimeout=1800;
      using(var response=(HttpWebResponse)request.GetResponse())
      using(var reader=new StreamReader(response.GetResponseStream())) {
        var buffer=new char[128*1024];
        return new string(buffer,0,reader.ReadBlock(buffer,0,buffer.Length));
      }
    }

    [StructLayout(LayoutKind.Sequential)] struct Limits {
      public long processTime,jobTime;
      public uint flags;
      public UIntPtr min,max;
      public uint processLimit;
      public UIntPtr affinity;
      public uint priority,scheduling;
    }
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {
      public Limits limits;
      public ulong reads,writes,other,readBytes,writtenBytes,otherBytes;
      public UIntPtr processMemory,jobMemory,peakProcessMemory,peakJobMemory;
    }
    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attrs,string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr handle,int type,ref ExtendedLimits limits,uint size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr handle,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    static IntPtr KillOnCloseJob() {
      var handle=CreateJobObject(IntPtr.Zero,null);
      var limits=new ExtendedLimits {limits=new Limits {flags=0x2000}};
      if(handle!=IntPtr.Zero && SetInformationJobObject(handle,9,ref limits,(uint)Marshal.SizeOf(typeof(ExtendedLimits)))) return handle;
      if(handle!=IntPtr.Zero) CloseHandle(handle);
      throw new InvalidOperationException();
    }
    public void Dispose() {
      disposed=true;
      SystemEvents.PowerModeChanged-=PowerChanged;
      Stop();
    }
  }
}
