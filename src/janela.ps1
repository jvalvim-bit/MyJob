# Ajudante que fica ligado junto com o programa e mexe so nas janelas do Chrome do robo.
# Recebe uma ordem por linha: esconder | mostrar | livre | olhar <processo> | sair
param([string]$pasta)
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Threading; using System.Diagnostics; using System.Collections.Generic; using System.Runtime.InteropServices;
public class Janelas {
  delegate bool F(IntPtr h, IntPtr l); delegate void Aviso(IntPtr k, uint ev, IntPtr h, int obj, int filho, uint th, uint ms);
  [StructLayout(LayoutKind.Sequential)] struct R { public int L, T, D, B; }
  [StructLayout(LayoutKind.Sequential)] struct M { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct U { public ushort Tam, Max; public IntPtr Texto; }
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint de, uint ate, IntPtr m, Aviso f, uint p, uint t, uint op);
  [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr f);
  [DllImport("user32.dll")] static extern int GetMessage(out M m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref M m);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint t, uint m, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool b, uint p);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, IntPtr b, int n, out int usado);
  static string pasta, titulo = ""; static volatile string modo = "livre"; static volatile int olhar = 0; static volatile bool limpar = false;
  static Dictionary<uint, bool> nossos = new Dictionary<uint, bool>(); static Aviso aviso;
  // A barra de tarefas cria o botao sozinha quando a janela nasce: alem de mudar o estilo, e preciso pedir para ela tirar.
  [ComImport, Guid("56FDF342-FD6D-11d0-958A-006097C9A090"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IBarra { void HrInit(); void AddTab(IntPtr h); void DeleteTab(IntPtr h); void ActivateTab(IntPtr h); void SetActiveAlt(IntPtr h); }
  static IBarra barra; static Dictionary<IntPtr, int> vezes = new Dictionary<IntPtr, int>();
  static void Barra(IntPtr h, bool por) { try { if (barra == null) { barra = (IBarra)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11d0-958A-006097C9A090"))); barra.HrInit(); } if (por) barra.AddTab(h); else barra.DeleteTab(h); } catch { } }
  static string Linha(uint p) {
    IntPtr h = OpenProcess(0x1000, false, p); if (h == IntPtr.Zero) return ""; IntPtr b = Marshal.AllocHGlobal(65600);
    try { int n; if (NtQueryInformationProcess(h, 60, b, 65600, out n) != 0) return ""; var u = (U)Marshal.PtrToStructure(b, typeof(U)); return Marshal.PtrToStringUni(u.Texto, u.Tam / 2) ?? ""; }
    finally { Marshal.FreeHGlobal(b); CloseHandle(h); }
  }
  static bool Nosso(uint p) {
    bool b; if (nossos.TryGetValue(p, out b)) return b;
    string l = Linha(p); b = l.IndexOf(pasta, StringComparison.OrdinalIgnoreCase) >= 0 && l.IndexOf("--type=") < 0; if (l != "") nossos[p] = b; return b;
  }
  static bool DoRobo(IntPtr h) {
    var s = new StringBuilder(64); GetClassName(h, s, 64); if (s.ToString() != "Chrome_WidgetWin_1") return false;
    uint p; GetWindowThreadProcessId(h, out p); return Nosso(p);
  }
  static void Esconder(IntPtr h) {
    bool vis = IsWindowVisible(h), mini = IsIconic(h); R r; GetWindowRect(h, out r); int e = GetWindowLong(h, -20), novo = (e | 0x80) & ~0x40000;
    if (novo != e) { if (vis) ShowWindow(h, 0); SetWindowLong(h, -20, novo); if (vis) ShowWindow(h, 8); }
    int n; vezes.TryGetValue(h, out n); if (novo != e) n = 0; if (vis && n < 8) { vezes[h] = n + 1; Barra(h, false); }
    if (vis && (mini || r.L > -31000)) { if (mini) ShowWindow(h, 4); SetWindowPos(h, IntPtr.Zero, -32000, -32000, 0, 0, 0x15); }
  }
  static void Mostrar(IntPtr h) {
    if (!IsWindowVisible(h)) return; int e = GetWindowLong(h, -20), novo = (e & ~0x80) | 0x40000;
    if (novo != e) { ShowWindow(h, 0); SetWindowLong(h, -20, novo); ShowWindow(h, 8); Barra(h, true); }
    // Por cima das outras, sem roubar o teclado de quem esta digitando.
    SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x13); SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x13);
  }
  static void Passar() { string m = modo; if (m != "livre") EnumWindows((h, l) => { if (DoRobo(h)) { if (m == "esconder") Esconder(h); else Mostrar(h); } return true; }, IntPtr.Zero); }
  static void Titulo() {
    if (olhar == 0) return; string novo = null;
    try { using (var x = Process.GetProcessById(olhar)) novo = x.MainWindowTitle; } catch { olhar = 0; titulo = ""; }
    if (novo != null && novo != titulo) { titulo = novo; Console.WriteLine("titulo " + novo); Console.Out.Flush(); }
  }
  public static void Servir(string p) {
    pasta = p; Console.OutputEncoding = new UTF8Encoding(false); uint eu = GetCurrentThreadId();
    // O Windows avisa quando uma janela nasce, ainda invisivel: ela sai da barra antes de aparecer nela.
    // E avisa quando morre: sem tirar o botao nessa hora, ele ficava na barra mesmo com o Chrome fechado.
    aviso = (k, ev, h, obj, filho, th, ms) => { if (obj != 0 || filho != 0) return; if (ev == 0x8001) { if (vezes.Remove(h)) Barra(h, false); } else if (modo == "esconder" && DoRobo(h)) Esconder(h); };
    SetWinEventHook(0x8000, 0x8001, IntPtr.Zero, aviso, 0, 0, 0); SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, aviso, 0, 0, 0);
    SetTimer(IntPtr.Zero, IntPtr.Zero, 400, IntPtr.Zero);
    var t = new Thread(() => {
      string l;
      while ((l = Console.In.ReadLine()) != null) {
        var c = l.Trim().Split(' '); if (c[0] == "sair") break;
        if (c[0] == "olhar") olhar = int.Parse(c[1]); else { modo = c[0]; limpar = true; PostThreadMessage(eu, 0x8001, IntPtr.Zero, IntPtr.Zero); }
      }
      Environment.Exit(0);
    }); t.IsBackground = true; t.Start();
    Console.WriteLine("pronto"); Console.Out.Flush(); M m;
    while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
      if (limpar) { limpar = false; nossos.Clear(); foreach (var h in new List<IntPtr>(vezes.Keys)) vezes[h] = 0; }
      if (m.m == 0x8001) Passar(); else if (m.m == 0x113) { if (modo == "esconder") Passar(); Titulo(); } else DispatchMessage(ref m);
    }
  }
}
"@
[Janelas]::Servir($pasta)
