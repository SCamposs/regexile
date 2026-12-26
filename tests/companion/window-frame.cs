using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Threading;
using Regexile;
using Rect = Regexile.CompanionWindowFrame.Rect;

static class WindowFrameTest {
  [StructLayout(LayoutKind.Sequential)]
  struct Point { public int X,Y; }
  [StructLayout(LayoutKind.Sequential)]
  struct MonitorInfo { public int Size; public Rect Monitor,Work; public uint Flags; }
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
  struct StartInfo {
    public int Size;
    public string Reserved,Desktop,Title;
    public uint X,Y,Width,Height,Columns,Rows,Fill,Flags;
    public ushort Show,ReservedSize;
    public IntPtr ReservedPointer,Input,Output,Error;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInfo { public IntPtr Process,Thread; public uint Id,ThreadId; }

  [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
  static extern IntPtr CreateDesktop(string name,IntPtr device,IntPtr mode,uint flags,uint access,IntPtr security);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
  static extern bool CreateProcess(string app,StringBuilder command,IntPtr processSecurity,IntPtr threadSecurity,
    bool inherit,uint flags,IntPtr environment,string directory,ref StartInfo start,out ProcessInfo process);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int handle);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr handle,out uint exitCode);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr handle,uint exitCode);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window,out Rect rect);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window,out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window,uint flags);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window,ref Point position);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window,uint flags);
  [DllImport("user32.dll",CharSet=CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);

  static void Assert(bool condition,string message) {
    if (!condition) throw new InvalidOperationException(message);
  }

  static Rect Box(int left,int top,int right,int bottom) {
    return new Rect { Left=left,Top=top,Right=right,Bottom=bottom };
  }

  static void Same(Rect actual,Rect expected,string scenario) {
    Assert(actual.Left==expected.Left && actual.Top==expected.Top &&
      actual.Right==expected.Right && actual.Bottom==expected.Bottom, String.Format(
        "{0}: ({1},{2},{3},{4}) instead of ({5},{6},{7},{8})",scenario,
        actual.Left,actual.Top,actual.Right,actual.Bottom,expected.Left,expected.Top,expected.Right,expected.Bottom));
  }

  [STAThread]
  static void Main(string[] args) {
    if (args.Length==1 && args[0]=="--native-child") {
      TestWindow();
      return;
    }
    Rect fit;
    var work=Box(-1860,100,0,1140);
    var limits=new CompanionWindowFrame.MinMaxInfo {MinTrackWidth=440,MinTrackHeight=480,
      MaxTrackWidth=4096,MaxTrackHeight=2160};
    limits.SetWorkArea(Box(-1920,60,0,1140),work);
    Assert(limits.MaxX==60 && limits.MaxY==40 && limits.MaxWidth==1860 && limits.MaxHeight==1040,
      "Maximized position is relative to the monitor, including left and top taskbars");
    Assert(limits.MinTrackWidth==440 && limits.MinTrackHeight==480 &&
      limits.MaxTrackWidth==4096 && limits.MaxTrackHeight==2160,"Changing maximized bounds preserves tracking limits");
    Assert(CompanionWindowFrame.TryIntersect(Box(-1928,92,8,1188),work,out fit),
      "Work area can have a negative origin and an inset at any edge");
    Same(fit,work,"Secondary monitor with left and bottom insets");
    Assert(!CompanionWindowFrame.TryIntersect(Box(10,10,20,20),work,out fit),"Unrelated rectangles are rejected");
    foreach(double scale in new[]{1.0,1.25,1.5}) {
      var fitted=CompanionWindowFrame.Fit(Box(-1080,150,-480,670),work,scale,1);
      Assert(fitted.Right-fitted.Left==600*scale && fitted.Bottom-fitted.Top==520*scale,"Logical size survives DPI changes");
      var primary=Box(0,0,1366,728);
      var recovered=CompanionWindowFrame.Fit(fitted,primary,scale,scale);
      Assert(recovered.Left==0 && recovered.Top>=0 && recovered.Bottom<=728,"Recover missing second screen");
      Same(CompanionWindowFrame.Fit(Box(0,0,9000,9000),work,scale,scale),work,"Oversized restore fills available area");
    }

    // Create a separate desktop for native WPF. Never switch the user's input desktop.
    string name="RegexileWindowTest-"+Guid.NewGuid().ToString("N");
    var desktop=CreateDesktop(name,IntPtr.Zero,IntPtr.Zero,0,0x0003,IntPtr.Zero);
    if (desktop==IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(),"CreateDesktop");
    try {
      var exe=Process.GetCurrentProcess().MainModule.FileName;
      var start=new StartInfo { Size=Marshal.SizeOf(typeof(StartInfo)),Desktop=name,Flags=0x100,
        Input=GetStdHandle(-10),Output=GetStdHandle(-11),Error=GetStdHandle(-12) };
      ProcessInfo child;
      if (!CreateProcess(exe,new StringBuilder("\""+exe+"\" --native-child"),IntPtr.Zero,IntPtr.Zero,
          true,0x08000000,IntPtr.Zero,null,ref start,out child))
        throw new Win32Exception(Marshal.GetLastWin32Error(),"CreateProcess on private desktop");
      try {
        if (WaitForSingleObject(child.Process,20000)!=0) {
          TerminateProcess(child.Process,1);
          throw new InvalidOperationException("WPF test on the private desktop timed out");
        }
        uint exitCode;
        Assert(GetExitCodeProcess(child.Process,out exitCode) && exitCode==0,"Native WPF test failed");
      } finally {
        CloseHandle(child.Thread);
        CloseHandle(child.Process);
      }
    } finally { CloseDesktop(desktop); }
  }

  static void AssertMaximizedBounds(IntPtr hwnd,MonitorInfo info) {
    Rect outer;
    Assert(GetWindowRect(hwnd,out outer),"Window rectangle is available");
    Same(outer,info.Work,"The native frame must leave the taskbar outside the window");
    int midX=(info.Work.Left+info.Work.Right)/2, midY=(info.Work.Top+info.Work.Bottom)/2;
    var edges=new[] {
      new Point {X=midX,Y=info.Work.Bottom}, new Point {X=midX,Y=info.Work.Top-1},
      new Point {X=info.Work.Right,Y=midY}, new Point {X=info.Work.Left-1,Y=midY}
    };
    foreach(var p in edges) {
      if(p.X<info.Monitor.Left || p.X>=info.Monitor.Right || p.Y<info.Monitor.Top || p.Y>=info.Monitor.Bottom) continue;
      Assert(GetAncestor(WindowFromPoint(p),2)!=hwnd,"Mouse over reserved desktop space misses the Companion");
    }
  }

  static void TestWindow() {
    var content=new NativeChild();
    var window=new Window { Width=600,Height=520,WindowStyle=WindowStyle.None,
      ShowActivated=false,ShowInTaskbar=false };
    CompanionWindowFrame.Attach(window,content);
    string preference=System.IO.Path.Combine(System.IO.Path.GetTempPath(),"regexile-mode-"+Guid.NewGuid().ToString("N"));
    var session=new CompanionWindowFrame.Session(window,preference);
    window.Show();
    try {
      var hwnd=new WindowInteropHelper(window).Handle;
      var restored=ClientOnScreen(hwnd);
      AssertMouseResize(hwnd,ScreenBounds(content),restored);
      Assert(window.MinWidth==CompanionWindowFrame.MinimumWidth &&
        window.MinHeight==CompanionWindowFrame.MinimumHeight,"Window keeps its interactive size limits");
      window.WindowState=WindowState.Maximized;
      window.Dispatcher.Invoke(new Action(window.UpdateLayout),DispatcherPriority.ApplicationIdle);
      Assert(IsZoomed(hwnd),"Maximize still uses the Windows window state");
      var info=new MonitorInfo { Size=Marshal.SizeOf(typeof(MonitorInfo)) };
      Assert(GetMonitorInfo(MonitorFromWindow(hwnd,2),ref info),"Monitor has a work area");
      Same(ClientOnScreen(hwnd),info.Work,"The maximized client uses the monitor work area");
      Same(ScreenBounds(content),info.Work,"WPF content is also contained in the work area");
      AssertMaximizedBounds(hwnd,info);
      window.Topmost=true;
      AssertMaximizedBounds(hwnd,info);
      window.Topmost=false;
      window.WindowState=WindowState.Normal;
      window.Dispatcher.Invoke(new Action(window.UpdateLayout),DispatcherPriority.ApplicationIdle);
      Same(ClientOnScreen(hwnd),restored,"Restoring preserves the original client bounds");
      AssertMouseResize(hwnd,ScreenBounds(content),restored);
      session.Save();
      var reopened=new Window {Width=850,Height=670,ShowActivated=false,ShowInTaskbar=false,WindowStyle=WindowStyle.None};
      CompanionWindowFrame.Attach(reopened,new Border());
      new CompanionWindowFrame.Session(reopened,preference);
      reopened.Show();
      try { Same(ClientOnScreen(new WindowInteropHelper(reopened).Handle),restored,"Reopen restores saved bounds"); }
      finally { reopened.Close(); }
      window.WindowState=WindowState.Maximized;
      session.Save();
      reopened=new Window {Width=850,Height=670,ShowActivated=false,ShowInTaskbar=false,WindowStyle=WindowStyle.None};
      CompanionWindowFrame.Attach(reopened,new Border());
      new CompanionWindowFrame.Session(reopened,preference);
      reopened.Show();
      try {
        var newHandle=new WindowInteropHelper(reopened).Handle;
        Assert(IsZoomed(newHandle),"Reopen restores maximized state");
        AssertMaximizedBounds(newHandle,info);
      }
      finally { reopened.Close(); }
      window.WindowState=WindowState.Normal;
      TestCredentialDialog(window);
      Console.WriteLine("Windows frame fixture passed: mouse resize on all edges and corners, native maximize and restore.");
    } finally { window.Close(); System.IO.File.Delete(preference); }
  }

  static void TestCredentialDialog(Window owner) {
    const string fakeKey="sk-regexile-fixture-only";
    var dialog=new RemoteCredentialDialog(owner);
    var input=Find<PasswordBox>(dialog,_=>true);
    var save=Find<Button>(dialog,button=>button.IsDefault);
    Assert(input!=null && save!=null && !save.IsEnabled,"The native field starts empty with Save disabled");
    dialog.Loaded+=(_,e)=>{
      input.ApplyTemplate();
      Assert(input.Template.FindName("PART_ContentHost",input)!=null,"The styled password field still hosts masked text");
      input.Password=fakeKey;
      Assert(save.IsEnabled,"Save is enabled after adding a test credential");
      save.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    };
    Assert(dialog.ShowDialog()==true,"Save closes the native dialog successfully");
    using(var key=dialog.TakePassword()) Assert(key.Length==fakeKey.Length,"Save returns the credential as a SecureString");
    using(var empty=input.SecurePassword) Assert(empty.Length==0,"The field clears after the credential is collected");

    var canceled=new RemoteCredentialDialog(owner);
    Assert(Find<Button>(canceled,button=>button.IsCancel)!=null,"The dialog exposes a native Cancel action");
    canceled.Loaded+=(_,e)=>canceled.Close();
    Assert(canceled.ShowDialog()!=true,"Closing the dialog cancels registration");
    Console.WriteLine("Native credential dialog fixture passed: styled PasswordBox, save, clearing and cancel.");
  }

  static T Find<T>(DependencyObject root,Predicate<T> predicate) where T : DependencyObject {
    var target=root as T;
    if (target!=null && predicate(target)) return target;
    foreach(object child in LogicalTreeHelper.GetChildren(root)) {
      var element=child as DependencyObject;
      if (element==null) continue;
      var match=Find<T>(element,predicate);
      if (match!=null) return match;
    }
    return null;
  }

  static void AssertMouseResize(IntPtr window,Rect content,Rect client) {
    Assert(content.Left>client.Left && content.Right<client.Right &&
      content.Top>client.Top && content.Bottom<client.Bottom,"The child HWND leaves space for every resize edge");
    int left=client.Left+2, right=client.Right-3, top=client.Top+2, bottom=client.Bottom-3;
    int centerX=(left+right)/2, centerY=(top+bottom)/2;
    Hit(window,client,left,centerY,10);
    Hit(window,client,right,centerY,11);
    Hit(window,client,centerX,top,12);
    Hit(window,client,left,top,13);
    Hit(window,client,right,top,14);
    Hit(window,client,centerX,bottom,15);
    Hit(window,client,left,bottom,16);
    Hit(window,client,right,bottom,17);
    Assert(ChildWindowFromPointEx(window,new Point {X=centerX-client.Left,Y=centerY-client.Top},0)!=window,
      "The child HWND still receives the mouse in the content");
  }

  static void Hit(IntPtr window,Rect client,int x,int y,int expected) {
    Assert(ChildWindowFromPointEx(window,new Point {X=x-client.Left,Y=y-client.Top},0)==window,
      "The child HWND must leave the resize hit for the parent");
    var point=new IntPtr(unchecked((int)((uint)(ushort)x | ((uint)(ushort)y<<16))));
    var actual=SendMessage(window,0x84,IntPtr.Zero,point).ToInt32();
    Assert(actual==expected,"Native mouse hit-test "+expected+" returned "+actual);
  }

  sealed class NativeChild : HwndHost {
    protected override HandleRef BuildWindowCore(HandleRef parent) {
      var child=CreateWindowEx(0,"STATIC","",0x50000000,0,0,1,1,parent.Handle,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);
      Assert(child!=IntPtr.Zero,"Test child HWND exists");
      return new HandleRef(this,child);
    }
    protected override void DestroyWindowCore(HandleRef child) { DestroyWindow(child.Handle); }
  }

  [DllImport("user32.dll")] static extern IntPtr ChildWindowFromPointEx(IntPtr parent,Point point,uint flags);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window,int message,IntPtr wParam,IntPtr lParam);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)]
  static extern IntPtr CreateWindowEx(int exStyle,string className,string name,uint style,int x,int y,
    int width,int height,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr param);
  [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr window);

  static Rect ScreenBounds(FrameworkElement element) {
    var start=element.PointToScreen(new System.Windows.Point());
    var end=element.PointToScreen(new System.Windows.Point(element.ActualWidth,element.ActualHeight));
    return Box((int)Math.Round(start.X),(int)Math.Round(start.Y),(int)Math.Round(end.X),(int)Math.Round(end.Y));
  }

  static Rect ClientOnScreen(IntPtr window) {
    Rect client;
    Assert(GetClientRect(window,out client),"Client rectangle is available");
    var origin=new Point();
    Assert(ClientToScreen(window,ref origin),"Client origin can be mapped to the monitor");
    return Box(origin.X,origin.Y,origin.X+client.Right,origin.Y+client.Bottom);
  }
}
