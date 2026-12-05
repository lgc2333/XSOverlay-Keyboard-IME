using System;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;
using BepInEx.Configuration;
using XSOverlay.API;
using XSOverlayKeyboardIme.Diagnostics;

namespace XSOverlayKeyboardIme.Page;

[JsonConverter(typeof(JsonStringEnumConverter<PreeditPlacement>))]
internal enum PreeditPlacement
{
    CandidateBar,
    AboveComposer,
}

internal static class PreeditSettings
{
    internal const string Command = "XSOverlayKeyboardImeSettings";
    private const string Sender = "systemui_settings";
    private static ConfigEntry<PreeditPlacement> _placement;
    private static ApiServer _server;

    internal static PreeditPlacement Placement =>
        _placement?.Value == PreeditPlacement.AboveComposer
            ? PreeditPlacement.AboveComposer
            : PreeditPlacement.CandidateBar;

    internal static void Initialize(ConfigFile config)
    {
        _placement = config.Bind(
            "Appearance",
            "PreeditPlacement",
            PreeditPlacement.CandidateBar,
            "Select the preedit position."
        );
        _placement.SettingChanged += OnSettingChanged;
    }

    internal static void Register(ApiServer server)
    {
        if (InjectedPage.TryRegister(server, "/apps/UserInterface/Default/Settings/Settings.html", "ime-settings.js"))
            _server = server;
    }

    internal static void Receive(ApiMessage message)
    {
        if (message.Sender != Sender || message.CommandLevel != 2 || _placement == null || _server == null)
            return;
        if (message.RawData == null)
        {
            Reply();
            return;
        }
        if (
            !Enum.TryParse(message.RawData, out PreeditPlacement placement)
            || !Enum.IsDefined(placement)
            || message.RawData != placement.ToString()
        )
            return;
        var previous = _placement.Value;
        if (placement == previous)
        {
            Reply();
            return;
        }
        try
        {
            _placement.Value = placement;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // BepInEx assigns the value before it saves. Undo the assignment without saving again.
            var config = _placement.ConfigFile;
            bool saveOnSet = config.SaveOnConfigSet;
            config.SaveOnConfigSet = false;
            try
            {
                _placement.Value = previous;
            }
            finally
            {
                config.SaveOnConfigSet = saveOnSet;
            }
            HostLog.Warn("Could not save the preedit position. " + error.Message);
        }
    }

    internal static void Unload()
    {
        if (_placement != null)
            _placement.SettingChanged -= OnSettingChanged;
        _placement = null;
        _server = null;
    }

    private static void OnSettingChanged(object sender, EventArgs args) => MainThreadDispatcher.Post(Publish);

    private static void Publish()
    {
        Reply();
        if (_placement != null)
            KeyboardPage.ShowPreeditPlacement(Placement);
    }

    private static void Reply() =>
        _server?.Send(new ApiMessage("xsoverlay", Sender, Command, JsonSerializer.Serialize(Placement), null, 2));
}
