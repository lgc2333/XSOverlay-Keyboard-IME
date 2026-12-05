using System;
using System.Collections.Generic;
using System.Globalization;
using XSOverlay.Platform;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Game;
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
            completion(false);
            return;
        }
        Complete(false);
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
            Complete(false);
            return;
        }
        try
        {
            if (edge.Up)
                _held.Remove(edge.Key);
            else
                _held[edge.Key] = edge.Target;
            edge.Target.Key(edge.Up ? KeyAction.Up : KeyAction.RawDown, edge.Key, 0, '\0', Modifiers());
            send("finishNativeKey", id);
        }
        catch (Exception error)
        {
            HostLog.Warn("Could not return a key to the keyboard page. " + error.Message);
            send("cancelNativeKey", null);
            Complete(false);
        }
    }

    internal void Complete(string id, bool success)
    {
        if (_pending?.Id == id)
            Complete(success);
    }

    internal void Cancel()
    {
        Complete(false);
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

    private void Complete(bool success)
    {
        var edge = _pending;
        _pending = null;
        edge?.Completion(success);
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
