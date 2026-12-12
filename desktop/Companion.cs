using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;

namespace Regexile {
  sealed class Gear {
    public string slot {get;set;}
    public string before {get;set;}
    public string after {get;set;}
    public bool confirmed {get;set;}
  }
  sealed class Metric {
    public string stat {get;set;}
    public string from {get;set;}
    public string to {get;set;}
    public string delta {get;set;}
  }
  sealed class Profile {
    public string id {get;set;}
    public string label {get;set;}
  }
  sealed class Reply {
    public bool ok {get;set;}
    public string message {get;set;}
    public string memory {get;set;}
    public string sheet {get;set;}
    public string title {get;set;}
    public string setup {get;set;}
    public DateTime importedAt {get;set;}
    public Gear[] rows {get;set;}
    public Metric[] deltas {get;set;}
    public Metric[] metrics {get;set;}
    public string[] choices {get;set;}
    public string[] hints {get;set;}
    public bool truncated {get;set;}
    public bool partial {get;set;}
    public string[] warnings {get;set;}
    public string calculation {get;set;}
    public bool shared {get;set;}
    public bool signedIn {get;set;}
    public bool apiAvailable {get;set;}
    public bool planEnabled {get;set;}
    public string active {get;set;}
    public Profile[] accounts {get;set;}
    public string answer {get;set;}
    public string model {get;set;}
  }

  sealed class Companion {
    readonly Window window;
    readonly Bridge bridge=new Bridge();
    Shortcut shortcut;
    Reply build, account;
    bool pending, closing, cancelled, modal, committing;
    T Find<T>(string name) where T:FrameworkElement {
      return (T)window.FindName(name);
    }
    TextBox Box(string name) { return Find<TextBox>(name); }
    TextBlock Label(string name) { return Find<TextBlock>(name); }
    ComboBox List(string name) { return Find<ComboBox>(name); }
    Button Btn(string name) { return Find<Button>(name); }
    void Display(string name,bool show) { Find<FrameworkElement>(name).Visibility=show?Visibility.Visible:Visibility.Collapsed; }
    void Tab(int index) { Find<TabControl>("Tabs").SelectedIndex=index; }
    void On(string name, Action handler) { Btn(name).Click+=(s,e)=>handler(); }
    void TaskOn(string name,Func<Task> handler) {
      Btn(name).Click+=async (s,e)=>{
        try { await handler(); }
        catch(Exception) { Status("Não consegui concluir. Confira o arquivo e tente novamente.",true); }
      };
    }
    void Status(string value,bool error=false) {
      Label("Status").Text=value;
      Label("Status").Foreground=error?Brushes.LightSalmon:(Brush)window.FindResource("Muted");
    }
    bool Dialog(Func<bool> show) {
      modal=true;
      try { return show(); } finally { modal=false; }
    }
    bool Approve(string action) {
      return Dialog(()=>MessageBox.Show(window,action,"Regexile Companion",MessageBoxButton.YesNo,
        MessageBoxImage.Question,MessageBoxResult.No)==MessageBoxResult.Yes);
    }
    async Task<Reply> Request(object command,string action,int timeout=48,bool commit=false,bool useApi=false,bool calculate=false) {
      if(pending || closing) return null;
      pending=true; cancelled=false; committing=commit;
      Status(action);
      Find<Grid>("Body").IsEnabled=false;
      Btn("Open").IsEnabled=false;
      Display("Cancel",!commit);
      try {
        var reply=await bridge.Call(command,calculate?145:timeout,useApi,calculate);
        if(closing || cancelled) return null;
        if(reply.accounts!=null) AccountState(reply);
        if(!reply.ok) { Status(reply.message,true); return null; }
        Status(reply.message ?? "Pronto · Dados locais.");
        return reply;
      } catch(TimeoutException) {
        Status("Tempo esgotado. Confira o motor ou a conexão e tente novamente.",true);
      } catch(Exception) {
        Status(cancelled?"Ação cancelada. Confira o estado antes de tentar novamente.":
          "Falha no componente local. Confira o Node.js e refaça o build do Companion.",true);
      } finally {
        committing=false; pending=false;
        Find<Grid>("Body").IsEnabled=true;
        Btn("Open").IsEnabled=true;
        Display("Cancel",false);
      }
      return null;
    }
    void BusyCancel() {
      cancelled=true;
      bridge.Cancel();
      Status("Operação interrompida. Um envio já iniciado pode ter sido recebido.");
    }

    public Companion() {
      using(var stream=Bridge.Resource("View")) window=(Window)XamlReader.Load(stream);
      using(var stream=Bridge.Resource("Mark")) {
        var mark=new BitmapImage();
        mark.BeginInit(); mark.CacheOption=BitmapCacheOption.OnLoad; mark.StreamSource=stream; mark.EndInit();
        Find<Image>("Mark").Source=mark;
        window.Icon=mark;
      }
      window.MaxHeight=Math.Max(window.MinHeight,SystemParameters.WorkArea.Height);
      window.WindowStartupLocation=WindowStartupLocation.CenterScreen;
      window.SourceInitialized+=(s,e)=>shortcut=new Shortcut(window,()=>!pending && !modal && build!=null && !closing,Receive);
      window.Closing+=(s,e)=>{
        if(committing) { e.Cancel=true; Status("Concluindo a atualização da pasta. Aguarde para fechar."); return; }
        closing=true;
        if(shortcut!=null) shortcut.Dispose();
        bridge.Cancel();
      };
      window.PreviewKeyDown+=(s,e)=>{
        if(e.Key==Key.Escape && !List("Shortcut").IsDropDownOpen && !List("Slot").IsDropDownOpen &&
            !List("Accounts").IsDropDownOpen && !List("Provider").IsDropDownOpen) {
          e.Handled=true; window.WindowState=WindowState.Minimized;
        }
      };
      Find<CheckBox>("Pin").Click+=(s,e)=>window.Topmost=Find<CheckBox>("Pin").IsChecked==true;
      List("Shortcut").SelectionChanged+=(s,e)=>SetShortcut();
      Box("Paste").TextChanged+=(s,e)=>{ Display("Slot",false); List("Slot").ItemsSource=null; };
      On("Cancel",BusyCancel);
      TaskOn("Open",LoadFile); TaskOn("Choose",LoadFile);
      On("ShowCode",()=>{Display("CodePanel",true);Box("Code").Focus();});
      TaskOn("ImportCode",()=>Import(Box("Code").Text));
      TaskOn("Add",Add);
      TaskOn("Simulate",()=>Edit("calculate","Calculando com o motor local do PoB2…"));
      TaskOn("Reset",async ()=>{
        if(Approve("Restaurar a importação original e descartar todas as trocas locais?"))
          await Edit("reset","Restaurando a referência…");
      });
      TaskOn("Confirm",async ()=>{
        if(Approve("Você já equipou no jogo todas as peças abaixo?\n\n"+
          String.Join("\n",build.rows.Where(x=>x.after!="").Select(x=>x.slot+" · "+x.after))+
          "\n\nIsso altera apenas a referência em memória.")) await Edit("confirm","Atualizando a referência…");
      });
      On("Clear",()=>{
        if(Approve("Descartar a build, as trocas e a pergunta desta sessão? Fichas compartilhadas continuarão acessíveis até serem retiradas.")) Clear();
      });
      TaskOn("Log",async ()=>{
        var dialog=new OpenFileDialog {Filter="Registro do PoE2|Client.txt",FileName="Client.txt",CheckFileExists=true};
        if(Dialog(()=>dialog.ShowDialog(window)==true)) {
          var result=await Request(new {action="session",memory=build.memory,path=dialog.FileName,recalculate=build.metrics.Length>0},"Lendo os eventos recentes…",calculate:build.metrics.Length>0);
          if(result!=null) { Render(result); Status(result.hints.Length==0?"Nenhum evento confiável encontrado. Confira o arquivo ou o idioma.":"Eventos adicionados à ficha. Confira a origem."); }
        }
      });
      TaskOn("NoLog",()=>Edit("clearSession","Removendo os eventos…"));
      On("Preview",()=>Tab(1)); On("Review",()=>Tab(1));
      On("Copy",()=>{
        try { Clipboard.SetText(build.sheet); Status("Ficha copiada. Cole na conversa desejada."); }
        catch(Exception) { Status("Área de transferência indisponível. Tente novamente.",true); }
      });
      On("Save",Save);
      On("Ask",()=>{Tab(2);Box("Question").Focus();});
      On("Account",()=>Tab(3));
      TaskOn("Publish",async ()=>{
        var snapshot=build;
        if(!Approve("Compartilhar esta ficha em %LOCALAPPDATA%\\Regexile\\Shared\\atual.md? Ela substitui a anterior e fica disponível para leitores da pasta e MCP até você retirar o acesso.")) return;
        if(build!=snapshot) return;
        if(await Request(new {action="publish",sheet=snapshot.sheet,approved=true},"Compartilhando a cópia revisada…",commit:true)!=null) Shared(true);
      });
      TaskOn("Revoke",async ()=>{
        if(!Approve("Retirar a última ficha publicada da pasta e do MCP? Cópias e mensagens já enviadas permanecem nos respectivos destinos.")) return;
        var reply=await Request(new {action="revoke"},"Retirando a ficha…",commit:true);
        if(reply!=null) Shared(reply.shared);
      });
      List("Provider").SelectionChanged+=(s,e)=>Provider();
      TaskOn("Login",()=>Connect("login",account==null?null:account.active));
      TaskOn("New",()=>Connect("login","new"));
      TaskOn("Switch",()=>Connect("switch",List("Accounts").SelectedValue as string));
      TaskOn("Logout",()=>Connect("logout",account.active));
      TaskOn("Forget",async ()=>{
        if(Approve("Esquecer o perfil ativo neste computador? Confira e revogue o acesso também nas configurações do ChatGPT."))
          await Connect("forget",account.active);
      });
      On("Usage",()=>{
        try { Process.Start(new ProcessStartInfo("https://chatgpt.com/settings/usage"){UseShellExecute=true}); }
        catch(Exception) { Status("Abra https://chatgpt.com/settings/usage para gerenciar o plano.",true); }
      });
      TaskOn("Send",Send);
      Ready(false);
      AccountState(new Reply { accounts=new Profile[0] });
      window.Loaded+=async (s,e)=>{
        var shared=await Request(new {action="shared"},"Verificando a pasta de compartilhamento…");
        if(shared!=null) Shared(shared.shared);
        await Connect("status",null);
      };
    }

    void Ready(bool loaded) {
      Display("Ready",loaded);Display("Start",!loaded);
      foreach(var name in new[]{"Copy","Save","Ask","Publish","Log"}) Btn(name).IsEnabled=loaded;
      List("Shortcut").IsEnabled=loaded;
      Btn("NoLog").IsEnabled=loaded && build.hints.Length>0;
      Provider();
    }
    void Shared(bool shared) {
      Label("Shared").Text=shared?
        "Há uma cópia publicada em Shared\\atual.md. Ela só muda quando você compartilha novamente.":
        "Sem ficha verificada no MCP. Compartilhar salva uma cópia local até você retirá-la.";
    }
    void Clear() {
      List("Shortcut").SelectedIndex=0;
      build=null;
      Ready(false);
      foreach(var name in new[]{"Sheet","Question","Answer","Paste","Code"}) Box(name).Clear();
      foreach(var name in new[]{"Changes","Equipped","Numbers"}) Find<StackPanel>(name).Children.Clear();
      Label("Character").Text="Traga sua build do PoB2";
      Label("Setup").Text="Escolha um XML salvo ou cole o código de exportação.";
      Label("Session").Text="";
      Tab(0);
      Status("Sessão local limpa. A pasta compartilhada foi preservada.");
    }
    void SetShortcut() {
      int n=List("Shortcut").SelectedIndex;
      if(shortcut==null) return;
      if(!shortcut.Select(n)) {
        List("Shortcut").SelectedIndex=0;
        Status("Atalho já reservado. Escolha outra combinação.",true);
        return;
      }
      Label("HotLabel").Text=n==0?"Atalho desligado":((ComboBoxItem)List("Shortcut").SelectedItem).Content.ToString();
      Status(n==0?"Atalho desligado.":"Atalho ativo nesta sessão. Uma leitura por acionamento.");
    }
    async void Receive(string value) {
      try {
        if(window.WindowState==WindowState.Minimized) window.WindowState=WindowState.Normal;
        window.Activate(); Tab(0);
        Find<ScrollViewer>("CompareScroll").ScrollToTop();
        if(String.IsNullOrWhiteSpace(value) || !(value.StartsWith("Item Class: ") || value.StartsWith("Rarity: "))) {
          Status("Copie um item em inglês com Ctrl+C e acione o atalho de novo.",true);
          return;
        }
        Box("Paste").Clear();
        var result=await Request(new {action="add",memory=build.memory,text=value},"Comparando a cópia…");
        if(result!=null) Added(result,value);
      } catch(Exception) { Status("Não consegui comparar a cópia. Cole a peça no painel.",true); }
    }
    async Task LoadFile() {
      var dialog=new OpenFileDialog {Filter="Build do PoB2|*.xml;*.txt",CheckFileExists=true};
      if(!Dialog(()=>dialog.ShowDialog(window)==true)) return;
      string source;
      using(var file=File.OpenRead(dialog.FileName)) {
        if(file.Length>1048576) { Status("Abra um arquivo de até 1 MiB.",true); return; }
        using(var reader=new StreamReader(file,new System.Text.UTF8Encoding(false,true))) source=await reader.ReadToEndAsync();
      }
      await Import(source);
    }
    async Task Import(string text) {
      var next=await Request(new {action="import",text=text},"Abrindo o arquivo local…");
      if(next==null) return;
      if(build!=null && !Approve("Substituir a sessão por "+next.title+"?\n"+next.setup+
        "\n\nTrocas locais, eventos e perguntas serão descartados. A ficha compartilhada anterior permanece.")) {
        Status("Build anterior preservada.");return;
      }
      Box("Question").Clear(); Box("Code").Clear(); Display("CodePanel",false);
      Render(next); Tab(0); Find<ScrollViewer>("CompareScroll").ScrollToTop();
      Status("Confira o conjunto no PoB2. O arquivo não se atualiza sozinho.");
    }
    async Task Add() {
      var text=Box("Paste").Text;
      if(text.Length>8192) { Status("A cópia excede 8 KiB. Cole só uma peça.",true); return; }
      string choice=List("Slot").SelectedItem as string;
      object request=choice==null?(object)new {action="add",memory=build.memory,text=text}:
        new {action="add",memory=build.memory,text=text,slot=choice};
      var next=await Request(request,"Comparando a peça…");
      if(next!=null) Added(next,text);
    }
    void Added(Reply result,string text) {
      if(result.choices.Length>0) {
        Box("Paste").Text=text;
        List("Slot").ItemsSource=result.choices;
        Display("Slot",true);
        Status("Escolha onde testar a peça e clique em Comparar item.");
        List("Slot").Focus();
      } else {
        Render(result);
        Status("Peça em avaliação. A referência equipada foi preservada.");
      }
    }
    async Task Edit(string action,string progress) {
      bool recalculate=action=="clearSession" && build.metrics.Length>0;
      var next=await Request(new {action=action,memory=build.memory,recalculate=recalculate},progress,calculate:action=="calculate" || recalculate);
      if(next!=null) Render(next);
    }
    void Save() {
      var dialog=new SaveFileDialog{FileName="regexile.md",Filter="Markdown|*.md",OverwritePrompt=true};
      if(!Dialog(()=>dialog.ShowDialog(window)==true)) return;
      try {
        string reserved=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Regexile","Shared")+
            Path.DirectorySeparatorChar;
        if(Path.GetFullPath(dialog.FileName).StartsWith(reserved,StringComparison.OrdinalIgnoreCase)) {
          Status("Pasta reservada ao MCP. Use Compartilhar ficha ou salve em outro local.",true);
          return;
        }
        File.WriteAllText(dialog.FileName,build.sheet,new System.Text.UTF8Encoding(false));
        Status("Ficha salva no destino escolhido.");
      } catch(Exception) { Status("Falha ao salvar. Confira o destino.",true); }
    }

    void Provider() {
      bool api=List("Provider").SelectedIndex==1;
      bool available=account!=null && (api?account.apiAvailable:account.signedIn && account.planEnabled);
      Label("AccountLabel").Text=api?(available?"API configurada. Cada solicitação pode gerar cobrança.":"Defina OPENAI_API_KEY antes de abrir o aplicativo."):
        (available?"Usando plano ChatGPT · "+AccountName():"Conecte uma conta elegível e autorize o uso do plano em Ajustes.");
      Btn("Send").IsEnabled=available && build!=null;
    }
    string AccountName() {
      var active=account.accounts.FirstOrDefault(p=>p.id==account.active);
      return active==null?"Sem perfil ativo":active.label;
    }
    void AccountState(Reply reply) {
      reply.apiAvailable=!String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("OPENAI_API_KEY"));
      account=reply;
      List("Accounts").ItemsSource=account.accounts;
      List("Accounts").SelectedValue=account.active;
      Label("Identity").Text=AccountName()+(account.planEnabled?" · Uso do plano autorizado.":" · O login abre o navegador para autorização.");
      Btn("Switch").IsEnabled=account.accounts.Length>1;
      Btn("Logout").IsEnabled=account.signedIn;
      Btn("Forget").IsEnabled=account.active!=null;
      Display("New",account.active!=null);
      Display("Accounts",account.accounts.Length>0);
      Display("Switch",account.accounts.Length>1);
      Provider();
    }
    async Task Connect(string action,string id) {
      object req=id==null?(object)new {action=action}:new {action=action,account=id};
      var result=await Request(req,action=="login"?"Conclua a autorização no navegador…":"Verificando a conta local…",action=="login"?265:50);
      if(result!=null && action!="status") { Box("Answer").Clear(); Box("Question").Clear(); }
    }
    async Task Send() {
      var snapshot=build;
      if(Box("Question").Text.Length>2000) { Status("Use até 2000 caracteres na pergunta.",true);return; }
      string question=Box("Question").Text.Trim();
      if(question.Length==0) {Status("Escreva uma pergunta sobre a build.",true);Box("Question").Focus();return;}
      bool api=List("Provider").SelectedIndex==1;
      string target=api?"API da OpenAI com cobrança separada":AccountName()+" usando o plano autorizado";
      if(!Approve("Enviar a ficha de "+build.title+" e esta pergunta à OpenAI?\n\n"+target+
          ". A resposta ficará neste painel. Para conferir o conteúdo, escolha Não e abra a aba Ficha.")) return;
      if(build!=snapshot) return;
      var request=new Dictionary<string,object> {{"action","ask"},{"provider",api?"api":"chatgpt"},
        {"question",question},{"approved",true},{"sheet",snapshot.sheet}};
      if(!api) request.Add("account",account.active);
      Box("Answer").Clear();
      Label("AnswerTitle").Text="Resposta";
      var result=await Request(request,"Aguardando a OpenAI…",125,useApi:api);
      if(result==null) return;
      Box("Answer").Text=result.answer;
      Label("AnswerTitle").Text="Resposta · "+result.model;
      Box("Answer").ScrollToHome();
    }
    TextBlock Cell(string text,bool highlight=false) {
      return new TextBlock {Text=text,TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,5,7,5),
        Foreground=(Brush)window.FindResource(highlight?"Accent":"Muted")};
    }
    void Line(Panel container,params FrameworkElement[] children) {
      var row=new Grid();
      for(int i=0;i<children.Length;i++) {
        var child=children[i];
        var width=child is Button?GridLength.Auto:new GridLength(i==0?(children.Length==4?2.1:0.95):
          (children.Length==4?1:2.4),GridUnitType.Star);
        row.ColumnDefinitions.Add(new ColumnDefinition{Width=width});
        Grid.SetColumn(child,i); row.Children.Add(child);
      }
      container.Children.Add(new Border {BorderThickness=new Thickness(0,0,0,1),
        BorderBrush=(Brush)window.FindResource("Edge"),Child=row});
    }
    void Metrics(Metric[] metrics,string heading) {
      if(metrics.Length==0) return;
      var panel=Find<StackPanel>("Numbers");
      panel.Children.Add(new TextBlock {Text=heading,Style=(Style)window.FindResource("Heading")});
      Line(panel,Cell("Atributo"),Cell("Antes"),Cell("Depois"),Cell("Variação"));
      foreach(var m in metrics) Line(panel,Cell(m.stat),Cell(m.from),Cell(m.to),Cell(m.delta,true));
    }
    void Render(Reply next) {
      build=next;
      Ready(true);
      Label("Character").Text=next.title;
      Label("Setup").Text=next.setup;
      Label("Fresh").Text="Importação local · "+next.importedAt.ToLocalTime().ToString("dd/MM HH:mm")+
         (next.warnings.Length>0?"   /   "+next.warnings.Length+(next.warnings.Length==1?" aviso abaixo":" avisos abaixo"):"");
      Label("Warnings").Text=String.Join("\n",next.warnings);
      Display("Warnings",next.warnings.Length>0);
      Label("Session").Text=String.Join("\n",next.hints);
      Label("ShareLabel").Text=next.truncated?"Ficha parcial. Confira os dados ausentes antes de compartilhar.":
        "Revise a referência, propostas e linhas omitidas antes de usar a ficha.";
      Box("Sheet").Text=next.sheet;
      Box("Sheet").ScrollToHome();
      Box("Paste").Clear();
      Box("Answer").Clear();
      Label("AnswerTitle").Text="Resposta";
      var changes=Find<StackPanel>("Changes");
      var equipped=Find<StackPanel>("Equipped");
      var numbers=Find<StackPanel>("Numbers");
      changes.Children.Clear(); equipped.Children.Clear(); numbers.Children.Clear();
      foreach(var row in next.rows) {
        Line(equipped,Cell(row.slot),Cell(row.before+(row.confirmed?" · confirmado":""),row.confirmed));
        if(row.after=="") continue;
        var discard=new Button {Content="Descartar",ToolTip="Descartar proposta para "+row.slot};
        discard.Click+=async (s,e)=>{
          var reply=await Request(new {action="remove",slot=row.slot,memory=build.memory},"Removendo proposta…");
          if(reply!=null) Render(reply);
        };
        Line(changes,Cell(row.slot,true),Cell(row.before+"\n→ "+row.after),discard);
      }
      if(next.rows.Length==0) equipped.Children.Add(Cell("Nenhuma peça disponível. Confira o conjunto no PoB2."));
      Display("Decide",changes.Children.Count>0);
      Btn("Reset").IsEnabled=changes.Children.Count>0 || next.rows.Any(row=>row.confirmed);
      Label("Note").Text=changes.Children.Count==0?"Cole um item em inglês com Ctrl+V ou use o atalho em Ajustes.":
        "Propostas · "+changes.Children.Count+"   /   "+(next.partial?"Leitura parcial. Confira as linhas ausentes.":"Confira os requisitos antes da troca.");
      if(next.calculation!="") numbers.Children.Add(Cell(next.calculation,true));
      Metrics(next.metrics,"Personagem · simulação local");
      Metrics(next.deltas,"Efeito direto das peças");
    }

    // Off-screen rendering of the actual visual tree. The window is never shown
    // or given a handle. No shortcut, clipboard, browser or real user data.
    void CheckImage(string name,int width,int height) {
      var surface=(FrameworkElement)window.Content;
      for(int pass=0;pass<3;pass++) {
        surface.Measure(new Size(width,height));
        surface.Arrange(new Rect(0,0,width,height));
        surface.UpdateLayout();
      }
      var image=new RenderTargetBitmap(width,height,96,96,PixelFormats.Pbgra32);
      var drawing=new DrawingVisual();
      using(var ctx=drawing.RenderOpen()) ctx.DrawRectangle(window.Background,null,new Rect(0,0,width,height));
      image.Render(drawing); image.Render(surface);
      var encoder=new PngBitmapEncoder();
      encoder.Frames.Add(BitmapFrame.Create(image));
      using(var file=File.Create(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"qa-"+name+".png"))) encoder.Save(file);
    }
    async Task Check() {
      CheckImage("start",500,690);
      var file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,@"..\..\tests\pob\ice-shot.xml");
      var data=await bridge.Call(new {action="import",text=File.ReadAllText(file)},60);
      if(!data.ok || !data.sheet.Contains("Deadeye")) throw new InvalidDataException("Import");
      Render(data);
      var compared=await bridge.Call(new {action="add",memory=data.memory,
        text="Item Class: Helmets\nRarity: Rare\nTest Hat\nShabby Hood\n--------\nItem Level: 43\n--------\n+49 to maximum Life\n+8% to Fire Resistance"},60);
      if(!compared.ok || !compared.deltas.Any(m=>m.delta=="-9")) throw new InvalidDataException("Comparison");
      Render(compared); CheckImage("compare",500,700);
      Tab(1); CheckImage("sheet",410,510);
      Tab(2); CheckImage("ask",500,680);
      Tab(3); CheckImage("settings",500,715);
      Clear();
    }
    [STAThread]
    public static int Main(string[] args) {
      bool check=args.Length==1 && args[0]=="--check";
      string report=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"qa.log");
      try {
        var app=new Application();
        var panel=new Companion();
        if(check) {
          var loop=new DispatcherFrame();
          Exception error=null;
          app.Dispatcher.BeginInvoke(new Action(async ()=>{
            try { await panel.Check(); } catch(Exception ex) { error=ex; }
            finally {loop.Continue=false;}
          }));
          Dispatcher.PushFrame(loop);
          if(error!=null) throw error;
          File.WriteAllText(report,"OK");
        } else app.Run(panel.window);
        return 0;
      } catch(Exception ex) {
        if(check) File.WriteAllText(report,ex.ToString());
        else MessageBox.Show("Falha ao abrir o Companion. Confira a instalação do .NET Framework e o build local.","Regexile Companion");
        return 1;
      }
    }
  }
}
