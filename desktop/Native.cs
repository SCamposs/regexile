using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;

namespace Regexile {
  // The global shortcut is disabled until enabled for this session. No polling,
  // key injection, hooks into the game, or reads on a clipboard change.
  sealed class Shortcut : IDisposable {
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint flags, uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
    [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr h);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint type);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
    [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr h);
    const int id=0x5258, WM_HOTKEY=0x0312;
    const uint NoRepeat=0x4000, UnicodeText=13;
    readonly HwndSource source;
    readonly Action<string> receive;
    readonly Func<bool> ready;
    bool enabled;

    public Shortcut(Window window, Func<bool> ready, Action<string> receive) {
      source=HwndSource.FromHwnd(new WindowInteropHelper(window).Handle);
      this.ready=ready;
      this.receive=receive;
      source.AddHook(Dispatch);
    }
    public bool Select(int index) {
      if(enabled) UnregisterHotKey(source.Handle,id);
      enabled=false;
      if(index<1) return true;
      enabled=RegisterHotKey(source.Handle,id,NoRepeat|(index==3?6u:5u),
        index==1?'C':index==2?'I':'J');
      return enabled;
    }
    IntPtr Dispatch(IntPtr hwnd,int msg,IntPtr key,IntPtr data,ref bool handled) {
      if(msg==WM_HOTKEY && enabled && key.ToInt32()==id) {
        handled=true;
        if(ready()) receive(ReadOnce(hwnd));
      }
      return IntPtr.Zero;
    }
    static string ReadOnce(IntPtr hwnd) {
      if(!OpenClipboard(hwnd)) return null;
      try {
        IntPtr handle=GetClipboardData(UnicodeText);
        if(handle==IntPtr.Zero) return null;
        ulong bytes=GlobalSize(handle).ToUInt64();
        if(bytes<2 || bytes>32768) return null;
        IntPtr ptr=GlobalLock(handle);
        if(ptr==IntPtr.Zero) return null;
        try {
          string value=Marshal.PtrToStringUni(ptr,(int)bytes/2);
          int end=value.IndexOf('\0');
          return end<1 || end>8192 ? null : value.Substring(0,end);
        } finally { GlobalUnlock(handle); }
      } finally { CloseClipboard(); }
    }
    public void Dispose() {
      Select(0);
      source.RemoveHook(Dispatch);
    }
  }

  sealed class Bridge {
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint exitCode);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    IntPtr calculation;
    public static Stream Resource(string name) {
      return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }
    static readonly string folder=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string root=Path.GetFullPath(Path.Combine(folder,@"..\.."));
    Process current;
    public void Cancel() {
      // Only a calculation is grouped. Browsers opened for authorization must
      // never be included in a job terminated by the Companion.
      if(calculation!=IntPtr.Zero) TerminateJobObject(calculation,1);
      var child=current;
      try { if(child!=null && !child.HasExited) child.Kill(); }
      catch (InvalidOperationException) {}
      catch (System.ComponentModel.Win32Exception) {}
    }

    public async Task<Reply> Call(object request, int seconds, bool useApi=false, bool calculate=false) {
      var json=new JavaScriptSerializer { MaxJsonLength=12*1024*1024 };
      string node;
      using(var reader=new StreamReader(Resource("Runtime"))) node=reader.ReadToEnd();
      var start=new ProcessStartInfo(node,"\""+Path.Combine(folder,"bridge.cjs")+"\"") {
        CreateNoWindow=true, UseShellExecute=false, WorkingDirectory=root,
        RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true,
        StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8
      };
      // No environment file, workspace credential, command shell or data in argv.
      start.EnvironmentVariables.Clear();
      var keys=new[]{"SystemRoot","WINDIR","USERPROFILE","LOCALAPPDATA","APPDATA","TEMP","TMP","PATH",
          "REGEXILE_ENGINE","REGEXILE_ENGINE_TIMEOUT_MS"};
      if(useApi) keys=System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Concat(keys,new[]{"OPENAI_API_KEY","REGEXILE_OPENAI_MODEL"}));
      foreach(var key in keys) {
        var v=Environment.GetEnvironmentVariable(key);
        if(!String.IsNullOrEmpty(v)) start.EnvironmentVariables[key]=v;
      }
      using(var child=new Process { StartInfo=start }) {
        child.Start();
        current=child;
        try {
          if(calculate) {
            calculation=CreateJobObject(IntPtr.Zero,null);
            if(calculation==IntPtr.Zero || !AssignProcessToJobObject(calculation,child.Handle))
              throw new InvalidOperationException("Calculation job unavailable.");
          }
          var output=child.StandardOutput.ReadToEndAsync();
          var errors=child.StandardError.ReadToEndAsync();
          byte[] data=Encoding.UTF8.GetBytes(json.Serialize(request));
          var write=child.StandardInput.BaseStream.WriteAsync(data,0,data.Length);
          var deadline=Task.Delay(TimeSpan.FromSeconds(seconds));
          if(await Task.WhenAny(write,deadline)!=write) throw new TimeoutException();
          await write;
          child.StandardInput.Close();
          if(await Task.WhenAny(output,deadline)!=output) throw new TimeoutException();
          var result=await output;
          await errors;
          if(result.Length==0 || result.Length>json.MaxJsonLength) throw new InvalidDataException();
          return json.Deserialize<Reply>(result);
        } finally {
          Cancel();
          if(calculation!=IntPtr.Zero) { CloseHandle(calculation); calculation=IntPtr.Zero; }
          current=null;
        }
      }
    }
  }
}
