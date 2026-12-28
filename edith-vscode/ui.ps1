# Edith's eyes and hands for Windows apps. Started by apps.js, which decides what is allowed; this part also refuses password boxes itself.
# Reads one JSON request per line and answers with one JSON line. Ends when its input closes.
$ErrorActionPreference = 'Stop'
$code = @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Linq;
using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Automation; using System.Windows.Media.Imaging;
public static class EdithUi {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l); delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT m; [FieldOffset(0)] public KEYBDINPUT k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

  public class Win { public IntPtr H; public string Title, Process, Class; public uint Pid; public bool Min; }
  // Each button keeps its number for as long as its window is looked at, so an old number never means a new thing.
  static Dictionary<int, AutomationElement> found = new Dictionary<int, AutomationElement>();
  static Dictionary<string, int> byId = new Dictionary<string, int>(), byLook = new Dictionary<string, int>();
  static IntPtr numbered; static int nextN = 1;
  static Win current; static POINT mine;

  public static void Init() { try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { } }

  static List<Win> All() {
    var list = new List<Win>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      var t = new StringBuilder(400); GetWindowText(h, t, 400); if (t.Length == 0) return true;
      var c = new StringBuilder(200); GetClassName(h, c, 200);
      if (c.ToString() == "Progman" || c.ToString() == "WorkerW") return true;
      uint pid; GetWindowThreadProcessId(h, out pid); string name = ""; try { name = Process.GetProcessById((int)pid).ProcessName; } catch { }
      if (name == "ApplicationFrameHost") { try { var core = AutomationElement.FromHandle(h).FindFirst(TreeScope.Children, new PropertyCondition(AutomationElement.ClassNameProperty, "Windows.UI.Core.CoreWindow")); if (core != null) name = Process.GetProcessById(core.Current.ProcessId).ProcessName; } catch { } }
      if (name == "TextInputHost") return true;
      list.Add(new Win { H = h, Title = t.ToString(), Process = name, Class = c.ToString(), Pid = pid, Min = IsIconic(h) });
      return true;
    }, IntPtr.Zero);
    return list;
  }
  static bool Hud(string title, string kind) { return title == "Edith live" && kind.StartsWith("HwndWrapper["); }
  static bool Edith(Win w) { return (w.Title == "Edith" && w.Class.StartsWith("Chrome_WidgetWin")) || Hud(w.Title, w.Class); }
  static Dictionary<string, object> Fail(string why) { return new Dictionary<string, object> { { "error", why } }; }
  public static object Windows() { return All().Where(w => !Edith(w)).Select(w => new Dictionary<string, object> { { "title", w.Title }, { "process", w.Process }, { "min", w.Min } }).ToList(); }

  static readonly ControlType[] Kinds = { ControlType.Button, ControlType.CheckBox, ControlType.ComboBox, ControlType.Edit, ControlType.Document, ControlType.Hyperlink, ControlType.ListItem, ControlType.MenuItem, ControlType.RadioButton, ControlType.TabItem, ControlType.TreeItem, ControlType.SplitButton, ControlType.Slider, ControlType.Spinner, ControlType.DataItem };

  public static object Look(string app, int max) {
    var all = All().Where(w => !Edith(w)).ToList();
    Win win = null;
    if (String.IsNullOrEmpty(app)) win = all.FirstOrDefault(w => !w.Min);
    else { string a = app.ToLowerInvariant(); win = all.FirstOrDefault(w => w.Process.ToLowerInvariant() == a) ?? all.FirstOrDefault(w => w.Title.ToLowerInvariant().Contains(a)) ?? all.FirstOrDefault(w => w.Process.ToLowerInvariant().Contains(a)); }
    if (win == null) return Fail("no window");
    if (win.Min) { ShowWindow(win.H, 9); Thread.Sleep(500); }
    current = win;
    AutomationElement root = AutomationElement.FromHandle(win.H);
    var cache = new CacheRequest(); cache.TreeScope = TreeScope.Element;
    foreach (var p in new AutomationProperty[] { AutomationElement.RuntimeIdProperty, AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.IsPasswordProperty, AutomationElement.IsEnabledProperty, AutomationElement.HelpTextProperty, AutomationElement.AutomationIdProperty, ValuePattern.ValueProperty, TogglePattern.ToggleStateProperty, SelectionItemPattern.IsSelectedProperty }) cache.Add(p);
    var kinds = Kinds.Select(k => (Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, k)).ToList(); kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
    if (win.Class.StartsWith("Chrome_WidgetWin") && Array.IndexOf(new[] { "chrome", "msedge", "brave", "opera", "vivaldi" }, win.Process.ToLowerInvariant()) < 0) kinds.Add(new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Group), new PropertyCondition(AutomationElement.IsKeyboardFocusableProperty, true), new PropertyCondition(AutomationElement.IsInvokePatternAvailableProperty, true)));
    var cond = new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new OrCondition(kinds.ToArray()));
    AutomationElementCollection hits = null;
    bool web = win.Class.StartsWith("Chrome_WidgetWin") || win.Class == "MozillaWindowClass";
    for (int go = 0; go < 4; go++) {
      using (cache.Activate()) hits = root.FindAll(TreeScope.Descendants, cond);
      if (hits.Count > 14 || go == 3 || (!web && go == 2)) break;
      if (web && go == 1 && !String.IsNullOrEmpty(app)) Front(); // a page describes itself only once asked, and only while it can be seen
      Thread.Sleep(500);
    }
    if (numbered != win.H) { numbered = win.H; nextN = 1; byId.Clear(); byLook.Clear(); }
    found.Clear(); var ids = new List<string>(); var looks = new List<string>(); var elements = new List<AutomationElement>(); var items = new List<Dictionary<string, object>>(); var text = new StringBuilder(); string url = ""; var seenText = new HashSet<string>(); int more = 0;
    foreach (AutomationElement e in hits) {
      try {
        var c = e.Cached; var r = c.BoundingRectangle; if (r.IsEmpty || r.Width < 3 || r.Height < 3) continue;
        string name = (c.Name ?? "").Trim();
        if (c.ControlType == ControlType.Text) { if (name.Length > 1 && text.Length < 9000 && seenText.Add(name)) text.Append(name).Append('\n'); continue; }
        bool pressable = c.ControlType == ControlType.Group;
        if (pressable && name == "") { var inner = e.FindFirst(TreeScope.Descendants, new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text), new NotCondition(new PropertyCondition(AutomationElement.NameProperty, "")))); if (inner != null) name = inner.Current.Name.Trim(); if (name == "") continue; }
        string value = ""; if (!c.IsPassword) try { object v = e.GetCachedPropertyValue(ValuePattern.ValueProperty, true); if (v is string) value = (string)v; } catch (InvalidOperationException) { }

        if (c.ControlType == ControlType.Edit && name.StartsWith("Address and search bar") && url == "") url = value;
        if (c.ControlType == ControlType.Hyperlink) value = "";
        if (c.ControlType == ControlType.Document && System.Text.RegularExpressions.Regex.IsMatch(value, "^(https?|file|chrome|edge|about):")) { if (url == "") url = value; continue; }
        if (System.Text.RegularExpressions.Regex.IsMatch(name, "^(Back|Forward) by (small|large) amount$")) continue; // parts of a scroll bar
        if (items.Count >= max) { more++; continue; }
        object t = e.GetCachedPropertyValue(TogglePattern.ToggleStateProperty, true), s = e.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty, true);
        string id = ""; try { var rid = e.GetCachedPropertyValue(AutomationElement.RuntimeIdProperty, true) as int[] ?? e.GetRuntimeId(); id = String.Join(".", rid); } catch { }
        ids.Add(id); looks.Add(c.ControlType.Id + "|" + name + "|" + c.AutomationId); elements.Add(e);
        items.Add(new Dictionary<string, object> { { "n", 0 }, { "type", pressable ? "Button" : c.ControlType.ProgrammaticName.Replace("ControlType.", "") }, { "name", name.Length > 0 ? name : (c.HelpText ?? "").Trim() }, { "id", c.AutomationId ?? "" }, { "value", value.Length > 300 ? value.Substring(0, 300) : value }, { "password", c.IsPassword }, { "off", !c.IsEnabled }, { "on", (t is ToggleState && (ToggleState)t == ToggleState.On) || (s is bool && (bool)s) } });
      } catch (ElementNotAvailableException) { } catch (InvalidOperationException) { }
    }
    // The same thing is known by its Windows id, or, when a page redraws itself, by its kind and name.
    var numbers = new int[items.Count]; var used = new HashSet<int>(); int old;
    for (int i = 0; i < items.Count; i++) if (ids[i] != "" && byId.TryGetValue(ids[i], out old) && used.Add(old)) numbers[i] = old;
    for (int i = 0; i < items.Count; i++) if (numbers[i] == 0) numbers[i] = byLook.TryGetValue(looks[i], out old) && used.Add(old) ? old : 0;
    for (int i = 0; i < items.Count; i++) if (numbers[i] == 0) numbers[i] = nextN++;
    byId.Clear(); byLook.Clear();
    for (int i = 0; i < items.Count; i++) { items[i]["n"] = numbers[i]; found[numbers[i]] = elements[i]; if (ids[i] != "") byId[ids[i]] = numbers[i]; if (!byLook.ContainsKey(looks[i])) byLook[looks[i]] = numbers[i]; }
    return new Dictionary<string, object> { { "title", win.Title }, { "process", win.Process }, { "hwnd", win.H.ToInt64() }, { "url", url }, { "items", items }, { "more", more }, { "text", text.ToString() }, { "others", all.Where(w => w != win).Take(8).Select(w => w.Title).ToList() } };
  }

  static uint PidOf(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  static bool Front() {
    if (!IsWindow(current.H)) return false;
    if (PidOf(GetForegroundWindow()) == current.Pid) return true;
    for (int i = 0; i < 4; i++) {
      Key(0x12, false); Key(0x12, true); // Windows lets a program come forward only after some input
      if (IsIconic(current.H)) ShowWindow(current.H, 9);
      SetForegroundWindow(current.H); Thread.Sleep(180);
      if (PidOf(GetForegroundWindow()) == current.Pid) return true;
    }
    return false;
  }
  static void Send(INPUT i) { SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static void Key(ushort vk, bool up) { var i = new INPUT { type = 1 }; i.u.k = new KEYBDINPUT { vk = vk, flags = (up ? 2u : 0u) | ((vk >= 0x21 && vk <= 0x28) ? 1u : 0u) }; Send(i); }
  static void Mouse(uint flags, int data) { var i = new INPUT { type = 0 }; i.u.m = new MOUSEINPUT { flags = flags, data = unchecked((uint)data) }; Send(i); }
  static void Glide(int x, int y) { POINT a; GetCursorPos(out a); for (int i = 1; i <= 10; i++) { SetCursorPos(a.X + (x - a.X) * i / 10, a.Y + (y - a.Y) * i / 10); Thread.Sleep(14); } GetCursorPos(out mine); }
  static bool Focused(out bool secret) { secret = false; try { var f = AutomationElement.FocusedElement; if (f == null) return false; secret = f.Current.IsPassword; return true; } catch { return false; } }

  [DllImport("wtsapi32.dll")] static extern bool WTSQuerySessionInformation(IntPtr server, int session, int what, out IntPtr data, out int size);
  [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr p);
  // While the lock screen is up, nothing can be clicked. Windows keeps a flag for it: 0 is locked, 1 is not.
  public static bool Locked() { IntPtr d; int n; if (!WTSQuerySessionInformation(IntPtr.Zero, -1, 25, out d, out n)) return false; try { return n >= 20 && Marshal.ReadInt32(d, 16) == 0; } finally { WTSFreeMemory(d); } }

  // The user's hand always wins.
  public static object Ready() {
    if (Locked()) return Fail("locked");
    POINT a, b; GetCursorPos(out a);
    for (int i = 0; i < 12; i++) { Thread.Sleep(350); GetCursorPos(out b); if (Math.Abs(a.X - b.X) + Math.Abs(a.Y - b.Y) < 4) { mine = b; GetAsyncKeyState(0x1B); return new Dictionary<string, object> { { "ok", true } }; } a = b; }
    return Fail("the user is using the mouse");
  }
  static bool Taken() { POINT p; GetCursorPos(out p); return Math.Abs(p.X - mine.X) + Math.Abs(p.Y - mine.Y) > 12 || (GetAsyncKeyState(0x1B) & 0x8001) != 0; }

  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
  // The live window steps aside when it covers the thing she needs.
  static bool Aside(int x, int y) {
    IntPtr h = GetAncestor(WindowFromPoint(new POINT { X = x, Y = y }), 2); if (h == IntPtr.Zero) return false;
    var t = new StringBuilder(64); GetWindowText(h, t, 64); var c = new StringBuilder(200); GetClassName(h, c, 200); if (!Hud(t.ToString(), c.ToString())) return false;
    RECT r; GetWindowRect(h, out r); int wide = GetSystemMetrics(0), w = r.R - r.L; bool left = r.L + w / 2 < wide / 2;
    SetWindowPos(h, IntPtr.Zero, left ? wide - w - 14 : 14, r.T, 0, 0, 0x15); Thread.Sleep(120); return true;
  }
  static string Point(int n, out int x, out int y) {
    x = y = 0; AutomationElement e; if (!found.TryGetValue(n, out e)) return "there is no number " + n;
    try {
      if (e.Current.IsOffscreen) { object s; if (e.TryGetCurrentPattern(ScrollItemPattern.Pattern, out s)) { ((ScrollItemPattern)s).ScrollIntoView(); Thread.Sleep(250); } }
      var r = e.Current.BoundingRectangle; if (r.IsEmpty) return "that is not on the screen any more";
      x = (int)(r.X + r.Width / 2); y = (int)(r.Y + r.Height / 2);
      System.Windows.Point p; if (e.TryGetClickablePoint(out p)) { x = (int)p.X; y = (int)p.Y; }
      Aside(x, y); var at = AutomationElement.FromPoint(new System.Windows.Point(x, y));
      if (at == null || (uint)at.Current.ProcessId != (uint)e.Current.ProcessId) return "another window is covering that";
      return null;
    } catch (ElementNotAvailableException) { return "that is not there any more"; }
  }
  public static object Click(int n, string how) {
    if (current == null) return Fail("look first"); if (Taken()) return Fail("taken"); bool front = Front();
    int x, y; string why = Point(n, out x, out y); if (why != null) return Fail(why);
    Glide(x, y);
    if (Point(n, out x, out y) != null || (front && PidOf(GetForegroundWindow()) != current.Pid)) return Fail("another window came to the front");
    if (how == "right") { Mouse(8, 0); Mouse(16, 0); }
    else for (int i = 0; i < (how == "double" ? 2 : 1); i++) { Mouse(2, 0); Mouse(4, 0); Thread.Sleep(60); }
    Thread.Sleep(350); return new Dictionary<string, object> { { "ok", true } };
  }
  public static object Type(int n, string text) {
    object c = Click(n, "click"); if (((Dictionary<string, object>)c).ContainsKey("error")) return c;
    bool secret; if (!Focused(out secret)) return Fail("nothing took the typing"); if (secret) return Fail("password");
    var e = found[n]; object v;
    if ((e.Current.ControlType == ControlType.Edit || e.Current.ControlType == ControlType.ComboBox) && e.TryGetCurrentPattern(ValuePattern.Pattern, out v) && ((ValuePattern)v).Current.Value.Length > 0 && ((ValuePattern)v).Current.Value.Length < 200 && !((ValuePattern)v).Current.Value.Contains("\n")) { Key(0x11, false); Key(0x41, false); Key(0x41, true); Key(0x11, true); Thread.Sleep(60); }
    foreach (char ch in text) {
      if (Taken()) return Fail("taken");
      if (PidOf(GetForegroundWindow()) != current.Pid) return Fail("another window came to the front");
      if (ch == '\n') { Key(0x0D, false); Key(0x0D, true); }
      else foreach (uint up in new uint[] { 0, 2 }) { var i = new INPUT { type = 1 }; i.u.k = new KEYBDINPUT { scan = ch, flags = 4 | up }; Send(i); }
      Thread.Sleep(9);
    }
    Thread.Sleep(200); return new Dictionary<string, object> { { "ok", true } };
  }
  // YouTube's Skip button, and nothing else: it must be called Skip, sit in the user's own browser window with this title, and be uncovered.
  // The user's hand wins: nothing happens while they type or move the mouse. Afterwards the mouse and the window they were in are put back.
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUT l);
  static uint Idle() { var l = new LASTINPUT { size = 8 }; return GetLastInputInfo(ref l) ? unchecked((uint)Environment.TickCount - l.time) : 0; }
  static string Plain(string s) { return System.Text.RegularExpressions.Regex.Replace(s ?? "", "\\s+", " ").Trim(); }
  static bool IsSkip(string s) { return System.Text.RegularExpressions.Regex.IsMatch(Plain(s), "^skip( ads?)?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase); }
  static bool SkipAt(IntPtr window, int x, int y) {
    if (GetAncestor(WindowFromPoint(new POINT { X = x, Y = y }), 2) != window) return false;
    try { var e = AutomationElement.FromPoint(new System.Windows.Point(x, y)); for (int i = 0; e != null && i < 5; i++) { if (e.Current.ControlType == ControlType.Button) return IsSkip(e.Current.Name); e = TreeWalker.RawViewWalker.GetParent(e); } } catch (ElementNotAvailableException) { }
    return false;
  }
  public static object Skip(string title) {
    if (Locked()) return Fail("locked");
    string t = Plain(title); if (t.Length > 60) t = t.Substring(0, 60); if (t.Length < 3) return Fail("no title");
    var win = All().FirstOrDefault(w => !w.Min && Array.IndexOf(new[] { "chrome", "msedge", "brave" }, w.Process.ToLowerInvariant()) >= 0 && Plain(w.Title).StartsWith(t));
    if (win == null) return Fail("that tab is not the one on the screen");
    IntPtr before = GetForegroundWindow(); uint calm = before == win.H ? 700u : 3000u;
    if (Idle() < calm) return Fail("busy");
    var root = AutomationElement.FromHandle(win.H); AutomationElement b = null; System.Windows.Rect r = System.Windows.Rect.Empty;
    var names = new[] { "Skip", "Skip ad", "Skip ads" }.Select(n => (Condition)new PropertyCondition(AutomationElement.NameProperty, n, PropertyConditionFlags.IgnoreCase)).ToArray();
    var what = new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button), new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new OrCondition(names));
    for (int i = 0; i < 6 && b == null; i++) { if (i > 0) Thread.Sleep(250); b = root.FindFirst(TreeScope.Descendants, what); }
    if (b == null) return Fail("no Skip button was found on the screen");
    try { r = b.Current.BoundingRectangle; } catch (ElementNotAvailableException) { return Fail("the button went away"); }
    if (r.IsEmpty || r.Width < 10 || r.Height < 10 || r.Width > 500 || r.Height > 200) return Fail("the button is not where it can be pressed");
    int x = (int)(r.X + r.Width / 2), y = (int)(r.Y + r.Height / 2);
    Aside(x, y); if (!SkipAt(win.H, x, y)) return Fail("something is covering the button");
    if (Idle() < calm || (GetAsyncKeyState(1) & 0x8000) != 0) return Fail("busy");
    POINT was, p; GetCursorPos(out was); int lx = was.X, ly = was.Y;
    for (int i = 1; i <= 8; i++) {
      GetCursorPos(out p); if (Math.Abs(p.X - lx) + Math.Abs(p.Y - ly) > 4) return Fail("busy");
      SetCursorPos(was.X + (x - was.X) * i / 8, was.Y + (y - was.Y) * i / 8); GetCursorPos(out p); lx = p.X; ly = p.Y; Thread.Sleep(12);
    }
    GetCursorPos(out p); if (Math.Abs(p.X - x) + Math.Abs(p.Y - y) > 4) return Fail("busy");
    if (!SkipAt(win.H, x, y)) { SetCursorPos(was.X, was.Y); return Fail("something is covering the button"); }
    Mouse(2, 0); Mouse(4, 0); Thread.Sleep(90);
    GetCursorPos(out p); if (Math.Abs(p.X - x) + Math.Abs(p.Y - y) <= 4) SetCursorPos(was.X, was.Y);
    if (before != win.H && IsWindow(before)) for (int i = 0; i < 3 && GetForegroundWindow() != before; i++) { if (i > 0) { Key(0x12, false); Key(0x12, true); } SetForegroundWindow(before); Thread.Sleep(80); }
    return new Dictionary<string, object> { { "ok", true } };
  }

  static readonly Dictionary<string, ushort> Keys = new Dictionary<string, ushort> { { "enter", 0x0D }, { "tab", 0x09 }, { "escape", 0x1B }, { "esc", 0x1B }, { "up", 0x26 }, { "down", 0x28 }, { "left", 0x25 }, { "right", 0x27 }, { "pageup", 0x21 }, { "pagedown", 0x22 }, { "home", 0x24 }, { "end", 0x23 }, { "backspace", 0x08 }, { "f5", 0x74 } };
  public static object Press(string key) {
    if (current == null) return Fail("look first"); if (Taken()) return Fail("taken"); if (!Front()) return Fail("that window could not be brought to the front");
    string k = key.ToLowerInvariant().Replace(" ", ""); bool ctrl = k.StartsWith("ctrl+"); if (ctrl) k = k.Substring(5);
    ushort vk; if (ctrl && k.Length == 1 && "sczyfnaotlk".IndexOf(k[0]) >= 0) vk = (ushort)Char.ToUpperInvariant(k[0]); else if (!ctrl && Keys.ContainsKey(k)) vk = Keys[k]; else return Fail("that key is not one you may press");
    if (ctrl) Key(0x11, false); Key(vk, false); Key(vk, true); if (ctrl) Key(0x11, true);
    Thread.Sleep(350); GetAsyncKeyState(0x1B); return new Dictionary<string, object> { { "ok", true } };
  }
  public static object Scroll(int clicks) {
    if (current == null) return Fail("look first"); if (Taken()) return Fail("taken"); if (!Front()) return Fail("that window could not be brought to the front");
    var r = AutomationElement.FromHandle(current.H).Current.BoundingRectangle; Glide((int)(r.X + r.Width / 2), (int)(r.Y + r.Height / 2));
    for (int i = 0; i < Math.Abs(clicks); i++) { Mouse(0x800, clicks > 0 ? 120 : -120); Thread.Sleep(40); }
    Thread.Sleep(300); return new Dictionary<string, object> { { "ok", true } };
  }

  static string Jpeg(Bitmap b, int max) {
    double k = Math.Min(1.0, max / (double)Math.Max(b.Width, b.Height));
    using (var small = new Bitmap(Math.Max(1, (int)(b.Width * k)), Math.Max(1, (int)(b.Height * k)))) {
      using (var g = Graphics.FromImage(small)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(b, 0, 0, small.Width, small.Height); }
      using (var m = new MemoryStream()) { var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 82L); small.Save(m, ImageCodecInfo.GetImageEncoders().First(c => c.MimeType == "image/jpeg"), p); return Convert.ToBase64String(m.ToArray()); }
    }
  }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, out RECT r, uint c);
  static Bitmap told, latest; // the last screen she was sent, and the newest one. Kept in memory only.
  public static object Sent() { if (latest != null) { if (told != null && told != latest) told.Dispose(); told = latest; } return new Dictionary<string, object> { { "ok", true } }; }
  static int[] Pixels(Bitmap b) { var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb); try { var p = new int[b.Width * b.Height]; Marshal.Copy(d.Scan0, p, 0, p.Length); return p; } finally { b.UnlockBits(d); } }
  // A box around each spot that differs. The taskbar is left out: its clock always changes.
  public static List<Rectangle> Changed(Bitmap a, Bitmap b, int bottom) {
    int[] p = Pixels(a), q = Pixels(b); int w = a.Width, h = Math.Min(a.Height, bottom), T = 32; var boxes = new List<Rectangle>();
    for (int ty = 0; ty < h; ty += T) for (int tx = 0; tx < w; tx += T) {
      int n = 0;
      for (int y = ty; y < Math.Min(h, ty + T) && n < 6; y++) for (int x = tx; x < Math.Min(w, tx + T); x++) { int c = p[y * w + x], d = q[y * w + x]; if (c != d && Math.Abs((c & 255) - (d & 255)) + Math.Abs((c >> 8 & 255) - (d >> 8 & 255)) + Math.Abs((c >> 16 & 255) - (d >> 16 & 255)) > 30) n++; }
      if (n >= 6) boxes.Add(Rectangle.FromLTRB(tx, ty, Math.Min(w, tx + T), Math.Min(h, ty + T)));
    }
    // Spots close to each other become one.
    for (bool again = true; again;) {
      again = false; var next = new List<Rectangle>();
      foreach (var b0 in boxes) { var near = b0; near.Inflate(80, 80); int i = next.FindIndex(x => x.IntersectsWith(near)); if (i < 0) next.Add(b0); else { next[i] = Rectangle.Union(next[i], b0); again = true; } }
      boxes = next;
    }
    return boxes.OrderBy(x => x.Y).ToList();
  }
  // A picture of the main screen, with Edith's own window out of the way for a moment.
  public static object Shot(int max, bool onlyNew) {
    if (Locked()) return Fail("the computer is locked");
    var hers = All().Where(w => Edith(w) && !w.Min && !Hud(w.Title, w.Class)).ToList(); // the live window never shows in pictures
    foreach (var w in hers) ShowWindow(w.H, 6);
    if (hers.Count > 0) Thread.Sleep(450);
    try {
      var front = All().FirstOrDefault(w => !w.Min && !Edith(w));
      var b = new Bitmap(GetSystemMetrics(0), GetSystemMetrics(1), PixelFormat.Format32bppRgb); using (var g = Graphics.FromImage(b)) g.CopyFromScreen(0, 0, 0, 0, b.Size);
      if (latest != null && latest != told) latest.Dispose(); latest = b;
      string part = "full", where = "", data = "";
      if (onlyNew && told != null && told.Size == b.Size) {
        RECT work; int bottom = SystemParametersInfo(48, 0, out work, 0) && work.T == 0 ? work.B : b.Height;
        var spots = Changed(told, b, bottom).Select(r => { r.Inflate(32, 32); r.Intersect(new Rectangle(0, 0, b.Width, b.Height)); return r; }).ToList();
        if (spots.Count == 0) part = "same";
        else {
          // One picture with the changed spots under each other.
          int wide = spots.Max(r => r.Width), high = spots.Sum(r => r.Height) + 12 * (spots.Count - 1);
          // At most 380,000 pixels, about 60% of a whole picture, and never blurrier than one.
          double scale = Math.Min(1.0, Math.Sqrt(380000.0 / ((double)wide * high)));
          if (spots.Count <= 5 && scale >= max / (double)b.Width) {
            part = "changed";
            where = String.Join(", then the ", spots.Select(r => { double cx = (r.X + r.Width / 2.0) / b.Width, cy = (r.Y + r.Height / 2.0) / b.Height; return (cy < 0.34 ? "top " : cy > 0.66 ? "bottom " : "middle ") + (cx < 0.34 ? "left" : cx > 0.66 ? "right" : "center"); }));
            using (var sheet = new Bitmap(wide, high, PixelFormat.Format32bppRgb)) { using (var g = Graphics.FromImage(sheet)) { g.Clear(Color.Magenta); int y = 0; foreach (var r in spots) { g.DrawImage(b, new Rectangle(0, y, r.Width, r.Height), r, GraphicsUnit.Pixel); y += r.Height + 12; } } data = Jpeg(sheet, (int)(Math.Max(wide, high) * scale)); }
          }
        }
      }
      if (part == "full") data = Jpeg(b, max);
      return new Dictionary<string, object> { { "data", data }, { "part", part }, { "where", where }, { "title", front == null ? "" : front.Title }, { "process", front == null ? "" : front.Process } };
    } finally { foreach (var w in hers) ShowWindow(w.H, 9); }
  }
  // Small versions of pictures, in any format Windows itself can open, and the day each was taken.
  public static object Pictures(object[] files, int max) {
    var list = new List<object>();
    foreach (object f in files) {
      try {
        using (var s = File.OpenRead((string)f)) {
          var d = BitmapDecoder.Create(s, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None); string taken = ""; int turn = 0;
          try { var m = d.Frames[0].Metadata as BitmapMetadata; if (m != null) { taken = m.DateTaken ?? ""; object o = m.GetQuery("System.Photo.Orientation"); if (o != null) turn = Convert.ToInt32(o); } } catch { }
          string data = "";
          if (max > 0) {
            BitmapSource src = d.Frames[0]; double k = Math.Min(1.0, max / (double)Math.Max(src.PixelWidth, src.PixelHeight));
            src = new TransformedBitmap(src, new System.Windows.Media.ScaleTransform(k, k)); if (turn == 6 || turn == 8 || turn == 3) src = new TransformedBitmap(src, new System.Windows.Media.RotateTransform(turn == 6 ? 90 : turn == 8 ? 270 : 180));
            var e = new JpegBitmapEncoder { QualityLevel = 80 }; e.Frames.Add(BitmapFrame.Create(src)); using (var m = new MemoryStream()) { e.Save(m); data = Convert.ToBase64String(m.ToArray()); }
          }
          list.Add(new Dictionary<string, object> { { "file", f }, { "taken", taken }, { "data", data } });
        }
      } catch { list.Add(new Dictionary<string, object> { { "file", f }, { "taken", "" }, { "data", "" } }); }
    }
    return list;
  }
}
'@
Add-Type -TypeDefinition $code -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase, PresentationCore, System.Drawing, System.Core, System.Xaml
Add-Type -AssemblyName System.Web.Extensions
$json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$json.MaxJsonLength = [int]::MaxValue
$json.RecursionLimit = 20
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), (New-Object Text.UTF8Encoding $false))
$out = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object Text.UTF8Encoding $false))
$out.AutoFlush = $true
[EdithUi]::Init()
$out.WriteLine('{"ready":true}')
while ($null -ne ($line = $in.ReadLine())) {
  $id = 0
  try {
    $q = $json.DeserializeObject($line); $id = $q['id']
    $a = switch ($q['do']) {
      'windows' { , [EdithUi]::Windows() }
      'look' { [EdithUi]::Look([string]$q['app'], [int]$q['max']) }
      'ready' { [EdithUi]::Ready() }
      'click' { [EdithUi]::Click([int]$q['n'], [string]$q['how']) }
      'type' { [EdithUi]::Type([int]$q['n'], [string]$q['text']) }
      'key' { [EdithUi]::Press([string]$q['key']) }
      'skip' { [EdithUi]::Skip([string]$q['title']) }
      'scroll' { [EdithUi]::Scroll([int]$q['by']) }
      'shot' { [EdithUi]::Shot([int]$q['max'], [bool]$q['new']) }
      'sent' { [EdithUi]::Sent() }
      'locked' { @{ locked = [EdithUi]::Locked() } }
      'pictures' { , [EdithUi]::Pictures($q['files'], [int]$q['max']) }
      default { @{ error = 'unknown request' } }
    }
    $reply = New-Object 'System.Collections.Generic.Dictionary[string,object]'
    $reply['id'] = $id; $reply['answer'] = $a
    $out.WriteLine($json.Serialize($reply))
  } catch {
    $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
    $out.WriteLine($json.Serialize(@{ id = $id; answer = @{ error = $e.Message } }))
  }
}
