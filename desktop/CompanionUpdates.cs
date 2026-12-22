using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Threading;
using Microsoft.Win32;

namespace Regexile {
  sealed class CompanionUpdates : IDisposable {
    const string Repository = "SCamposs/regexile";
    const string Settings = @"Software\Regexile\Companion";
    const string PeriodicSetting = "PeriodicVersionChecks";
    static readonly Uri Feed = new Uri("https://api.github.com/repos/"+Repository+"/releases?per_page=50");
    static readonly Regex Tag = new Regex(@"^companion-v([0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5})$");
    static readonly Regex Digest = new Regex(@"^sha256:[a-f0-9]{64}$");
    readonly string folder;
    readonly Version version = Assembly.GetExecutingAssembly().GetName().Version;
    readonly Version current;
    readonly Action<object> changed;
    readonly CancellationToken shutdown;
    readonly DispatcherTimer timer = new DispatcherTimer { Interval = TimeSpan.FromHours(1) };
    readonly HttpClient http;
    bool started, disposed, justUpdated, periodic = true;
    string phase="idle", error, result;
    DateTime? lastChecked;
    int progress;
    Candidate available;

    internal sealed class Candidate {
      internal Version Version;
      internal Uri Url;
      internal long Size;
      internal string Hash;
      internal string[] Highlights;
    }

    internal CompanionUpdates(string folder,Action<object> changed,CancellationToken shutdown) {
      this.folder=CompanionUpdateFiles.Folder(folder);
      this.changed=changed;
      this.shutdown=shutdown;
      current=new Version(version.Major,version.Minor,version.Build);
      ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
      http=new HttpClient(new HttpClientHandler {AllowAutoRedirect=false,UseCookies=false,UseDefaultCredentials=false});
      http.DefaultRequestHeaders.UserAgent.ParseAdd("Regexile-Companion/"+current);
      try {
        using (var key=Registry.CurrentUser.OpenSubKey(Settings)) periodic=key==null || !Equals(key.GetValue(PeriodicSetting),0);
        ReadOutcome(false);
      } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (System.Security.SecurityException) {}
      timer.Tick += async (_,e)=>await Check(false);
    }

    internal bool Installing { get { return phase=="downloading" || phase=="restarting"; } }
    internal object View() {
      return new {version=current.ToString(),available=available==null?null:available.Version.ToString(),justUpdated,
        highlights=available==null?new string[0]:available.Highlights,
        phase,periodic,progress,error,result,lastChecked=lastChecked.HasValue?lastChecked.Value.ToString("o"):null};
    }
    void Notify() { if (!disposed) changed(View()); }
    internal void Start() {
      if (started || disposed) return;
      started=true;
      if (periodic) timer.Start();
      StartCheck();
    }
    async void StartCheck() {
      await Check(false);
      ReadOutcome(true);
    }

    void ReadOutcome(bool clean) {
      try {
        var receipt=CompanionUpdateFiles.ResultFile(folder);
        CompanionUpdateFiles.CheckAncestors(receipt);
        if (!File.Exists(receipt) || new FileInfo(receipt).Length>64) return;
        var lines=File.ReadAllLines(receipt);
        if (lines.Length!=2 || !Regex.IsMatch(lines[1],@"^[a-f0-9]{32}$")) return;
        justUpdated=lines[0]=="ok";
        result=justUpdated ? "Companion atualizado." : "Não foi possível aplicar a atualização. Tente novamente.";
        if (!clean) return;
        var staging=Path.Combine(CompanionUpdateFiles.CacheRoot,lines[1]);
        CompanionUpdateFiles.CheckAncestors(staging);
        File.Delete(Path.Combine(staging,CompanionUpdateFiles.Helper));
        if(Directory.Exists(staging)) Directory.Delete(staging);
        File.Delete(receipt);
      } catch (IOException) {} catch (UnauthorizedAccessException) {}
    }

    internal object SetPeriodic(bool enabled) {
      using (var key=Registry.CurrentUser.CreateSubKey(Settings)) key.SetValue(PeriodicSetting,enabled?1:0,RegistryValueKind.DWord);
      periodic=enabled;
      if (periodic && started) timer.Start(); else timer.Stop();
      Notify();
      return View();
    }

    internal static Candidate Select(string json,Version current) {
      var releases=new JavaScriptSerializer { MaxJsonLength=2*1024*1024,RecursionLimit=18 }.DeserializeObject(json) as object[];
      if (releases==null) throw new InvalidDataException();
      Candidate latest=null;
      foreach(var value in releases) {
        var release=value as Dictionary<string,object>;
        if (release==null || !Equals(Field(release,"draft"),false) || !Equals(Field(release,"prerelease"),false)) continue;
        var match=Tag.Match(Field(release,"tag_name") as string ?? "");
        Version target;
        if (!match.Success || !Version.TryParse(match.Groups[1].Value,out target) || target<=current ||
            (latest!=null && target<=latest.Version) || target.ToString()!=match.Groups[1].Value) continue;
        var assetName="Regexile-Companion-v"+target+"-windows-x64.zip";
        var assets=Field(release,"assets") as object[];
        if (assets==null) continue;
        foreach(var entry in assets) {
          var asset=entry as Dictionary<string,object>;
          if (asset==null || !Equals(Field(asset,"name"),assetName) || !Equals(Field(asset,"state"),"uploaded")) continue;
          var digest=Field(asset,"digest") as string ?? "";
          var length=Field(asset,"size");
          long size=length is int ? (int)length : length is long ? (long)length : 0;
          if (!Digest.IsMatch(digest) || size<=0 || size>CompanionUpdateFiles.MaxArchive) continue;
          latest=new Candidate {Version=target,Size=size,Hash=digest.Substring(7),Highlights=ReadHighlights(Field(release,"body") as string),
            Url=new Uri("https://github.com/"+Repository+"/releases/download/"+match.Value+"/"+assetName)};
          break;
        }
      }
      return latest;
    }
    internal static string[] ReadHighlights(string body) {
      if (String.IsNullOrWhiteSpace(body)) return new string[0];
      var items=new List<string>();
      var fallback=new List<string>();
      bool inSection=false, hasSection=false, inFence=false;
      foreach(var raw in body.Substring(0,Math.Min(body.Length,32768)).Split('\n')) {
        var line=raw.Trim();
        if (line.StartsWith("```",StringComparison.Ordinal) || line.StartsWith("~~~",StringComparison.Ordinal)) {
          inFence=!inFence;
          continue;
        }
        if(inFence) continue;
        if(line.StartsWith("#",StringComparison.Ordinal)) {
          if(inSection) break;
          inSection=String.Equals(line.TrimStart('#').Trim(),"Novidades",StringComparison.OrdinalIgnoreCase);
          hasSection=hasSection||inSection;
        }
        if(!line.StartsWith("- ",StringComparison.Ordinal) && !line.StartsWith("* ",StringComparison.Ordinal)) continue;
        var text=line.Substring(2).Replace("**","").Replace("`","").Trim();
        if(text.Length==0 || text.StartsWith("<",StringComparison.Ordinal) || text.StartsWith("![",StringComparison.Ordinal)) continue;
        var list=inSection?items:fallback;
        if(list.Count<6) list.Add(text.Length>280?text.Substring(0,279)+"…":text);
      }
      return (hasSection?items:fallback).ToArray();
    }
    static object Field(Dictionary<string,object> value,string key) {
      object field;
      return value.TryGetValue(key,out field)?field:null;
    }

    internal async Task<object> Check(bool manual) {
      if (disposed || phase=="checking" || Installing) return View();
      phase="checking";
      error=null;
      Notify();
      try {
        using (var cancel=CancellationTokenSource.CreateLinkedTokenSource(shutdown)) {
          cancel.CancelAfter(TimeSpan.FromSeconds(20));
          using (var response=await http.GetAsync(Feed,HttpCompletionOption.ResponseHeadersRead,cancel.Token)) {
            if (response.StatusCode==HttpStatusCode.NotFound) throw new IOException("O canal público de atualizações ainda não está disponível.");
            if (!response.IsSuccessStatusCode) throw new IOException("Não foi possível consultar as atualizações no GitHub.");
            using (var stream=await response.Content.ReadAsStreamAsync()) using (var metadata=new MemoryStream()) {
              await CopyBounded(stream,metadata,2*1024*1024,null,cancel.Token);
              available=Select(System.Text.Encoding.UTF8.GetString(metadata.ToArray()),current);
            }
          }
        }
        lastChecked=DateTime.UtcNow;
        phase=available==null?"up_to_date":"available";
      } catch (Exception failure) {
        phase=available==null?"idle":"available";
        if (manual && !shutdown.IsCancellationRequested) error=failure is IOException ? failure.Message :
          "Não foi possível verificar atualizações. Tente novamente.";
      }
      Notify();
      return View();
    }

    internal async Task<object> Install(string requested,Func<bool> canRestart,Action restart) {
      if (available==null || requested!=available.Version.ToString() || phase!="available" || disposed) return View();
      if (!canRestart()) { error="Aguarde a operação atual antes de atualizar."; Notify(); return View(); }
      var candidate=available;
      var directory=Path.Combine(CompanionUpdateFiles.CacheRoot,Guid.NewGuid().ToString("N"));
      string archive=Path.Combine(directory,"release.zip"), helper=Path.Combine(directory,CompanionUpdateFiles.Helper);
      bool handedOff=false;
      phase="downloading";
      progress=0;
      error=null;
      Notify();
      try {
        var exe=Path.Combine(folder,CompanionUpdateFiles.App);
        using (var parent=Process.GetCurrentProcess()) {
          if (CompanionUpdateFiles.OtherInstance(exe,parent.Id)) throw new IOException("Feche a outra janela desta instalação antes de atualizar.");
          CompanionUpdateFiles.CheckAncestors(directory);
          Directory.CreateDirectory(directory);
          using (var cancel=CancellationTokenSource.CreateLinkedTokenSource(shutdown)) {
            cancel.CancelAfter(TimeSpan.FromSeconds(150));
            using (var response=await GetArchive(candidate.Url,cancel.Token)) {
              if (response.Content.Headers.ContentLength.HasValue && response.Content.Headers.ContentLength.Value!=candidate.Size)
                throw new InvalidDataException();
              using(var source=await response.Content.ReadAsStreamAsync())
              using(var destination=new FileStream(archive,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,true)) {
                long downloaded=await CopyBounded(source,destination,candidate.Size,bytes=>{
                  int next=(int)(bytes*100/candidate.Size);
                  if (next!=progress) { progress=next; Notify(); }
                },cancel.Token);
                destination.Position=0;
                if (downloaded!=candidate.Size || await Task.Run(()=>CompanionUpdateFiles.Hash(destination))!=candidate.Hash)
                  throw new InvalidDataException();
              }
            }
          }
          if (shutdown.IsCancellationRequested) return View();
          if (!canRestart()) throw new IOException("Aguarde a operação atual antes de reiniciar.");
          File.Copy(Path.Combine(folder,CompanionUpdateFiles.Helper),helper);
          var args=String.Join(" ",ParentArguments(parent.Id,folder,archive,candidate));
          using (var child=Process.Start(new ProcessStartInfo(helper,args) {WorkingDirectory=directory,UseShellExecute=false,CreateNoWindow=true})) {
            if (child==null) throw new IOException();
          }
          handedOff=true;
        }
        phase="restarting";
        Notify();
        restart();
      } catch (Exception failure) {
        phase="available";
        error=failure is InvalidDataException ? "O arquivo da atualização não passou na verificação." :
          failure is IOException && !String.IsNullOrEmpty(failure.Message) ? failure.Message : "Não foi possível baixar a atualização. Tente novamente.";
        Notify();
      } finally {
        if (!handedOff) {
          try { File.Delete(archive); File.Delete(helper); if(Directory.Exists(directory))Directory.Delete(directory); }
          catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
      }
      return View();
    }
    static IEnumerable<string> ParentArguments(int id,string folder,string archive,Candidate candidate) {
      return new [] {id.ToString(),CompanionUpdateFiles.Argument(folder),CompanionUpdateFiles.Argument(archive),candidate.Hash,candidate.Version.ToString()};
    }
    async Task<HttpResponseMessage> GetArchive(Uri address,CancellationToken token) {
      for (int count=0;count<4;count++) {
        if (address.Scheme!=Uri.UriSchemeHttps || !address.IsDefaultPort || address.UserInfo!="" ||
            (address.Host!="github.com" && address.Host!="release-assets.githubusercontent.com" && address.Host!="objects.githubusercontent.com"))
          throw new InvalidDataException();
        var response=await http.GetAsync(address,HttpCompletionOption.ResponseHeadersRead,token);
        if (response.IsSuccessStatusCode) return response;
        var next=response.Headers.Location;
        var status=(int)response.StatusCode;
        response.Dispose();
        if (status<300 || status>=400 || next==null) throw new HttpRequestException();
        address=new Uri(address,next);
      }
      throw new HttpRequestException();
    }
    static async Task<long> CopyBounded(Stream source,Stream destination,long limit,Action<long> progress,CancellationToken token) {
      long total=0;
      var buffer=new byte[65536];
      for (int read;(read=await source.ReadAsync(buffer,0,buffer.Length,token))!=0;) {
        total+=read;
        if (total>limit) throw new InvalidDataException();
        await destination.WriteAsync(buffer,0,read,token);
        if (progress!=null) progress(total);
      }
      return total;
    }
    public void Dispose() { disposed=true; timer.Stop(); http.Dispose(); }
  }
}
