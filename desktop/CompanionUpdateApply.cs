using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace Regexile {
  static class CompanionUpdateApply {
    static readonly HashSet<string> Directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {"ui","pob","engine","tunnel"};
    static readonly HashSet<string> RootFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
      CompanionUpdateFiles.App,CompanionUpdateFiles.Helper,"bridge.cjs","mcp.cjs","THIRD-PARTY-NOTICES.txt",
      "GAME-ASSET-SOURCES.md","MCP-INTEGRATION.txt","WebView2-LICENSE.txt","WebView2Loader.dll","companion-version.json",
      "Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll"
    };
    static readonly Regex Reserved = new Regex(@"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)",RegexOptions.IgnoreCase);
    sealed class Change {
      internal string Name;
      internal bool Directory,BackedUp,Installed;
      internal void Move(string source,string target) {
        if (Directory) System.IO.Directory.Move(source,target); else File.Move(source,target);
      }
    }

    internal static void ValidateAndExtract(string archive,string staging,string hash,Version version) {
      long total=0;
      var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      using (var source=File.OpenRead(archive)) {
        if (source.Length>CompanionUpdateFiles.MaxArchive || CompanionUpdateFiles.Hash(source)!=hash) throw new InvalidDataException();
        source.Position=0;
        using (var zip=new ZipArchive(source,ZipArchiveMode.Read)) {
          if (zip.Entries.Count>10000) throw new InvalidDataException();
          foreach (var entry in zip.Entries) {
            var name=entry.FullName.Replace('\\','/');
            var parts=name.TrimEnd('/').Split('/');
            foreach(var part in parts) {
              if (part.Length==0 || part.EndsWith(".",StringComparison.Ordinal) || part.EndsWith(" ",StringComparison.Ordinal) ||
                  part.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || Reserved.IsMatch(part)) throw new InvalidDataException();
            }
            bool directory=name.EndsWith("/",StringComparison.Ordinal);
            if (!((parts.Length>1 || directory)?Directories.Contains(parts[0]):RootFiles.Contains(parts[0]))) throw new InvalidDataException();
            if (directory) { if (entry.Length!=0) throw new InvalidDataException(); continue; }
            if (!names.Add(name)) throw new InvalidDataException();
            total+=entry.Length;
            if (entry.Length<0 || total>CompanionUpdateFiles.MaxExpanded) throw new InvalidDataException();
            var target=Path.Combine(staging,String.Join(Path.DirectorySeparatorChar.ToString(),parts));
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            using (var input=entry.Open()) using(var output=new FileStream(target,FileMode.CreateNew)) {
              var buffer=new byte[65536];
              long written=0;
              for(int read;(read=input.Read(buffer,0,buffer.Length))!=0;) {
                written+=read;
                if(written>entry.Length) throw new InvalidDataException();
                output.Write(buffer,0,read);
              }
              if(written!=entry.Length) throw new InvalidDataException();
            }
          }
        }
      }
      foreach(var required in new [] {CompanionUpdateFiles.App,CompanionUpdateFiles.Helper,"bridge.cjs","mcp.cjs","ui/index.html",
        "pob/background.exe","pob/regexile-link.lua","companion-version.json","engine/runtime.json","tunnel/tunnel-client-runtime.exe","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll","WebView2Loader.dll"})
        if (!names.Contains(required)) throw new InvalidDataException();
      if (ReadVersion(Path.Combine(staging,CompanionUpdateFiles.App))!=version) throw new InvalidDataException();
    }

    static Version ReadVersion(string executable) {
      var info=FileVersionInfo.GetVersionInfo(executable);
      return new Version(info.FileMajorPart,info.FileMinorPart,info.FileBuildPart);
    }

    static void CheckOwnedTree(string path) {
      CompanionUpdateFiles.CheckAncestors(path);
      if (Directory.Exists(path)) foreach(var child in Directory.EnumerateFileSystemEntries(path)) CheckOwnedTree(child);
    }

    internal static bool Apply(string folder,string archive,string hash,Version version,out bool restart) {
      var transaction=Path.Combine(folder,".regexile-update-"+Guid.NewGuid().ToString("N"));
      var staging=Path.Combine(transaction,"staged");
      var backup=Path.Combine(transaction,"previous");
      var changes=new List<Change>();
      restart=true;
      try {
        CompanionUpdateFiles.CheckAncestors(transaction);
        if (ReadVersion(Path.Combine(folder,CompanionUpdateFiles.App))>=version) throw new InvalidDataException();
        Directory.CreateDirectory(staging);
        Directory.CreateDirectory(backup);
        ValidateAndExtract(archive,staging,hash,version);
        foreach (var dir in Directories) CheckOwnedTree(Path.Combine(folder,dir));
        foreach (var file in RootFiles) CompanionUpdateFiles.CheckAncestors(Path.Combine(folder,file));
        foreach(var entry in Directory.EnumerateFileSystemEntries(staging)) {
          var name=Path.GetFileName(entry);
          var target=Path.Combine(folder,name);
          var change=new Change {Name=name,Directory=Directory.Exists(entry)};
          changes.Add(change);
          if (File.Exists(target) || Directory.Exists(target)) {
            change.Move(target,Path.Combine(backup,name));
            change.BackedUp=true;
          }
          change.Move(entry,target);
          change.Installed=true;
        }
        return true;
      } catch (Exception) {
        for (int index=changes.Count-1;index>=0;index--) {
          var change=changes[index];
          var target=Path.Combine(folder,change.Name);
          try {
            if(change.Installed) change.Move(target,Path.Combine(staging,change.Name));
            if(change.BackedUp) change.Move(Path.Combine(backup,change.Name),target);
          } catch (IOException) { restart=false; } catch (UnauthorizedAccessException) { restart=false; }
        }
        return false;
      } finally {
        if (restart) try {
          if (Directory.Exists(transaction)) { CheckOwnedTree(transaction); Directory.Delete(transaction,true); }
        } catch (IOException) {} catch (UnauthorizedAccessException) {}
      }
    }

    static void UpdateInstalledVersion(string executable,Version version) {
      try {
        using(var key=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RegexileCompanionPreview",true)) {
          if (key!=null && String.Equals(key.GetValue("DisplayIcon") as string,executable,StringComparison.OrdinalIgnoreCase))
            key.SetValue("DisplayVersion",version.ToString(),RegistryValueKind.String);
        }
      } catch (UnauthorizedAccessException) {} catch (System.Security.SecurityException) {}
    }

    [STAThread] public static int Main(string[] args) {
      return Run(args,CompanionUpdateFiles.CacheRoot);
    }

    internal static int Run(string[] args,string cacheRoot) {
      int parent;
      Version version;
      if(args.Length!=5 || !Int32.TryParse(args[0],out parent) || parent<=0 ||
         !Regex.IsMatch(args[3],@"^[a-f0-9]{64}$") || !Version.TryParse(args[4],out version) || version.Build<0) return 1;
      try {
        string folder=CompanionUpdateFiles.Folder(args[1]), archive=Path.GetFullPath(args[2]);
        var download=Directory.GetParent(archive);
        if (Path.GetFileName(archive)!="release.zip" || !Regex.IsMatch(download.Name,@"^[a-f0-9]{32}$") ||
            !String.Equals(download.Parent.FullName,cacheRoot,StringComparison.OrdinalIgnoreCase)) return 1;
        CompanionUpdateFiles.CheckAncestors(archive);
        var executable=Path.Combine(folder,CompanionUpdateFiles.App);
        CompanionUpdateFiles.CheckAncestors(executable);
        if(!File.Exists(executable) || !File.Exists(Path.Combine(folder,"ui","index.html"))) return 1;
        bool restart=false,applied=false;
        using(var single=new Mutex(false,CompanionUpdateFiles.LockName(folder))) {
          bool acquired;
          try { acquired=single.WaitOne(0); } catch(AbandonedMutexException) { acquired=true; }
          if(!acquired) return 1;
          try {
            try { using (var process=Process.GetProcessById(parent)) if(!process.WaitForExit(30000)) return 1; }
            catch (ArgumentException) {} // The original process may have already exited.
            if(CompanionUpdateFiles.OtherInstance(executable,0)) return 1;
            applied=Apply(folder,archive,args[3],version,out restart);
            if (applied) UpdateInstalledVersion(executable,version);
            try {
              File.Delete(archive);
              var receipt=Path.Combine(cacheRoot,CompanionUpdateFiles.InstallationKey(folder)+".result");
              CompanionUpdateFiles.CheckAncestors(receipt);
              File.WriteAllText(receipt, (applied?"ok":"failed")+"\n"+download.Name);
            } catch (IOException) {} catch (UnauthorizedAccessException) {}
          } finally { single.ReleaseMutex(); }
        }
        if (restart) using (Process.Start(new ProcessStartInfo(executable) {WorkingDirectory=folder,UseShellExecute=false})) {}
        return applied?0:1;
      } catch (Exception) { return 1; }
    }
  }
}
