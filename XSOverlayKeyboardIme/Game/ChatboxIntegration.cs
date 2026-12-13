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
    private static PreviewStatus? _lastStatus;

    private readonly record struct PreviewStatus(
        int Revision,
        bool Active,
        bool HasText,
        bool Submitting,
        bool Accepted
    );

    internal static void BindPage()
    {
        lock (Gate)
        {
            _lastStatus = null;
            Broadcast.BindPage();
        }
    }

    internal static void Attach(VRChatOscService service)
    {
        lock (Gate)
        {
            _service = service;
            _target = null;
            Broadcast.ResetDelivery();
            HostLog.Debug("[chatbox] OSC service attached");
        }
    }

    internal static void Update(ChatboxState state)
    {
        if (state == null)
            return;
        lock (Gate)
        {
            bool accepted = Broadcast.TryUpdate(state.Active, state.Text, state.Submitting, state.Revision);
            var status = new PreviewStatus(
                state.Revision,
                state.Active,
                !string.IsNullOrEmpty(state.Text),
                state.Submitting,
                accepted
            );
            if (_lastStatus != status)
            {
                _lastStatus = status;
                HostLog.Debug($"[chatbox] {status}");
            }
        }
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
                if (_target != null)
                    HostLog.Debug("[chatbox] OSC target unavailable");
                _target = null;
                Broadcast.ResetDelivery();
                return;
            }
            if (!ReferenceEquals(_target, target) || _generation != generation)
            {
                _target = target;
                _generation = generation;
                Broadcast.ResetDelivery();
                HostLog.Debug($"[chatbox] OSC target ready generation={generation}");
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
        {
            HostLog.Debug($"[chatbox] skipped {address} because the OSC target changed");
            return;
        }
        try
        {
            var bytes = OscMessageSerializer.Serialize(address, arguments);
            Udp.Send(bytes.AsSpan(), endpoint);
            HostLog.Debug(
                address == "/chatbox/typing" && arguments[0] is bool typing
                    ? $"[chatbox] sent {address} active={typing}"
                    : $"[chatbox] sent {address}"
            );
        }
        catch (Exception error)
        {
            HostLog.Warn("ChatBox update failed. " + error.Message);
        }
    }
}
