using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Threading;

namespace Regexile {
  static class UpdateRuntimeTest {
    static void Require(bool condition,string message) { if(!condition) throw new Exception(message); }

    public static int Main(string[] args) {
      var work=args[0];
      var payload=args[1];
      var digest=new string('a',64);
      Func<string,bool,string,string> release=(tagVersion,preview,checksum)=>
        "{\"tag_name\":\"companion-v"+tagVersion+"\",\"draft\":false,\"prerelease\":"+(preview?"true":"false")+
        ",\"assets\":[{\"name\":\"Regexile-Companion-v"+tagVersion+"-windows-x64.zip\",\"state\":\"uploaded\",\"size\":2048,\"digest\":\"sha256:"+checksum+
        "\",\"browser_download_url\":\"https://untrusted.invalid/other.zip\"}]}";
      var latest=CompanionUpdates.Select("["+release("9.0.0",true,digest)+","+release("2.0.0",false,"bad")+","+
        release("1.9.0",false,digest)+","+release("1.10.0",false,digest)+"]",new Version(1,3,0));
      Require(latest!=null && latest.Version==new Version(1,10,0),"Only verified stable releases should win by version.");
      Require(latest.Url.Host=="github.com"&&latest.Url.AbsolutePath.StartsWith("/SCamposs/regexile/"),"Asset location must be pinned.");
      Require(CompanionUpdates.Select("["+release("1.3.0",false,digest)+"]",new Version(1,3,0))==null,"Do not offer an installed or older release.");
      var notes=CompanionUpdates.ReadHighlights("- Old bullets\n## Novidades\n- **Atualiza** o `app`.\n```\n- Blocked\n```\n- Próxima mudança\n## Instalação\n- Fora das notas");
      Require(notes.Length==2 && notes[0]=="Atualiza o app."&&notes[1]=="Próxima mudança","Keep only release highlights outside code fences.");
      Require(CompanionUpdates.ReadHighlights("Resumo\n- Novidade sem cabeçalho").Length==1,"Allow older release notes without the heading.");

      var zip=Path.Combine(work,"release.zip");
      ZipFile.CreateFromDirectory(payload,zip);
      var app=Path.Combine(work,"installed");
      Directory.CreateDirectory(Path.Combine(app,"ui"));
      File.WriteAllText(Path.Combine(app,"ui","index.html"),"previous");
      File.WriteAllText(Path.Combine(app,"ui","obsolete.js"),"previous renderer");
      File.WriteAllText(Path.Combine(app,"keep.txt"),"user file");
      File.WriteAllText(Path.Combine(app,"mcp.cjs"),"previous mcp");
      File.Copy(typeof(UpdateRuntimeTest).Assembly.Location,Path.Combine(app,CompanionUpdateFiles.App));
      var info=FileVersionInfo.GetVersionInfo(Path.Combine(payload,CompanionUpdateFiles.App));
      var version=new Version(info.FileMajorPart,info.FileMinorPart,info.FileBuildPart);
      string hash;
      using(var input=File.OpenRead(zip)) hash=CompanionUpdateFiles.Hash(input);
      bool restart;
      if(args.Length>3) {
        var upgrade=Path.Combine(work,"previous-release");
        ZipFile.ExtractToDirectory(args[3],upgrade);
        Require(CompanionUpdateApply.Apply(upgrade,zip,hash,version,out restart)&&restart,"Previous release upgrade failed.");
        foreach(var file in Directory.EnumerateFiles(payload,"*",SearchOption.AllDirectories)) {
          var relative=file.Substring(payload.Length+1);
          using(var expected=File.OpenRead(file))
          using(var actual=File.OpenRead(Path.Combine(upgrade,relative)))
            Require(CompanionUpdateFiles.Hash(expected)==CompanionUpdateFiles.Hash(actual),"Upgrade mismatch: "+relative);
        }
        Console.WriteLine("Previous release upgraded and every packaged file verified.");
      }
      Require(!CompanionUpdateApply.Apply(app,zip,digest,version,out restart)&&restart,"Unexpected archive must leave the current app runnable.");
      Require(File.ReadAllText(Path.Combine(app,"ui","index.html"))=="previous","Digest failure must leave the old UI in place.");
      using(var locked=new FileStream(Path.Combine(app,"mcp.cjs"),FileMode.Open,FileAccess.Read,FileShare.None))
        Require(!CompanionUpdateApply.Apply(app,zip,hash,version,out restart)&&restart,"Locked file must cause rollback.");
      Require(File.ReadAllText(Path.Combine(app,"ui","index.html"))=="previous", "Rollback must restore installed directories.");
      Require(File.ReadAllText(Path.Combine(app,"mcp.cjs"))=="previous mcp", "Rollback must restore installed files.");
      Require(CompanionUpdateApply.Apply(app,zip,hash,version,out restart)&&restart,"Validated update must be applied in place.");
      Require(!File.Exists(Path.Combine(app,"ui","obsolete.js")),"Do not retain artifacts from earlier versions in managed directories.");
      Require(File.ReadAllText(Path.Combine(app,"keep.txt"))=="user file","Preserve unrelated files beside the portable app.");
      Require(File.ReadAllText(Path.Combine(app,"mcp.cjs"))==File.ReadAllText(Path.Combine(payload,"mcp.cjs")),"Replace the actual installed MCP file.");

      var incomplete=Path.Combine(work,"missing-bridge.zip");
      File.Copy(zip,incomplete);
      using(var archive=ZipFile.Open(incomplete,ZipArchiveMode.Update))
        foreach(var entry in archive.Entries)
          if(entry.FullName.Replace('\\','/')=="pob/regexile-link.lua") { entry.Delete(); break; }
      using(var input=File.OpenRead(incomplete)) hash=CompanionUpdateFiles.Hash(input);
      try { CompanionUpdateApply.ValidateAndExtract(incomplete,Path.Combine(work,"incomplete"),hash,version); throw new Exception("Missing bridge was accepted."); }
      catch(InvalidDataException) {}

      var badPath=Path.Combine(work,"traversal.zip");
      using(var output=File.Create(badPath)) using(var archive=new ZipArchive(output,ZipArchiveMode.Create))
        using(var writer=new StreamWriter(archive.CreateEntry("ui/../../escape.txt").Open())) writer.Write("escape");
      using(var input=File.OpenRead(badPath)) hash=CompanionUpdateFiles.Hash(input);
      try { CompanionUpdateApply.ValidateAndExtract(badPath,Path.Combine(work,"extract"),hash,version); throw new Exception("Traversal was accepted."); }
      catch(InvalidDataException) {}
      Require(!File.Exists(Path.Combine(work,"escape.txt")),"Unsafe ZIP paths must not escape staging.");

      var updates=Path.Combine(work,"updates");
      var download=Path.Combine(updates,Guid.NewGuid().ToString("N"));
      Directory.CreateDirectory(download);
      var ready=Path.Combine(download,"release.zip");
      File.Copy(zip,ready);
      using(var file=File.Open(ready,FileMode.Open,FileAccess.ReadWrite)) using(var archive=new ZipArchive(file,ZipArchiveMode.Update)) {
        archive.GetEntry(CompanionUpdateFiles.App).Delete();
        archive.CreateEntryFromFile(args[2],CompanionUpdateFiles.App);
      }
      using(var input=File.OpenRead(ready)) hash=CompanionUpdateFiles.Hash(input);
      var restarted=Path.Combine(work,"restart");
      Directory.CreateDirectory(Path.Combine(restarted,"ui"));
      File.WriteAllText(Path.Combine(restarted,"ui","index.html"),"previous");
      File.Copy(typeof(UpdateRuntimeTest).Assembly.Location,Path.Combine(restarted,CompanionUpdateFiles.App));
      using(var parent=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"ping.exe"),"-n 2 127.0.0.1") {
        UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true
      })) {
        Require(CompanionUpdateApply.Run(new [] {parent.Id.ToString(),restarted,ready,hash,version.ToString()},updates)==0,
          "Updater must wait for the original process, replace it and relaunch it.");
      }
      var marker=Path.Combine(restarted,"restarted.txt");
      for(var attempt=0;attempt<100&&!File.Exists(marker);attempt++) Thread.Sleep(50);
      Require(File.Exists(marker),"The updated executable must be launched in its own directory.");
      Console.WriteLine("Companion updates: release selection, checksums, archive validation, rollback and silent restart.");
      return 0;
    }
  }
}
