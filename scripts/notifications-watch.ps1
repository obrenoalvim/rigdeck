param([Parameter(Mandatory=$true)][int]$ParentPid)

[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms, System.Web.Extensions -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public class NotificationWatch : NativeWindow {
    delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(IntPtr hWnd);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int size);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetPackageFamilyName(IntPtr process, ref int size, StringBuilder name);
    [DllImport("psapi.dll")] static extern bool EnumProcesses(uint[] pids, int bytes, out int used);

    const int HSHELL_FLASH = 0x8006;
    const uint QUERY_LIMITED = 0x1000;
    static readonly Regex TitleCount = new Regex(@"^\(\d{1,4}\+?\)\s");

    readonly HashSet<IntPtr> flashing = new HashSet<IntPtr>();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly int shellHook = RegisterWindowMessage("SHELLHOOK");
    readonly Process parent;
    readonly Timer timer = new Timer { Interval = 1000 };
    SortedSet<string> families = new SortedSet<string>();
    string last;
    int ticks;

    public NotificationWatch(int parentPid) {
        parent = Process.GetProcessById(parentPid);
        CreateHandle(new CreateParams());
        RegisterShellHookWindow(Handle);
        timer.Tick += delegate { Tick(); };
        timer.Start();
        Tick();
    }

    protected override void WndProc(ref Message m) {
        if (m.Msg == shellHook && m.WParam.ToInt64() == HSHELL_FLASH && m.LParam != GetForegroundWindow()) flashing.Add(m.LParam);
        base.WndProc(ref m);
    }

    static string ExeOf(uint pid) {
        var process = OpenProcess(QUERY_LIMITED, false, pid);
        if (process == IntPtr.Zero) return null;
        var path = new StringBuilder(1024);
        int size = path.Capacity;
        bool ok = QueryFullProcessImageName(process, 0, path, ref size);
        CloseHandle(process);
        return ok ? path.ToString() : null;
    }

    static SortedSet<string> RunningFamilies() {
        var found = new SortedSet<string>();
        var pids = new uint[4096];
        int used;
        EnumProcesses(pids, pids.Length * 4, out used);
        for (int i = 0; i < used / 4; i++) {
            var process = OpenProcess(QUERY_LIMITED, false, pids[i]);
            if (process == IntPtr.Zero) continue;
            var name = new StringBuilder(256);
            int size = name.Capacity;
            if (GetPackageFamilyName(process, ref size, name) == 0) found.Add(name.ToString());
            CloseHandle(process);
        }
        return found;
    }

    void Tick() {
        if (parent.HasExited) Environment.Exit(0);
        if (ticks++ % 3 == 0) families = RunningFamilies();
        var foreground = GetForegroundWindow();
        var visible = new HashSet<IntPtr>();
        var windows = new List<object>();
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h)) return true;
            visible.Add(h);
            var text = new StringBuilder(512);
            GetWindowText(h, text, text.Capacity);
            var title = text.ToString();
            bool flash = flashing.Contains(h) && h != foreground;
            if (!flash && !TitleCount.IsMatch(title)) return true;
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            windows.Add(new { hwnd = h.ToInt64(), title = title, exe = ExeOf(pid) });
            return true;
        }, IntPtr.Zero);
        flashing.RemoveWhere(h => h == foreground || !visible.Contains(h));
        var line = json.Serialize(new { windows = windows, families = families });
        if (line == last) return;
        last = line;
        Console.Out.WriteLine(line);
        Console.Out.Flush();
    }
}
'@

$watch = New-Object NotificationWatch $ParentPid
[System.Windows.Forms.Application]::Run()
