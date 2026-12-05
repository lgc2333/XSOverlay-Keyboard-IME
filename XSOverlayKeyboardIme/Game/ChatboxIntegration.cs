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
    private static readonly ChatboxBroadcast Broadcast = new(Send);
    private static VRChatOscService _service;
    private static VRChatOscTarget _target;
    private static int _generation;
    private static int _submissions;

    internal static int Revision
    {
        get
        {
            lock (Gate)
                return Broadcast.Revision;
        }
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

    internal static void EndEditing()
    {
        lock (Gate)
        {
            Broadcast.EndEditing();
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
        {
            _submissions++;
            Broadcast.BeginSubmission();
        }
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
        {
            if (_submissions == 0 || --_submissions != 0)
                return;
            Broadcast.EndSubmission(Clock.ElapsedMilliseconds, success);
            var revision = Broadcast.Revision;
            MainThreadDispatcher.Post(() =>
                KeyboardPage.RefreshChatbox(revision, success, success ? null : message ?? "")
            );
        }
    }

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
            Udp.Send(bytes, bytes.Length, endpoint);
        }
        catch (Exception error)
        {
            HostLog.Warn("ChatBox update failed. " + error.Message);
        }
    }
}
