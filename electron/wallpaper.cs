using System;
using System.Runtime.InteropServices;

[ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"),
 InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface CurtainDesktopWallpaper {
    void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] string file);
    void GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] out string file);
    void GetMonitorDevicePathAt(uint index, [MarshalAs(UnmanagedType.LPWStr)] out string monitor);
    void GetMonitorDevicePathCount(out uint count);
    void GetMonitorRECT();
    void SetBackgroundColor(uint color);
    void GetBackgroundColor(out uint color);
    void SetPosition(int position);
    void GetPosition(out int position);
    void SetSlideshow();
    void GetSlideshow();
    void SetSlideshowOptions();
    void GetSlideshowOptions();
    void AdvanceSlideshow();
    void GetStatus(out uint status);
    void Enable([MarshalAs(UnmanagedType.Bool)] bool enabled);
}

public static class CurtainWallpaper {
    public static CurtainDesktopWallpaper Open() {
        return (CurtainDesktopWallpaper)Activator.CreateInstance(
            Type.GetTypeFromCLSID(new Guid("C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD")));
    }
    public static string[] Monitors(CurtainDesktopWallpaper desktop) {
        uint count;
        desktop.GetMonitorDevicePathCount(out count);
        string[] monitors = new string[count];
        for (uint i = 0; i < count; i++) desktop.GetMonitorDevicePathAt(i, out monitors[i]);
        return monitors;
    }
    public static void Apply(CurtainDesktopWallpaper desktop, string monitor, string file) {
        desktop.SetWallpaper(monitor, file);
    }
    public static void ApplyAll(CurtainDesktopWallpaper desktop, string file) {
        desktop.SetWallpaper(null, file);
    }
    public static void SetEnabled(CurtainDesktopWallpaper desktop, bool enabled) {
        desktop.Enable(enabled);
    }
    public static string Image(CurtainDesktopWallpaper desktop, string monitor) {
        string file;
        desktop.GetWallpaper(monitor, out file);
        return file;
    }
    public static uint Status(CurtainDesktopWallpaper desktop) {
        uint status;
        desktop.GetStatus(out status);
        return status;
    }
}
