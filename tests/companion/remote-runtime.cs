using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Threading;
using Regexile;

static class RemoteRuntimeTest {
  const string Profile="c2b94db0-1385-428e-a4ba-c40a6b25372d";
  const string Tunnel="tunnel_demo_00000000000000000000000000000000";
  const string KeyOne="sk-regexile-synthetic-fixture-one";
  const string KeyTwo="sk-regexile-synthetic-fixture-two";
  static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
  static void Assert(bool value,string scenario) { if(!value) throw new Exception(scenario); }
  static SecureString Key(string value) {
    var secure=new SecureString();
    foreach(char entry in value) secure.AppendChar(entry);
    return secure;
  }
  static string Phase(RemoteTunnel remote) { return (string)Json.Deserialize<Dictionary<string,object>>(Json.Serialize(remote.View()))["phase"]; }
  static void Until(Func<bool> condition,string message,int seconds=13) {
    var expires=DateTime.UtcNow.AddSeconds(seconds);
    var frame=new DispatcherFrame();
    var tick=new DispatcherTimer {Interval=TimeSpan.FromMilliseconds(100)};
    tick.Tick+=(_,e)=>{ if(condition() || DateTime.UtcNow>=expires) frame.Continue=false; };
    tick.Start();
    Dispatcher.PushFrame(frame);
    tick.Stop();
    Assert(condition(),message);
  }

  [STAThread] public static int Main(string[] args) {
    if(args.Length>0 && args[0]=="run") return FakeRuntime(args);
    if(args.Length!=1) return 2;
    var root=args[0];
    var app=Path.Combine(root,"fixture app");
    var runtime=Path.Combine(app,"tunnel");
    var settings=Path.Combine(root,"settings");
    Directory.CreateDirectory(runtime);
    var mock=Path.Combine(runtime,"tunnel-client-runtime.exe");
    File.Copy(Process.GetCurrentProcess().MainModule.FileName,mock);
    File.WriteAllText(Path.Combine(runtime,"remote-stdio.exe"),"fixture not executed by fake runtime");
    string digest;
    using(var sha=SHA256.Create()) digest=BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(mock))).Replace("-","");
    var pulse=Path.Combine(app,"signal.txt");
    var observed=Path.Combine(app,"fixture.pid");
    var saved=Path.Combine(settings,"remote.json");
    using(var remote=new RemoteTunnel(app,settings,()=>@"C:\Fixture Location\node.exe",_=>{},digest)) {
      remote.SelectProfile(Profile,true);
      Assert(Phase(remote)=="not_configured","Clean installation");
      using(var key=Key(KeyOne)) remote.Configure(Tunnel,key);
      Assert(!File.ReadAllText(saved).Contains(KeyOne),"Credential encrypted at rest");
      remote.Connect();
      Until(()=>File.Exists(observed),"Child launched in background");
      Assert(Phase(remote)=="connecting","Process started is not connected");
      using(var duplicate=new RemoteTunnel(app,settings,()=>@"C:\Fixture Location\node.exe",_=>{},digest)) {
        duplicate.SelectProfile(Profile,false);
        duplicate.Connect();
        Until(()=>Phase(duplicate)=="unavailable","Duplicate rejected");
      }
      File.WriteAllText(pulse,"connected");
      Until(()=>Phase(remote)=="connected","Readiness and fresh polling required");
      Assert(Json.Serialize(remote.View()).Contains("\"discovered\":true"),"Same-child catalog evidence");
      Assert(Json.Serialize(remote.View()).Contains("\"observedTools\":[\"search_passive_nodes\"]"),"Only advertised tool identifiers are exposed");
      File.WriteAllText(pulse,"offline");
      Until(()=>Phase(remote)=="reconnecting","With no fresh poll, runtime liveness does not imply connectivity");
      File.WriteAllText(pulse,"connected");
      Until(()=>Phase(remote)=="connected","Network recovers through the running poller");
      File.WriteAllText(pulse,"crash");
      Until(()=>Phase(remote)=="reconnecting","Unexpected exit triggers bounded restart");
      File.WriteAllText(pulse,"connected");
      Until(()=>Phase(remote)=="connected","Reconnected after process failure");
      var pid=Int32.Parse(File.ReadAllText(observed),CultureInfo.InvariantCulture);
      remote.SetAutomatic(true);
      remote.Dispose();
      Until(()=>!Process.GetProcesses().Any(p=>p.Id==pid),"Closing controller killed the process");
    }
    using(var reloaded=new RemoteTunnel(app,settings,()=>@"C:\Fixture Location\node.exe",_=>{},digest)) {
      reloaded.SelectProfile(Profile,true);
      Until(()=>Phase(reloaded)=="connected","Restarts with protected credentials and opt-in");
      File.WriteAllText(pulse,"auth");
      Until(()=>Phase(reloaded)=="authentication_failed","Credential rejection distinguished");
      using(var key=Key(KeyTwo)) reloaded.Configure(Tunnel,key);
      Assert(!File.ReadAllText(saved).Contains(KeyTwo),"Replacement stays encrypted");
      File.WriteAllText(pulse,"connected");
      reloaded.Connect();
      Until(()=>Phase(reloaded)=="connected","Replacement key works");
      reloaded.SelectProfile("45d64cc6-a603-458a-8526-400847df37e4",false);
      Assert(Phase(reloaded)=="disconnected","Changing character revokes remote access");
      var data=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(saved));
      data["secret"]="AA==";
      File.WriteAllText(saved,Json.Serialize(data));
    }
    using(var damaged=new RemoteTunnel(app,settings,()=>@"C:\Fixture Location\node.exe",_=>{},digest)) {
      damaged.SelectProfile(Profile,true);
      Until(()=>Phase(damaged)=="authentication_failed","Invalid protected storage fails closed");
      damaged.Remove();
      Assert(!File.Exists(saved) && Phase(damaged)=="not_configured","Removal does not leave persisted credential");
    }
    Assert(!Directory.GetFiles(settings,"*.yaml").Any(path=>File.ReadAllText(path).Contains(KeyOne) || File.ReadAllText(path).Contains(KeyTwo)),
      "Runtime document contains a reference only");
    Console.WriteLine("Remote MCP Windows fixture passed: DPAPI, liveness, polling, auth, restart, duplicate, auto and remove.");
    return 0;
  }

  static int FakeRuntime(string[] args) {
    Assert(args.Length>=3 && args[1]=="--profile-file","Official CLI argument shape");
    var profile=File.ReadAllText(args[2]);
    Assert(!profile.Contains(KeyOne) && !profile.Contains(KeyTwo),"No secret in profile");
    var env=Environment.GetEnvironmentVariable("CONTROL_PLANE_API_KEY");
    Assert(env==KeyOne || env==KeyTwo,"Secret goes to the authorized runtime environment");
    var spec=Json.Deserialize<Dictionary<string,object>>(profile);
    var health=(Dictionary<string,object>)spec["health"];
    var server=new TcpListener(IPAddress.Loopback,0);
    server.Start();
    File.WriteAllText("fixture.pid",Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture));
    File.WriteAllText((string)health["url_file"],"http://127.0.0.1:"+((IPEndPoint)server.LocalEndpoint).Port);
    while(true) {
      var signal=File.Exists("signal.txt") ? File.ReadAllText("signal.txt").Trim() : "";
      if(signal=="crash") return 6;
      if(!server.Pending()) {Thread.Sleep(40);continue;}
      using(var client=server.AcceptTcpClient())
      using(var stream=client.GetStream())
      using(var reader=new StreamReader(stream)) {
        var request=reader.ReadLine();
        while(!String.IsNullOrEmpty(reader.ReadLine())) {}
        if(request==null) continue;
        var body="";
        if(request.Contains(" /metrics ")) {
          if(signal=="connected") body="commands_poll_last_successful_timestamp_seconds{} "+DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        } else {
          var details=signal=="auth" ? "\"http_status\":401" : "";
          body="{\"schema_version\":1,\"ready\":true,\"components\":{\"control-plane\":{\"details\":{"+details+
            "}},\"mcp\":{\"details\":{\"tools_list\":{\"tool_names\":[\"search_passive_nodes\",\"bad:payload\"],\"complete\":"+(signal=="connected"?"true":"false")+"}}}}}";
        }
        var reply=Encoding.UTF8.GetBytes("HTTP/1.1 200 OK\r\nContent-Length: "+Encoding.UTF8.GetByteCount(body)+"\r\nConnection: close\r\n\r\n"+body);
        stream.Write(reply,0,reply.Length);
      }
    }
  }
}
