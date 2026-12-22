using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace Regexile {
  static class CompanionUpdateFiles {
    internal const string App = "Regexile Companion.exe";
    internal const string Helper = "Companion Update.exe";
    internal const long MaxArchive = 128L * 1024 * 1024;
    internal const long MaxExpanded = 512L * 1024 * 1024;

    internal static string Hash(Stream source) {
      using (var sha=SHA256.Create()) return Hex(sha.ComputeHash(source));
    }
    static string Hex(byte[] bytes) { return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant(); }
    internal static string InstallationKey(string folder) {
      using (var sha=SHA256.Create()) return Hex(sha.ComputeHash(Encoding.UTF8.GetBytes(folder.ToUpperInvariant())));
    }
    internal static string Folder(string path) {
      if (!Path.IsPathRooted(path) || path.StartsWith(@"\\",StringComparison.Ordinal)) throw new IOException();
      var full=Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar);
      if (full.Length<=Path.GetPathRoot(path).Length) throw new IOException();
      return full;
    }
    internal static void CheckAncestors(string path) {
      for(string current=path; current!=null; current=Path.GetDirectoryName(current)) {
        try {
          if ((File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0) throw new IOException();
        } catch (FileNotFoundException) {} catch (DirectoryNotFoundException) {}
      }
    }
    internal static string CacheRoot {
      get { return Folder(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Regexile","Updates")); }
    }
    internal static string ResultFile(string folder) { return Path.Combine(CacheRoot,InstallationKey(folder)+".result"); }
    internal static string LockName(string folder) { return @"Local\Regexile-Update-"+InstallationKey(folder); }

    internal static bool OtherInstance(string executable,int exceptPid) {
      foreach (var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(executable))) using (process) {
        if (process.Id==exceptPid) continue;
        try { if (String.Equals(process.MainModule.FileName,executable,StringComparison.OrdinalIgnoreCase)) return true; }
        catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) { return true; }
      }
      return false;
    }
    internal static string Argument(string value) {
      // Arguments here are normalized file paths or restricted identifiers.
      if (value.IndexOf('"')>=0 || value.EndsWith("\\",StringComparison.Ordinal)) throw new IOException();
      return "\""+value+"\"";
    }
  }
}
