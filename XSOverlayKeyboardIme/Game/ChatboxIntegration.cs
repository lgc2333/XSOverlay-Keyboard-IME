using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using XSOverlay.Integrations.OSC;
using XSOverlay.Integrations.VRChat;
using XSOverlayKeyboardIme.Chatbox;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Page;

namespace XSOverlayKeyboardIme.Game;

internal static class ChatboxIntegration
{
    private static readonly object Gate = new();
    private static readonly Stopwatch Clock = Stopwatch.StartNew();
    private static readonly UdpClient Udp = new();
    private static readonly ChatboxBroadcast Broadcast = new(Send, PostRefresh, KeyboardPage.RefreshChatbox);
    private static VRChatOscService _service;
    private static VRChatOscTarget _target;
    private static int _generation;

    internal static void BindPage()
    {
        lock (Gate)
            Broadcast.BindPage();
    }

    internal static void Attach(VRChatOscService service)
    {
        lock (Gate)
        {
            _service = service;
            _target = null;
            Broadcast.ResetDelivery();
        }
    }

    internal static void Update(ChatboxState state)
    {
        if (state == null)
            return;
        lock (Gate)
            Broadcast.Update(state.Active, state.Text, state.Submitting, state.Revision);
    }

    internal static void BeginEditing()
    {
        lock (Gate)
            Broadcast.BeginEditing();
    }

    internal static void ClosePage()
    {
        lock (Gate)
        {
            Broadcast.ClosePage();
            Pump();
        }
    }

    internal static void Pump()
    {
        lock (Gate)
        {
            var target = _service?.Target;
            var generation = _service?.TargetGeneration ?? 0;
            if (!IsCurrentTarget(target, generation))
            {
                _target = null;
                Broadcast.ResetDelivery();
                return;
            }
            if (!ReferenceEquals(_target, target) || _generation != generation)
            {
                _target = target;
                _generation = generation;
                Broadcast.ResetDelivery();
            }
            Broadcast.Pump(Clock.ElapsedMilliseconds);
        }
    }

    internal static void BeginSubmission()
    {
        lock (Gate)
            Broadcast.BeginSubmission();
    }

    internal static void CompleteSubmission(string result)
    {
        bool success = false;
        string message = null;
        try
        {
            using var payload = JsonDocument.Parse(result);
            success =
                payload.RootElement.TryGetProperty("success", out var value) && value.ValueKind == JsonValueKind.True;
            if (
                !success
                && payload.RootElement.TryGetProperty("message", out var reason)
                && reason.ValueKind == JsonValueKind.String
            )
                message = reason.GetString();
        }
        catch (Exception error) when (error is ArgumentException or JsonException or InvalidOperationException)
        {
            HostLog.Warn("Could not read the native ChatBox result.");
        }
        lock (Gate)
            Broadcast.CompleteSubmission(Clock.ElapsedMilliseconds, success, message);
    }

    private static void PostRefresh(Action publish) =>
        MainThreadDispatcher.Post(() =>
        {
            lock (Gate)
                publish();
        });

    private static bool IsCurrentTarget(VRChatOscTarget target, int generation) =>
        target != null
        && _service?.IsAvailable == true
        && generation == _service.TargetGeneration
        && ReferenceEquals(target, _service.Target);

    private static void Send(string address, object[] arguments)
    {
        IPEndPoint endpoint = _target?.OscEndPoint;
        if (endpoint == null || !IsCurrentTarget(_target, _generation))
            return;
        try
        {
            var bytes = OscMessageSerializer.Serialize(address, arguments);
            Udp.Send(bytes.AsSpan(), endpoint);
        }
        catch (Exception error)
        {
            HostLog.Warn("ChatBox update failed. " + error.Message);
        }
    }
}
