using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Shell;

namespace Regexile {
  static class CompanionWindowFrame {
    internal const int MinimumWidth = 440;
    internal const int MinimumHeight = 480;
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
        source.AddHook(FitMaximizedClient);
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

    static IntPtr FitMaximizedClient(IntPtr window,int message,IntPtr wParam,IntPtr lParam,ref bool handled) {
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

    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref Rect bounds,uint flags);
    [DllImport("user32.dll",CharSet=CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref uint value,int size);
  }
}
