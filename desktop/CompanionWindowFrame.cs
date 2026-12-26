using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Shell;

namespace Regexile {
  static class CompanionWindowFrame {
    internal const int MinimumWidth = 440;
    internal const int MinimumHeight = 480;
    const int GetMinMaxInfo = 0x0024;
    const int NcCalcSize = 0x0083;
    const int CornerPreference = 33;
    const int BorderColor = 34;
    const int ImmersiveDarkMode = 20;
    const uint Round = 2;
    const uint NoBorder = 0xfffffffe;
    const uint NearestMonitor = 2;

    internal static void Attach(Window window,FrameworkElement content) {
      window.MinWidth=MinimumWidth;
      window.MinHeight=MinimumHeight;
      var systemBorder=SystemParameters.WindowResizeBorderThickness;
      var resizeBorder=new Thickness(Math.Max(6,systemBorder.Left),Math.Max(6,systemBorder.Top),
        Math.Max(6,systemBorder.Right),Math.Max(6,systemBorder.Bottom));
      var chrome=new WindowChrome {
        CaptionHeight = 0,
        ResizeBorderThickness = resizeBorder,
        // Keep DWM in charge of the outer geometry. Zero makes WPF use a Win32 region.
        GlassFrameThickness = new Thickness(0,0,0,1),
        UseAeroCaptionButtons = false
      };
      // WebView2 owns a child HWND that receives the mouse inside its layout slot.
      // Reserve the same strip as WindowChrome so the parent HWND receives edge hits.
      var frame=new Border { Child=content,Padding=resizeBorder };
      window.Content=frame;
      window.StateChanged+=(_,e)=>{
        var border=window.WindowState==WindowState.Maximized ? new Thickness(0) : resizeBorder;
        frame.Padding=border;
        chrome.ResizeBorderThickness=border;
      };
      WindowChrome.SetWindowChrome(window,chrome);
      // HwndSource invokes its most recently registered hook first.
      window.SourceInitialized += (_,e) => {
        var source = (HwndSource)PresentationSource.FromVisual(window);
        source.AddHook(FitMaximizedWindow);
        uint corners = Round, border = NoBorder;
        DwmSetWindowAttribute(source.Handle,CornerPreference,ref corners,sizeof(uint));
        DwmSetWindowAttribute(source.Handle,BorderColor,ref border,sizeof(uint));
      };
    }

    internal static void UseDarkCaption(Window window) {
      window.SourceInitialized+=(_,e)=>{
        uint enabled=1;
        DwmSetWindowAttribute(new WindowInteropHelper(window).Handle,ImmersiveDarkMode,ref enabled,sizeof(uint));
      };
    }

    static IntPtr FitMaximizedWindow(IntPtr window,int message,IntPtr wParam,IntPtr lParam,ref bool handled) {
      if (message==GetMinMaxInfo) {
        // A borderless window can cover the taskbar even if its client is clipped.
        // Constrain the outer HWND too, leaving WPF's resize tracking limits intact.
        var screen=new MonitorInfo { Size=Marshal.SizeOf(typeof(MonitorInfo)) };
        if (GetMonitorInfo(MonitorFromWindow(window,NearestMonitor),ref screen)) {
          var limits=(MinMaxInfo)Marshal.PtrToStructure(lParam,typeof(MinMaxInfo));
          limits.SetWorkArea(screen.Monitor,screen.Work);
          Marshal.StructureToPtr(limits,lParam,false);
        }
        return IntPtr.Zero;
      }
      if (message!=NcCalcSize || !IsZoomed(window)) return IntPtr.Zero;
      // Both forms of WM_NCCALCSIZE begin with the proposed client rectangle.
      var bounds = (Rect)Marshal.PtrToStructure(lParam,typeof(Rect));
      var monitor = MonitorFromRect(ref bounds,NearestMonitor);
      var info = new MonitorInfo { Size=Marshal.SizeOf(typeof(MonitorInfo)) };
      Rect fit;
      if (monitor==IntPtr.Zero || !GetMonitorInfo(monitor,ref info) || !TryIntersect(bounds,info.Work,out fit))
        return IntPtr.Zero;
      Marshal.StructureToPtr(fit,lParam,false);
      handled=true;
      return IntPtr.Zero;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct MinMaxInfo {
      public int ReservedX, ReservedY, MaxWidth, MaxHeight, MaxX, MaxY;
      public int MinTrackWidth, MinTrackHeight, MaxTrackWidth, MaxTrackHeight;

      internal void SetWorkArea(Rect monitor,Rect work) {
        MaxX=work.Left-monitor.Left;
        MaxY=work.Top-monitor.Top;
        MaxWidth=work.Right-work.Left;
        MaxHeight=work.Bottom-work.Top;
      }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct Rect {
      public int Left, Top, Right, Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo {
      public int Size;
      public Rect Monitor, Work;
      public uint Flags;
    }

    internal static bool TryIntersect(Rect bounds,Rect work,out Rect fit) {
      fit = new Rect {
        Left=Math.Max(bounds.Left,work.Left), Top=Math.Max(bounds.Top,work.Top),
        Right=Math.Min(bounds.Right,work.Right), Bottom=Math.Min(bounds.Bottom,work.Bottom)
      };
      return fit.Right>fit.Left && fit.Bottom>fit.Top;
    }

    // Keep screen coordinates in physical pixels but restore the client size
    // in logical units if the desktop scale has changed since the last run.
    internal static Rect Fit(Rect saved,Rect work,double scale,double oldScale) {
      int width=Math.Min(work.Right-work.Left,(int)Math.Round(
        Math.Max(MinimumWidth,(saved.Right-saved.Left)/oldScale)*scale));
      int height=Math.Min(work.Bottom-work.Top,(int)Math.Round(
        Math.Max(MinimumHeight,(saved.Bottom-saved.Top)/oldScale)*scale));
      int x=Math.Max(work.Left,Math.Min(saved.Left,work.Right-width));
      int y=Math.Max(work.Top,Math.Min(saved.Top,work.Bottom-height));
      return new Rect {Left=x,Top=y,Right=x+width,Bottom=y+height};
    }

    internal sealed class Session {
      readonly Window window;
      readonly string file;
      IntPtr handle;
      Rect normal;
      int normalDpi;
      bool maximized,changing;

      internal Session(Window window,string file) {
        this.window=window;
        this.file=file;
        Load();
        if(normalDpi>0) window.WindowStartupLocation=WindowStartupLocation.Manual;
        window.SourceInitialized+=(_,e)=>{
          handle=new WindowInteropHelper(window).Handle;
          if(normalDpi>0) {
            changing=true;
            try {
              Apply(normal,normalDpi);
              if(maximized) window.WindowState=WindowState.Maximized;
            } finally { changing=false; }
          }
          Track();
        };
        window.LocationChanged+=(_,e)=>Track();
        window.SizeChanged+=(_,e)=>Track();
        window.StateChanged+=(_,e)=>Track();
      }
      int Dpi() {
        return (int)Math.Round(96*HwndSource.FromHwnd(handle).CompositionTarget.TransformToDevice.M11);
      }
      void Track() {
        if(changing || handle==IntPtr.Zero || window.WindowState==WindowState.Minimized || IsIconic(handle)) return;
        bool zoom=window.WindowState==WindowState.Maximized || IsZoomed(handle);
        maximized=zoom;
        Rect rect;
        if(zoom || !GetWindowRect(handle,out rect) || rect.Right<=rect.Left || rect.Bottom<=rect.Top) return;
        normal=rect;
        normalDpi=Dpi();
      }
      void Apply(Rect rect,int dpi) {
        var work=new MonitorInfo {Size=Marshal.SizeOf(typeof(MonitorInfo))};
        if(!GetMonitorInfo(MonitorFromRect(ref rect,NearestMonitor),ref work)) return;
        var target=Fit(rect,work.Work,Dpi()/96.0,dpi/96.0);
        SetWindowPos(handle,IntPtr.Zero,target.Left,target.Top,target.Right-target.Left,target.Bottom-target.Top,
          0x0004|0x0010); // No Z-order or activation changes.
      }
      // A corrupt preference must never block startup or prevent closing.
      void Load() {
        try {
          var info=new FileInfo(file);
          if(!info.Exists || info.Length>256) return;
          var values=File.ReadAllText(file).Split(',');
          if(values.Length!=6) return;
          int[] n=new int[6];
          for(int i=0;i<n.Length;i++)
            if(!Int32.TryParse(values[i],out n[i]) || n[i]<-100000 || n[i]>100000) return;
          if(n[2]<=n[0] || n[3]<=n[1] || n[4]<48 || n[4]>768) return;
          normal=new Rect {Left=n[0],Top=n[1],Right=n[2],Bottom=n[3]};
          normalDpi=n[4]; maximized=n[5]==1;
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
      }
      internal void Save() {
        Track();
        if(normalDpi==0) return;
        try {
          Directory.CreateDirectory(Path.GetDirectoryName(file));
          File.WriteAllText(file,String.Join(",",new[]{normal.Left,normal.Top,normal.Right,normal.Bottom,normalDpi,maximized?1:0}));
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
      }
    }

    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window,out Rect rect);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int width,int height,uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref Rect bounds,uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref uint value,int size);
  }
}
