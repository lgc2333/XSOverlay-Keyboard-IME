using System;
using System.Text;
using BepInEx.Logging;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Interop;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Ime;

internal static class FocusLog
{
    internal static void Debug(string source, FocusTicket? ticket = null, string detail = null)
    {
        if ((Logger.ListenedLogLevels & LogLevel.Debug) != LogLevel.None)
            HostLog.Debug(Describe(source, ticket, detail));
    }

    internal static void Warn(string source, FocusTicket? ticket = null, string detail = null) =>
        HostLog.Warn(Describe(source, ticket, detail));

    private static string Describe(string source, FocusTicket? ticket, string detail)
    {
        long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        IntPtr foreground = Win32Native.GetForegroundWindow();
        Win32Native.GetWindowThreadProcessId(foreground, out uint pid);
        var windowClass = new StringBuilder(128);
        Win32Native.GetClassNameW(foreground, windowClass, windowClass.Capacity);
        string identity = ticket.HasValue
            ? $" rev={ticket.Value.Revision} request={ticket.Value.Request}"
            : string.Empty;
        return $"[focus] unixMs={now} {source}{identity}{detail} foreground=0x{foreground.ToInt64():x} class={windowClass} pid={pid}";
    }
}
