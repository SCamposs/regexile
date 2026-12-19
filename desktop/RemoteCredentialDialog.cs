using System.Security;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;

namespace Regexile {
  sealed class RemoteCredentialDialog : Window {
    readonly PasswordBox password = new PasswordBox { MaxLength = 4096, MinHeight = 38, Padding = new Thickness(10,6,10,6) };

    public RemoteCredentialDialog(Window owner) {
      Owner = owner;
      Title = "Chave de runtime da OpenAI";
      Width = 440;
      SizeToContent = SizeToContent.Height;
      ResizeMode = ResizeMode.NoResize;
      WindowStartupLocation = WindowStartupLocation.CenterOwner;
      ShowInTaskbar = false;
      if (!SystemParameters.HighContrast) {
        using (var styles=typeof(RemoteCredentialDialog).Assembly.GetManifestResourceStream("Regexile.NativeDialogStyles.xaml"))
          Resources.MergedDictionaries.Add((ResourceDictionary)XamlReader.Load(styles));
        SetResourceReference(BackgroundProperty,"DialogSurface");
        SetResourceReference(ForegroundProperty,"DialogText");
        CompanionWindowFrame.UseDarkCaption(this);
      }
      var body = new StackPanel { Margin = new Thickness(20) };
      var label=new Label { Content="Runtime API Key", Target=password, Padding=new Thickness(0),
        FontWeight=FontWeights.SemiBold, Margin=new Thickness(0,0,0,6) };
      System.Windows.Automation.AutomationProperties.SetLabeledBy(password,label);
      var help=new TextBlock { Text="Use uma chave restrita a Tunnels Read + Use.",
        TextWrapping=TextWrapping.Wrap, Margin=new Thickness(0,8,0,0) };
      if (!SystemParameters.HighContrast) {
        label.SetResourceReference(ForegroundProperty,"DialogText");
        help.SetResourceReference(TextBlock.ForegroundProperty,"DialogMuted");
      }
      body.Children.Add(label);
      body.Children.Add(password);
      body.Children.Add(help);
      var buttons = new StackPanel { Orientation = Orientation.Horizontal,
        HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0,16,0,0) };
      var cancel = new Button { Content="Cancelar", IsCancel=true, Padding=new Thickness(12,6,12,6) };
      var save = new Button { Content="Salvar chave", IsDefault=true, IsEnabled=false,
        Margin=new Thickness(8,0,0,0), Padding=new Thickness(12,6,12,6) };
      if (!SystemParameters.HighContrast) {
        cancel.SetResourceReference(StyleProperty,"DialogAction");
        save.SetResourceReference(StyleProperty,"DialogPrimaryAction");
      }
      password.PasswordChanged += (_,e) => { using (var value = password.SecurePassword) save.IsEnabled = value.Length > 0; };
      save.Click += (_,e) => { DialogResult = true; };
      buttons.Children.Add(cancel);
      buttons.Children.Add(save);
      body.Children.Add(buttons);
      Content = body;
      Loaded += (_,e) => password.Focus();
    }

    public SecureString TakePassword() {
      var result = password.SecurePassword;
      password.Clear();
      return result;
    }
  }
}
