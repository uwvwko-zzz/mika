Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class MikaMouse {
    [StructLayout(LayoutKind.Sequential)]
    public struct Point { public int X; public int Y; }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPhysicalPoint(Point point);
    [DllImport("user32.dll", SetLastError=true)]
    static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    static bool IsOverPet(IntPtr pet, Point point) {
        return GetAncestor(WindowFromPhysicalPoint(point), 2) == pet;
    }
    delegate IntPtr MouseHook(int code, IntPtr message, IntPtr data);
    [StructLayout(LayoutKind.Sequential)]
    struct Message {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public Point Position;
        public uint Private;
    }
    [DllImport("user32.dll", SetLastError=true)]
    static extern IntPtr SetWindowsHookEx(int type, MouseHook callback, IntPtr module, uint thread);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")] static extern bool PeekMessage(out Message msg, IntPtr window, uint min, uint max, uint remove);

    public static void Watch(IntPtr pet) {
        // Match the physical coordinates provided by WH_MOUSE_LL on every monitor.
        IntPtr original = SetThreadDpiAwarenessContext(new IntPtr(-4));
        if (original == IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        try {
            WatchPhysical(pet);
        } finally {
            SetThreadDpiAwarenessContext(original);
        }
    }

    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    static void WatchPhysical(IntPtr pet) {
        var timer = System.Diagnostics.Stopwatch.StartNew();
        int lastState = -1;
        bool pressed = false;
        bool beganOnPet = false;
        bool leftHeld = false;
        bool petPress = false;
        bool released = false;
        bool tapped = false;
        Rect pressBounds = new Rect();
        Rect previous = new Rect();
        Point pressPoint = new Point();
        MouseHook callback = delegate(int code, IntPtr message, IntPtr data) {
            if (code >= 0) {
                int id = message.ToInt32();
                if (id == 0x0201 || id == 0x0202) {
                    // Windows can dispatch a hook under the caller's virtualized DPI context.
                    IntPtr savedDpi = SetThreadDpiAwarenessContext(new IntPtr(-4));
                    try {
                        Point cursor = (Point)Marshal.PtrToStructure(data, typeof(Point));
                        Rect bounds;
                        if (id == 0x0201) {
                            leftHeld = true;
                            pressPoint = cursor;
                            petPress = GetWindowRect(pet, out pressBounds) && IsOverPet(pet, cursor);
                            previous = pressBounds;
                        } else {
                            leftHeld = false;
                            released = petPress;
                            tapped = petPress && GetWindowRect(pet, out bounds) &&
                                bounds.Left == pressBounds.Left && bounds.Top == pressBounds.Top &&
                                Math.Abs(cursor.X - pressPoint.X) <= 6 && Math.Abs(cursor.Y - pressPoint.Y) <= 6;
                            petPress = false;
                        }
                    } finally {
                        SetThreadDpiAwarenessContext(savedDpi);
                    }
                }
            }
            return CallNextHookEx(IntPtr.Zero, code, message, data);
        };
        IntPtr hook = SetWindowsHookEx(14, callback, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        try {
            while (IsWindow(pet)) {
                Message msg;
                while (PeekMessage(out msg, IntPtr.Zero, 0, 0, 1)) {}
                Rect bounds;
                if (leftHeld && petPress && GetWindowRect(pet, out bounds)) {
                    if (bounds.Left != previous.Left || bounds.Top != previous.Top) {
                        Console.WriteLine("move " + (bounds.Left - previous.Left));
                        Console.Out.Flush();
                    }
                    previous = bounds;
                }
                if (released) {
                    Console.WriteLine("drag 0");
                    if (tapped) {
                        Console.WriteLine("tap {0} {1} {2} {3}", pressPoint.X - pressBounds.Left,
                            pressPoint.Y - pressBounds.Top, pressBounds.Right - pressBounds.Left,
                            pressBounds.Bottom - pressBounds.Top);
                    }
                    Console.Out.Flush();
                    released = tapped = false;
                }
                if (timer.ElapsedMilliseconds >= 1000) {
                    timer.Restart();
                    int state;
                    if (SHQueryUserNotificationState(out state) == 0 && state != lastState) {
                        lastState = state;
                        Console.WriteLine("display " + state);
                        Console.Out.Flush();
                    }
                }
                bool down = GetAsyncKeyState(2) < 0;
                if (down != pressed) {
                    Point point;
                    bool overPet = GetCursorPos(out point) && IsOverPet(pet, point);
                    if (down) beganOnPet = overPet;
                    else if (beganOnPet && overPet) {
                        Console.WriteLine("menu");
                        Console.Out.Flush();
                    }
                    pressed = down;
                }
                System.Threading.Thread.Sleep(leftHeld ? 5 : 15);
            }
        } finally {
            UnhookWindowsHookEx(hook);
            GC.KeepAlive(callback);
        }
    }
}
"@
$handle = [Console]::ReadLine()
if ($handle) { [MikaMouse]::Watch([IntPtr]([long]$handle)) }
