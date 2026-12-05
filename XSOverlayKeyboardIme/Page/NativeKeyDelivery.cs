using System;
using System.Collections.Generic;
using System.Globalization;
using XSOverlay.Platform;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Game;
using XSOverlayKeyboardIme.Ime;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Page;

internal sealed class NativeKeyDelivery(Action<string, object> send)
{
    private readonly Dictionary<int, IInputTarget> _held = new();
    private long _sequence;
    private Pending _pending;

    internal void Begin(int key, bool up, Action<bool> completion)
    {
        var target = up ? _held.GetValueOrDefault(key) : KeyboardCapture.FocusedComposer;
        if (target == null || !NativeKeyRoute.CanRelay(key))
        {
            TraceFailure(target == null ? "no-target" : "unsupported-key", null, key, up);
            completion(false);
            return;
        }
        Complete(false, "superseded");
        var id = (++_sequence).ToString(CultureInfo.InvariantCulture);
        _pending = new Pending(id, key, up, target, completion);
        send(
            "armNativeKey",
            new
            {
                id,
                key,
                up,
            }
        );
    }

    internal void Armed(string id, bool ready)
    {
        if (_pending is not { } edge || edge.Id != id)
            return;
        if (!ready || (!edge.Up && edge.Target != KeyboardCapture.FocusedComposer))
        {
            send("cancelNativeKey", null);
            Complete(false, ready ? "target-changed" : "page-arm-rejected");
            return;
        }
        try
        {
            if (edge.Up)
                _held.Remove(edge.Key);
            else
                _held[edge.Key] = edge.Target;
            edge.Target.Key(edge.Up ? KeyAction.Up : KeyAction.RawDown, edge.Key, 0, '\0', Modifiers());
            send("nativeKeySubmitted", id);
        }
        catch (Exception error)
        {
            HostLog.Warn("Could not return a key to the keyboard page. " + error.GetType().Name);
            send("cancelNativeKey", null);
            Complete(false, "native-send-exception");
        }
    }

    internal void Complete(string id, string result)
    {
        if (_pending == null || _pending.Id != id)
            return;
        string cause = result switch
        {
            "timeout-no-event" or "timeout-different-key" or "timeout-different-edge" => result,
            "observed" or "focusout" or "window-blur" or "page-hidden" or "document-hidden" or "host-cancelled" =>
                result,
            _ => "page-result-unspecified",
        };
        Complete(cause == "observed", cause);
    }

    internal void Cancel()
    {
        Complete(false, "host-cancelled");
        foreach (var (key, target) in _held)
        {
            try
            {
                target.Key(KeyAction.Up, key, 0, '\0', 0);
            }
            catch (ObjectDisposedException) { }
        }
        _held.Clear();
        send("cancelNativeKey", null);
    }

    private void Complete(bool success, string cause)
    {
        var edge = _pending;
        _pending = null;
        if (!success && edge != null)
            TraceFailure(cause, edge.Id, edge.Key, edge.Up);
        edge?.Completion(success);
    }

    private static void TraceFailure(string cause, string id, int key, bool up)
    {
        string category = key switch
        {
            0x08 => "Backspace",
            0x09 => "Tab",
            0x0D => "Return",
            0x10 or 0xA0 or 0xA1 => "Shift",
            0x11 or 0xA2 or 0xA3 => "Control",
            0x12 or 0xA4 or 0xA5 => "Alt",
            0x1B => "Escape",
            0x21 or 0x22 => "PageNavigation",
            0x23 or 0x24 => "HomeEnd",
            >= 0x25 and <= 0x28 => "Arrow",
            0x2D or 0x2E => "InsertDelete",
            _ => "other",
        };
        string detail = $" cause={cause} id={id ?? "none"} keyCategory={category} up={up}";
        if (cause is "host-cancelled" or "focusout" or "window-blur" or "page-hidden" or "document-hidden")
            FocusLog.Debug("native-key-failed", detail: detail);
        else
            FocusLog.Warn("native-key-failed", detail: detail);
    }

    private uint Modifiers()
    {
        uint result = 0;
        foreach (int key in _held.Keys)
        {
            result |= (VirtualKey)key switch
            {
                VirtualKey.Shift or VirtualKey.LeftShift or VirtualKey.RightShift => 2u,
                VirtualKey.LeftControl or VirtualKey.RightControl => 4u,
                VirtualKey.Alt or VirtualKey.LeftAlt or VirtualKey.RightAlt => 8u,
                VirtualKey.LeftWin or VirtualKey.RightWin => 128u,
                _ when key == 0x11 => 4u,
                _ => 0u,
            };
        }
        return result;
    }

    private sealed record Pending(string Id, int Key, bool Up, IInputTarget Target, Action<bool> Completion);
}
