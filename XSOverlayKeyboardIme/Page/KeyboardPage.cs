using System;
using System.Text.Json;
using XSOverlay.API;
using XSOverlayKeyboardIme.Chatbox;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Game;
using XSOverlayKeyboardIme.Ime;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Page;

internal static class KeyboardPage
{
    internal const string Sender = "systemui_keyboard";
    internal const string Incoming = "XSOverlayKeyboardImePage";
    private const string KeyboardPath = "/apps/UserInterface/Default/Keyboard/Keyboard.html";
    private const string Operation = "XSOverlayKeyboardImeOperation";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly NativeKeyDelivery NativeKeys = new(Send);
    private static ApiServer _server;
    private static string _bridge;
    private static string _document;
    private static bool _bound;
    private static bool _visible;
    private static long _generation;
    private static long _writeId;
    private static Action<bool> _completeWrite;

    internal static bool Bound => _bound;
    internal static CandidateScrollArea ScrollArea { get; private set; }

    internal static void Register(ApiServer server)
    {
        if (InjectedPage.TryRegister(server, KeyboardPath, "keyboard-ime.js"))
            _server = server;
    }

    internal static void Receive(ApiMessage message)
    {
        if (message.Sender != Sender || message.CommandLevel != 2 || string.IsNullOrEmpty(message.JsonData))
            return;
        try
        {
            var envelope = JsonSerializer.Deserialize<Envelope>(message.JsonData, Json);
            if (envelope == null || !Guid.TryParseExact(envelope.Bridge, "D", out _))
                return;
            if (envelope.Kind == "ready")
            {
                if (_bridge == envelope.Bridge)
                    return;
                Detach("page-reconnected");
                _bridge = envelope.Bridge;
                ShowPreeditPlacement(PreeditSettings.Placement);
                if (_visible)
                    Bind();
                return;
            }
            if (envelope.Bridge != _bridge)
                return;
            if (
                _visible
                && !_bound
                && _document != null
                && envelope.Kind == "bound"
                && envelope.Body.GetString() == _document
            )
            {
                _bound = true;
                ImeHost.Current?.BindComposerDocument(_document);
                RefreshChatbox(ChatboxIntegration.Revision, false, null);
                HostLog.Info("Exodus keyboard page connected.");
                return;
            }
            if (!_bound)
                return;
            if (envelope.Kind == "inserted" && envelope.Body.GetProperty("id").GetInt64() == _writeId)
            {
                string outcome = TraceValue(envelope.Body, "outcome");
                string cause = outcome is "empty" or "focus-lost" or "rejected" ? outcome : "page-result-unspecified";
                CompleteWrite(envelope.Body.GetProperty("ok").GetBoolean(), cause);
            }
            if (envelope.Kind == "nativeArmed")
                NativeKeys.Armed(
                    envelope.Body.GetProperty("id").GetString(),
                    envelope.Body.GetProperty("ok").GetBoolean()
                );
            if (envelope.Kind == "nativeDone")
                NativeKeys.Complete(envelope.Body.GetProperty("id").GetString(), TraceValue(envelope.Body, "result"));
            if (envelope.Kind == "chatbox")
                ChatboxIntegration.Update(envelope.Body.Deserialize<ChatboxState>(Json));
            if (envelope.Kind == "candidate-area")
            {
                var area = envelope.Body.Deserialize<CandidateScrollArea>(Json);
                ScrollArea = area?.IsValid == true ? area : null;
            }
            if (envelope.Kind != "focus")
                return;
            var focus = envelope.Body.Deserialize<FocusMessage>(Json);
            if (focus?.Document != _document)
                return;
            if (focus.Kind == "return")
            {
                Send("return", new { id = focus.Index, taken = KeyboardCapture.TryAcceptReturn(focus.Ticket) });
                return;
            }
            ImeHost.Current?.HandleFocusMessage(focus);
        }
        catch (Exception ex)
            when (ex
                    is JsonException
                        or InvalidOperationException
                        or FormatException
                        or System.Collections.Generic.KeyNotFoundException
            )
        {
            HostLog.Warn("Discarded an invalid Exodus keyboard page message.");
        }
    }

    internal static void WriteBack(string text, Action<bool> done)
    {
        if (!_bound)
        {
            FocusLog.Debug("writeback-failed", detail: " cause=page-unbound");
            done(false);
            return;
        }
        CompleteWrite(false, "superseded");
        _completeWrite = done;
        Send("insert", new { id = ++_writeId, text });
    }

    internal static void ShowComposition(CompositionView view) =>
        SendPayload("composition", CompositionPayload.Build(view));

    internal static void ShowSwitchIcon(InputModeView view) => SendPayload("switchIcon", SwitchIconPayload.Build(view));

    internal static void ShowComposerState(ComposerState state) =>
        SendPayload("composerState", ComposerStatePayload.Build(state));

    internal static void ShowPreeditPlacement(PreeditPlacement placement) => Send("preeditPlacement", placement);

    internal static void ShowFocus(string kind, FocusTicket ticket, bool restored)
    {
        if (!_bound || ticket.Document != _document)
            return;
        if (kind == "clear")
            NativeKeys.Cancel();
        Send(
            "focus",
            new
            {
                kind,
                document = ticket.Document,
                revision = ticket.Revision,
                request = ticket.Request,
                restored,
            }
        );
    }

    internal static void SendNativeKey(int key, bool up, Action<bool> completion)
    {
        if (_bound)
            NativeKeys.Begin(key, up, completion);
        else
        {
            FocusLog.Debug("native-key-failed", detail: " cause=page-unbound");
            completion(false);
        }
    }

    internal static void RefreshChatbox(int revision, bool success, string error)
    {
        if (_bound)
            Send(
                "chatbox",
                new
                {
                    revision,
                    success,
                    error,
                }
            );
    }

    internal static void Detach(string cause)
    {
        CloseDocument(cause);
        _bridge = null;
    }

    internal static void SetVisible(bool visible)
    {
        _visible = visible;
        if (!visible)
            CloseDocument("keyboard-hidden");
        else if (_bridge != null && _document == null)
            Bind();
    }

    private static void Bind()
    {
        _document = Guid.NewGuid().ToString("N");
        Send("bind", new { document = _document, generation = ++_generation });
    }

    private static void CloseDocument(string cause)
    {
        if (_document != null)
            FocusLog.Debug("page-closed", detail: $" cause={cause}");
        ScrollArea = null;
        ChatboxIntegration.EndEditing();
        NativeKeys.Cancel();
        if (_document != null)
            Send("unbind", _document);
        _bound = false;
        _document = null;
        CompleteWrite(false, cause);
        ImeHost.Current?.ForgetComposerDocument();
    }

    private static void CompleteWrite(bool success, string cause)
    {
        Action<bool> done = _completeWrite;
        _completeWrite = null;
        if (!success && done != null)
        {
            string detail = $" cause={cause} id={_writeId}";
            if (cause == "rejected")
                FocusLog.Warn("writeback-failed", detail: detail);
            else
                FocusLog.Debug("writeback-failed", detail: detail);
        }
        done?.Invoke(success);
    }

    private static string TraceValue(JsonElement body, string property) =>
        body.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private static void SendPayload(string kind, object body)
    {
        if (_bound)
            Send(kind, body);
    }

    private static void Send(string kind, object body)
    {
        if (_bridge != null)
        {
            var payload = JsonSerializer.Serialize(
                new
                {
                    bridge = _bridge,
                    kind,
                    body,
                }
            );
            _server.Send(new ApiMessage("xsoverlay", Sender, Operation, payload, null, 2));
        }
    }

    private sealed record Envelope(string Bridge, string Kind, JsonElement Body);
}
