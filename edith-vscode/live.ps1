# The live window: shows what Edith sees and does while she uses an app or a website, with the buttons to steer her.
# Started by live.js. Reads one JSON message per line, writes one line per button press. Closes when its input closes.
# It never takes the keyboard from the app she is using, and it does not appear in screenshots, so she never sees or presses it herself.
$ErrorActionPreference = 'Stop'
$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Edith live" Width="252" SizeToContent="Height" WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True" ShowInTaskbar="False" ShowActivated="False" ResizeMode="NoResize"
  FontFamily="Bahnschrift, Segoe UI" FontSize="13" Foreground="#e6f6f5" UseLayoutRounding="True" TextOptions.TextFormattingMode="Display">
  <Window.Resources>
    <SolidColorBrush x:Key="Neon" Color="#4fe9f0"/>
    <SolidColorBrush x:Key="Line" Color="#1e4148"/>
    <SolidColorBrush x:Key="Dim" Color="#a3bfc1"/>
    <Style x:Key="Plain" TargetType="Button">
      <Setter Property="Foreground" Value="#e6f6f5"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Focusable" Value="False"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="B" Background="#07151a" BorderBrush="{StaticResource Line}" BorderThickness="1" Padding="10,4"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="B" Property="BorderBrush" Value="#ffb900"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.45"/></Trigger></ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Bare" TargetType="Button">
      <Setter Property="Foreground" Value="#a3bfc1"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Focusable" Value="False"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border Background="Transparent" Padding="5,3"><ContentPresenter/></Border></ControlTemplate></Setter.Value></Setter>
      <Style.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter Property="Foreground" Value="#ffb900"/></Trigger></Style.Triggers>
    </Style>
    <Style x:Key="Icon" TargetType="Button">
      <Setter Property="Foreground" Value="#e6f6f5"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Focusable" Value="False"/><Setter Property="Width" Value="24"/><Setter Property="Height" Value="24"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border x:Name="B" Background="#B004090c" BorderBrush="#1e4148" BorderThickness="1"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="B" Property="BorderBrush" Value="#ffb900"/><Setter Property="Foreground" Value="#ffb900"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.35"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Main" TargetType="Button">
      <Setter Property="Foreground" Value="#171000"/><Setter Property="Background" Value="#ffb900"/><Setter Property="FontWeight" Value="Bold"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Focusable" Value="False"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Grid x:Name="G"><Path Stretch="Fill" Fill="{TemplateBinding Background}" Data="M0,0 L1,0 L1,0.6 L0.9,1 L0,1 Z"/><ContentPresenter Margin="11,5,15,5" HorizontalAlignment="Center" VerticalAlignment="Center"/></Grid>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="G" Property="Opacity" Value="0.86"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter TargetName="G" Property="Opacity" Value="0.45"/></Trigger></ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
  </Window.Resources>
  <Grid x:Name="Frame" Background="#FF04090c">
    <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
    <StackPanel x:Name="Steps" Margin="11,9,11,2" Visibility="Collapsed"/>
    <StackPanel x:Name="Ask" Grid.Row="1" Visibility="Collapsed" Margin="11,9,11,10">
      <TextBlock x:Name="AskTitle" FontWeight="Bold" FontSize="13.5" TextWrapping="Wrap"/>
      <ScrollViewer x:Name="AskMore" MaxHeight="92" VerticalScrollBarVisibility="Auto" Margin="0,3,0,0"><TextBlock x:Name="AskText" TextWrapping="Wrap" FontSize="12" Foreground="{StaticResource Dim}"/></ScrollViewer>
      <TextBlock x:Name="AskWarn" Foreground="#ff9085" FontSize="12" TextWrapping="Wrap" Margin="0,4,0,0"/>
      <StackPanel Orientation="Horizontal" Margin="0,8,0,0"><Button x:Name="Yes" Style="{StaticResource Main}" Content="Yes, go ahead"/><Button x:Name="No" Style="{StaticResource Plain}" Content="No" Margin="7,0,0,0" MinWidth="46"/></StackPanel>
    </StackPanel>
    <Grid x:Name="Talk" Grid.Row="2" Margin="11,9,11,9" Visibility="Collapsed">
      <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
      <TextBox x:Name="Say" Background="#07151a" Foreground="#e6f6f5" CaretBrush="#ffb900" BorderBrush="{StaticResource Line}" Padding="4,4" MaxLength="600"><TextBox.Template><ControlTemplate TargetType="TextBox"><Border x:Name="E" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1"><ScrollViewer x:Name="PART_ContentHost" Margin="{TemplateBinding Padding}"/></Border><ControlTemplate.Triggers><Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="E" Property="BorderBrush" Value="#ffb900"/></Trigger></ControlTemplate.Triggers></ControlTemplate></TextBox.Template></TextBox>
      <TextBlock x:Name="Hint" Text="Tell her something" Foreground="{StaticResource Dim}" Margin="8,0,0,0" VerticalAlignment="Center" IsHitTestVisible="False"/>
      <Button x:Name="Tell" Grid.Column="1" Style="{StaticResource Plain}" Content="Send" Margin="6,0,0,0"/>
    </Grid>
    <Grid x:Name="Stage" Grid.Row="3" Height="58" ClipToBounds="True" Background="#02070a">
      <Canvas><Image x:Name="View" Stretch="Fill" RenderOptions.BitmapScalingMode="HighQuality"/></Canvas>
      <Canvas x:Name="Marks" IsHitTestVisible="False">
        <Grid x:Name="Aim" Width="28" Height="28" Visibility="Collapsed">
          <Ellipse x:Name="Ring" Stroke="#ffb900" StrokeThickness="1.5" Width="14" Height="14" RenderTransformOrigin="0.5,0.5"><Ellipse.RenderTransform><ScaleTransform x:Name="Pulse"/></Ellipse.RenderTransform></Ellipse>
          <Path Stroke="#ffb900" StrokeThickness="1.5" Data="M14,1 L14,7 M14,21 L14,27 M1,14 L7,14 M21,14 L27,14"/>
        </Grid>
      </Canvas>
      <Border x:Name="Shade" VerticalAlignment="Bottom" Height="84" IsHitTestVisible="False"><Border.Background><LinearGradientBrush StartPoint="0,0" EndPoint="0,1"><GradientStop Color="#0004090c" Offset="0"/><GradientStop Color="#E004090c" Offset="0.4"/><GradientStop Color="#FA04090c" Offset="1"/></LinearGradientBrush></Border.Background></Border>
      <Border x:Name="Head" Cursor="SizeAll" Background="Transparent"/>
      <Border x:Name="Tools" VerticalAlignment="Top" Background="#E004090c" Opacity="0"><StackPanel Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,1,3,1">
        <Button x:Name="Word" Style="{StaticResource Bare}" FontSize="12" Content="Tell her" ToolTip="Tell her something while she works"/>
        <Button x:Name="Chat" Style="{StaticResource Bare}" FontSize="12" Content="Chat" ToolTip="Open the chat"/>
        <Button x:Name="Size" Style="{StaticResource Bare}" FontSize="12" Content="Bigger" ToolTip="Make the live view bigger or smaller"/>
        <Button x:Name="Hide" Style="{StaticResource Bare}" FontSize="12" Content="Hide" ToolTip="Hide this for now. Edith carries on, and you can follow her in the chat."/>
      </StackPanel></Border>
      <Grid VerticalAlignment="Bottom" Margin="8,0,10,9">
        <Grid.ColumnDefinitions><ColumnDefinition Width="Auto"/><ColumnDefinition/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
        <Grid Width="34" Height="40" IsHitTestVisible="False" VerticalAlignment="Bottom">
          <Image x:Name="Face" Stretch="UniformToFill" RenderOptions.BitmapScalingMode="HighQuality"/>
          <Path Stroke="{DynamicResource Neon}" StrokeThickness="1" Data="M0.5,0.5 L33.5,0.5 L33.5,33.5 L27.5,39.5 L0.5,39.5 Z"/>
          <Grid.Clip><PathGeometry Figures="M0,0 L34,0 L34,34 L28,40 L0,40 Z"/></Grid.Clip>
        </Grid>
        <StackPanel Grid.Column="1" Margin="9,0,8,0" VerticalAlignment="Center" IsHitTestVisible="False">
          <TextBlock x:Name="Status" TextWrapping="NoWrap" TextTrimming="CharacterEllipsis" Text="Connecting"/>
          <TextBlock x:Name="Where" FontSize="11.5" Foreground="{DynamicResource Neon}" TextTrimming="CharacterEllipsis" Margin="0,1,0,0"/>
        </StackPanel>
        <StackPanel Grid.Column="2" Orientation="Horizontal" VerticalAlignment="Center">
          <Button x:Name="Pause" Style="{StaticResource Icon}" AutomationProperties.Name="Pause" ToolTip="Pause. The mouse is yours."><Path x:Name="PauseIcon" Fill="{Binding Foreground, RelativeSource={RelativeSource AncestorType=Button}}" Data="M0,0 L3,0 L3,10 L0,10 Z M6,0 L9,0 L9,10 L6,10 Z"/></Button>
          <Button x:Name="Stop" Style="{StaticResource Icon}" Foreground="#ff6a5c" AutomationProperties.Name="Stop" ToolTip="Stop. End this task now." Margin="5,0,0,0"><Path x:Name="StopIcon" Fill="{Binding Foreground, RelativeSource={RelativeSource AncestorType=Button}}" Stroke="{Binding Foreground, RelativeSource={RelativeSource AncestorType=Button}}" StrokeThickness="1" Data="M0,0 L9,0 L9,9 L0,9 Z"/></Button>
        </StackPanel>
      </Grid>
      <StackPanel x:Name="Wave" Orientation="Horizontal" VerticalAlignment="Bottom" Height="2" IsHitTestVisible="False"/>
    </Grid>
    <Canvas Grid.RowSpan="4" IsHitTestVisible="False"><Path x:Name="Edge" Stroke="#2b565e" StrokeThickness="1"/></Canvas>
  </Grid>
</Window>
'@
$code = @'
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Web.Script.Serialization;
using System.Windows; using System.Windows.Automation; using System.Windows.Controls; using System.Windows.Input; using System.Windows.Interop; using System.Windows.Markup; using System.Windows.Media; using System.Windows.Media.Animation; using System.Windows.Media.Imaging; using System.Windows.Shapes; using System.Windows.Threading;
public class EdithLive {
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr h, uint a);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleBitmap(IntPtr dc, int w, int h);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int m);
  [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int sw, int sh, uint op);
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }

  Window win; IntPtr me; string folder; TextWriter outp; readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  Image view, face; TextBlock status, where, hint; StackPanel steps, wave, ask; FrameworkElement tools, talk, frame; System.Windows.Shapes.Path pauseIcon, stopIcon; string place = "", more = ""; FrameworkElement aim, stage; ScaleTransform pulse; Button pause, yes, no, stop, size, tell; TextBox say; System.Windows.Shapes.Path edge;
  IntPtr target; string state = "busy", doing = "", askId = "", look = ""; DateTime since = DateTime.Now, guard = DateTime.MinValue, leave = DateTime.MaxValue; bool paused, free, placing, calm, right, big, inChat; double[] mark;
  readonly Dictionary<string, BitmapImage> faces = new Dictionary<string, BitmapImage>(); readonly Random random = new Random();

  T Get<T>(string name) where T : class { return win.FindName(name) as T; }
  static Brush Ink(string c) { var b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(c)); b.Freeze(); return b; }
  void Tell(string key, object value, string key2, object value2) { var d = new Dictionary<string, object>(); d[key] = value; if (key2 != null) d[key2] = value2; lock (outp) { outp.WriteLine(json.Serialize(d)); outp.Flush(); } }

  public static void Run(string xaml, string folder) { new EdithLive().Start(xaml, folder); }
  void Start(string xaml, string dir) {
    folder = dir; outp = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); calm = !SystemParameters.ClientAreaAnimation;
    win = (Window)XamlReader.Parse(xaml);
    view = Get<Image>("View"); face = Get<Image>("Face"); status = Get<TextBlock>("Status"); where = Get<TextBlock>("Where"); tools = Get<FrameworkElement>("Tools"); talk = Get<FrameworkElement>("Talk"); frame = Get<FrameworkElement>("Frame"); pauseIcon = Get<System.Windows.Shapes.Path>("PauseIcon"); stopIcon = Get<System.Windows.Shapes.Path>("StopIcon"); hint = Get<TextBlock>("Hint"); steps = Get<StackPanel>("Steps"); wave = Get<StackPanel>("Wave"); ask = Get<StackPanel>("Ask");
    aim = Get<FrameworkElement>("Aim"); stage = Get<FrameworkElement>("Stage"); pulse = Get<ScaleTransform>("Pulse"); pause = Get<Button>("Pause"); yes = Get<Button>("Yes"); no = Get<Button>("No"); stop = Get<Button>("Stop"); size = Get<Button>("Size"); tell = Get<Button>("Tell"); say = Get<TextBox>("Say"); edge = Get<System.Windows.Shapes.Path>("Edge");
    AutomationProperties.SetName(say, "Tell Edith something");
    for (int i = 0; i < 40; i++) { var r = new Rectangle { Width = 11, Height = 2, Margin = new Thickness(0, 0, 2, 0) }; r.SetResourceReference(Shape.FillProperty, "Neon"); wave.Children.Add(r); }
    Face("reading");

    win.SourceInitialized += delegate { me = new WindowInteropHelper(win).Handle; Quiet(true); SetWindowDisplayAffinity(me, 0x11); };
    win.SizeChanged += (o, e) => { if (free && e.PreviousSize.Height > 0) win.Top += e.PreviousSize.Height - e.NewSize.Height; double w = win.ActualWidth, h = win.ActualHeight, c = 14; var g = Geometry.Parse(String.Format(System.Globalization.CultureInfo.InvariantCulture, "M0.5,0.5 L{0},0.5 L{0},{1} L{2},{3} L0.5,{3} Z", w - 0.5, h - c, w - c, h - 0.5)); edge.Data = g; frame.Clip = g; Fit(); Place(); };
    win.MouseEnter += delegate { Fold(); }; win.MouseLeave += delegate { Fold(); };
    Get<Button>("Word").Click += delegate { bool open = talk.Visibility != Visibility.Visible; talk.Visibility = open ? Visibility.Visible : Visibility.Collapsed; if (open) { Quiet(false); SetForegroundWindow(me); win.Activate(); say.Focus(); } };
    // Edith's own code may push it to the other side when it covers something she needs.
    win.LocationChanged += delegate { if (!placing && !free) right = win.Left + win.ActualWidth / 2 > SystemParameters.WorkArea.Left + SystemParameters.WorkArea.Width / 2; };
    Get<Border>("Head").MouseLeftButtonDown += delegate { free = true; try { win.DragMove(); } catch (InvalidOperationException) { } };
    pause.Click += delegate { if (DateTime.Now < guard) return; Tell("press", paused ? "resume" : "pause", null, null); };
    stop.Click += delegate { Tell("press", state == "done" ? "close" : "stop", null, null); if (state == "done") win.Close(); };
    Get<Button>("Chat").Click += delegate { Tell("press", "chat", null, null); };
    Get<Button>("Hide").Click += delegate { Tell("press", "close", null, null); win.Close(); };
    size.Click += delegate { big = !big; win.Width = big ? 520 : 252; Fold(); steps.Visibility = big && steps.Children.Count > 0 ? Visibility.Visible : Visibility.Collapsed; size.Content = big ? "Smaller" : "Bigger"; };
    yes.Click += delegate { if (inChat) { Tell("press", "chat", null, null); return; } if (DateTime.Now >= guard && askId != "") Answer(true); };
    no.Click += delegate { if (askId != "") Answer(false); };
    // The window only takes the keyboard when the user clicks in the box to type.
    say.PreviewMouseDown += delegate { Quiet(false); SetForegroundWindow(me); win.Activate(); say.Focus(); };
    say.LostKeyboardFocus += delegate { Quiet(true); };
    say.TextChanged += delegate { hint.Visibility = say.Text == "" ? Visibility.Visible : Visibility.Collapsed; };
    say.PreviewKeyDown += (o, e) => { if (e.Key == Key.Enter) { e.Handled = true; Say(); } };
    tell.Click += delegate { Say(); };
    win.Closed += delegate { win.Dispatcher.InvokeShutdown(); };

    var beat = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(300) }; beat.Tick += delegate { Beat(); }; beat.Start();
    var reader = new Thread(() => { var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string line; while ((line = input.ReadLine()) != null) { string l = line; win.Dispatcher.BeginInvoke(new Action(() => { try { Take(json.Deserialize<Dictionary<string, object>>(l)); } catch (Exception e) { Tell("error", e.Message, null, null); } })); } win.Dispatcher.BeginInvoke(new Action(() => win.Close())); });
    reader.IsBackground = true; reader.Start();
    win.Show(); Tell("ready", true, null, null); Dispatcher.Run();
  }
  // A strip when there is nothing to see. The bottom stays where it is, so the buttons never move away from the mouse.
  void Fold() {
    bool over = win.IsMouseOver && state != "asking", strip = !big && (view.Source == null || state == "done" || state == "asking");
    tools.Opacity = over ? 1 : 0; tools.IsHitTestVisible = over; var show = strip ? Visibility.Hidden : Visibility.Visible; view.Visibility = show; Get<Canvas>("Marks").Visibility = show;
    double h = big ? 310 : strip ? (over ? 84 : 58) : 136; if (stage.Height != h) stage.Height = h;
  }
  void Quiet(bool on) { int s = GetWindowLong(me, -20) | 0x80; SetWindowLong(me, -20, on ? s | 0x08000000 : s & ~0x08000000); }
  void Place() {
    var a = SystemParameters.WorkArea; placing = true;
    if (!free) { win.Left = right ? a.Right - win.ActualWidth - 14 : a.Left + 14; win.Top = a.Bottom - win.ActualHeight - 14; }
    if (win.Top + win.ActualHeight > a.Bottom) win.Top = a.Bottom - win.ActualHeight; if (win.Top < a.Top) win.Top = a.Top;
    placing = false;
  }
  void Say() { string t = say.Text.Trim(); if (t == "") return; say.Text = ""; talk.Visibility = Visibility.Collapsed; Tell("say", t, null, null); Quiet(true); Step("You: " + t, true); }
  void Answer(bool ok) { string id = askId; askId = ""; ask.Visibility = Visibility.Collapsed; Tell("answer", ok, "id", id); State("busy", ok ? "Going ahead" : "Left alone"); }
  void Face(string name) {
    if (look == name) return; look = name; BitmapImage b;
    if (!faces.TryGetValue(name, out b)) { string f = System.IO.Path.Combine(folder, "live-" + name + ".jpg"); if (!File.Exists(f)) return; b = new BitmapImage(); b.BeginInit(); b.CacheOption = BitmapCacheOption.OnLoad; b.DecodePixelWidth = 152; b.UriSource = new Uri(f); b.EndInit(); b.Freeze(); faces[name] = b; }
    face.Source = b; if (!calm) { var m = new TranslateTransform(); face.RenderTransform = m; var tear = new DoubleAnimationUsingKeyFrames { Duration = TimeSpan.FromMilliseconds(260) }; double[] at = { 3, -4, 1, 0 }; for (int i = 0; i < 4; i++) tear.KeyFrames.Add(new DiscreteDoubleKeyFrame(at[i], TimeSpan.FromMilliseconds(i * 80))); m.BeginAnimation(TranslateTransform.XProperty, tear); }
  }
  void State(string name, string text) {
    state = name; if (text != doing) { doing = text; since = DateTime.Now; }
    // The first sentence is the line you read; the rest goes under it.
    bool over = name == "done" || name == "error"; int cut = over ? -1 : text.IndexOf(". "); status.Text = cut > 0 ? text.Substring(0, cut) : text.TrimEnd('.'); more = cut > 0 ? text.Substring(cut + 2) : ""; status.ToolTip = text;
    status.TextWrapping = over ? TextWrapping.Wrap : TextWrapping.NoWrap; status.MaxHeight = over ? 34 : 20; Under();
    win.Resources["Neon"] = Ink(name == "asking" || name == "paused" ? "#ffb900" : name == "error" ? "#ff4d3d" : name == "done" ? "#4fe9f0" : "#ff6fb5");
    Face(name == "done" ? "wink" : name == "asking" ? "talking" : name == "paused" ? "calm" : "reading");
    pause.Visibility = over ? Visibility.Collapsed : Visibility.Visible; pause.IsEnabled = name != "asking";
    pauseIcon.Data = Geometry.Parse(paused ? "M0,0 L9,5 L0,10 Z" : "M0,0 L3,0 L3,10 L0,10 Z M6,0 L9,0 L9,10 L6,10 Z"); pause.ToolTip = paused ? "Carry on" : "Pause. The mouse is yours."; AutomationProperties.SetName(pause, paused ? "Carry on" : "Pause");
    stopIcon.Data = Geometry.Parse(over ? "M0,0 L8,8 M8,0 L0,8" : "M0,0 L9,0 L9,9 L0,9 Z"); stop.ToolTip = over ? "Close" : "Stop. End this task now."; AutomationProperties.SetName(stop, over ? "Close" : "Stop"); if (name == "error") state = "done"; Fold();
  }
  void Under() { int s = (int)(DateTime.Now - since).TotalSeconds; string t = more != "" ? more : place; if (state == "busy" && s > 2) t = (t == "" ? "" : t + ", ") + s + "s"; where.Text = t; where.Visibility = t == "" || state == "done" ? Visibility.Collapsed : Visibility.Visible; }
  void Step(string text, bool user) {
    foreach (UIElement old in steps.Children) ((TextBlock)old).Foreground = Ink("#a3bfc1");
    steps.Children.Add(new TextBlock { Text = text, TextTrimming = TextTrimming.CharacterEllipsis, Foreground = Ink(user ? "#ffb900" : "#4fe9f0"), Margin = new Thickness(0, 1, 0, 1), ToolTip = text }); while (steps.Children.Count > 3) steps.Children.RemoveAt(0); if (big) steps.Visibility = Visibility.Visible;
  }
  static string Str(Dictionary<string, object> m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : ""; }
  void Take(Dictionary<string, object> m) {
    object v;
    if (m.ContainsKey("state")) { if (!paused && askId == "") State(Str(m, "state"), Str(m, "text")); }
    if (m.ContainsKey("step")) { string s = Str(m, "step"); Step(s, false); if (!paused && askId == "") State("busy", s); if (target != IntPtr.Zero) Ping(); }
    if (m.ContainsKey("window")) { target = new IntPtr(Convert.ToInt64(m["window"])); mark = null; place = Str(m, "title"); Under(); }
    if (m.ContainsKey("frame")) { target = IntPtr.Zero; place = Str(m, "title"); Under(); var b = new BitmapImage(); b.BeginInit(); b.CacheOption = BitmapCacheOption.OnLoad; b.StreamSource = new MemoryStream(Convert.FromBase64String(Str(m, "frame"))); b.EndInit(); b.Freeze(); Show(b); Aim(); }
    if (m.TryGetValue("mark", out v)) { var a = v as System.Collections.ArrayList; if (a != null && a.Count == 2) { mark = new[] { Convert.ToDouble(a[0]), Convert.ToDouble(a[1]) }; Aim(); Ping(); } }
    if (m.ContainsKey("paused")) { paused = Convert.ToBoolean(m["paused"]); guard = DateTime.Now.AddMilliseconds(900); State(paused ? "paused" : "busy", Str(m, "text")); }
    if (m.TryGetValue("ask", out v)) {
      var a = v as Dictionary<string, object>;
      if (a == null) { askId = ""; ask.Visibility = Visibility.Collapsed; if (state == "asking") State("busy", "Working"); }
      else {
        askId = Str(a, "id"); inChat = a.ContainsKey("inChat") && Convert.ToBoolean(a["inChat"]); Get<TextBlock>("AskTitle").Text = Str(a, "title"); Get<TextBlock>("AskText").Text = Str(a, "after"); var w = Get<TextBlock>("AskWarn"); w.Text = Str(a, "warn"); w.Visibility = w.Text == "" ? Visibility.Collapsed : Visibility.Visible;
        Get<ScrollViewer>("AskMore").ScrollToTop(); yes.Content = Str(a, "yes"); bool bad = Str(a, "kind") == "submit"; yes.Background = Ink(bad ? "#ff4d3d" : "#ffb900"); guard = DateTime.Now.AddMilliseconds(700); ask.Visibility = Visibility.Visible; State("asking", "Waiting for you");
      }
    }
    if (m.ContainsKey("done")) { paused = false; askId = ""; ask.Visibility = Visibility.Collapsed; State(Str(m, "bad") == "True" ? "error" : "done", Str(m, "done")); leave = DateTime.Now.AddSeconds(12); } else if (!m.ContainsKey("frame")) leave = DateTime.MaxValue;
    if (m.ContainsKey("save")) { win.UpdateLayout(); var r = new RenderTargetBitmap((int)(win.ActualWidth * 1.5), (int)(win.ActualHeight * 1.5), 144, 144, PixelFormats.Pbgra32); r.Render((Visual)win.Content); var e = new PngBitmapEncoder(); e.Frames.Add(BitmapFrame.Create(r)); using (var f = File.Create(Str(m, "save"))) e.Save(f); Tell("saved", true, null, null); }
  }
  void Show(BitmapSource b) { bool first = view.Source == null; view.Source = b; if (first) Fold(); Fit(); }
  // Small: a close-up that follows what she is doing. Bigger: the whole window.
  void Fit() {
    var b = view.Source as BitmapSource; double W = stage.ActualWidth, H = stage.ActualHeight; if (b == null || W < 2 || H < 2) return;
    // Only follow a spot that is really on the picture; otherwise show the top of the window at full width.
    bool on = mark != null && mark[0] >= 0 && mark[0] <= 1 && mark[1] >= 0 && mark[1] <= 1;
    double w = b.PixelWidth, h = b.PixelHeight, s = big ? Math.Min(W / w, H / h) : on ? Math.Max(W / w, H / h) * 1.5 : W / w; w *= s; h *= s;
    double cx = on ? mark[0] : 0, cy = on ? mark[1] : 0, x = w <= W ? (W - w) / 2 : Math.Max(W - w, Math.Min(0, W / 2 - cx * w)), y = big ? (H - h) / 2 : Math.Min(0, Math.Max(H * 0.6 - h, H * 0.32 - cy * h));
    view.Width = w; view.Height = h; Canvas.SetLeft(view, x); Canvas.SetTop(view, y);
    aim.Visibility = on ? Visibility.Visible : Visibility.Collapsed; if (on) { Canvas.SetLeft(aim, x + mark[0] * w - 14); Canvas.SetTop(aim, y + mark[1] * h - 14); }
  }
  void Aim() { Fit(); }
  void Ping() { if (calm) return; var a = new DoubleAnimation(1.9, 1, TimeSpan.FromMilliseconds(420)); pulse.BeginAnimation(ScaleTransform.ScaleXProperty, a); pulse.BeginAnimation(ScaleTransform.ScaleYProperty, a); }
  // Copies the part of the screen where the window she is using sits. Nothing is saved.
  void Grab() {
    RECT r; if (target == IntPtr.Zero || !IsWindow(target) || IsIconic(target) || DwmGetWindowAttribute(target, 9, out r, 16) != 0) return;
    int x = Math.Max(0, r.L), y = Math.Max(0, r.T), w = Math.Min(GetSystemMetrics(0), r.R) - x, h = Math.Min(GetSystemMetrics(1), r.B) - y; if (w < 20 || h < 20) return;
    double k = Math.Min(1.0, (big ? 1000.0 : 560.0) / w); int sw = (int)(w * k), sh = (int)(h * k);
    IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), bmp = CreateCompatibleBitmap(screen, sw, sh), old = SelectObject(dc, bmp);
    try { SetStretchBltMode(dc, 4); if (StretchBlt(dc, 0, 0, sw, sh, screen, x, y, w, h, 0x00CC0020)) { SelectObject(dc, old); var b = new FormatConvertedBitmap(Imaging.CreateBitmapSourceFromHBitmap(bmp, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions()), PixelFormats.Bgr32, null, 0); b.Freeze(); Show(b); } }
    finally { DeleteObject(bmp); DeleteDC(dc); ReleaseDC(IntPtr.Zero, screen); }
    POINT p; if (GetCursorPos(out p)) { mark = new[] { (p.X - x) / (double)w, (p.Y - y) / (double)h }; Aim(); }
  }
  void Beat() {
    if (state != "done") try { Grab(); } catch (Exception) { }
    if (state == "busy") Under();
    foreach (Rectangle r in wave.Children) r.Opacity = state == "busy" && !calm ? (random.NextDouble() < 0.3 ? 1 : 0.22) : state == "paused" ? 0.35 : 1;
    if (state == "done" && DateTime.Now > leave) { if (win.IsMouseOver || say.IsKeyboardFocused || say.Text != "") leave = DateTime.Now.AddSeconds(5); else { Tell("press", "close", null, null); win.Close(); } }
  }
}
'@
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Web.Extensions, UIAutomationTypes
Add-Type -TypeDefinition $code -ReferencedAssemblies PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Web.Extensions, UIAutomationTypes, System.Core
[EdithLive]::Run($xaml, $PSScriptRoot)
