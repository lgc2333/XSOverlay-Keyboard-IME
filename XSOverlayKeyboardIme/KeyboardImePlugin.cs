using System;
using System.IO;
using BepInEx;
using BepInEx.NET.Common;
using HarmonyLib;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Ime;
using XSOverlayKeyboardIme.Page;

namespace XSOverlayKeyboardIme;

[BepInPlugin(MyPluginInfo.PLUGIN_GUID, MyPluginInfo.PLUGIN_NAME, MyPluginInfo.PLUGIN_VERSION)]
public sealed class KeyboardImePlugin : BasePlugin
{
    private Harmony _harmony;

    public override void Load()
    {
        HostLog.Attach(Log);
        if (!Config.Bind("Takeover", "Enabled", true, "Enable system input methods on the XSOverlay keyboard.").Value)
            return;

        var directory = Path.GetDirectoryName(typeof(KeyboardImePlugin).Assembly.Location);
        if (!ImeLibraries.TryLoad(directory, out string error))
        {
            HostLog.Error("The native IME library could not load. " + error);
            return;
        }

        _harmony = new Harmony(MyPluginInfo.PLUGIN_GUID);
        try
        {
            PreeditSettings.Initialize(Config);
            _harmony.PatchAll(typeof(KeyboardImePlugin).Assembly);
            ImeHost.Start(
                (text, done) => MainThreadDispatcher.Post(() => KeyboardPage.WriteBack(text, done)),
                view => MainThreadDispatcher.Post(() => KeyboardPage.ShowComposition(view)),
                icon => MainThreadDispatcher.Post(() => KeyboardPage.ShowSwitchIcon(icon)),
                state => MainThreadDispatcher.Post(() => KeyboardPage.ShowComposerState(state))
            );
            ImeHost.Current.FocusChanged = (kind, ticket, restored) =>
                MainThreadDispatcher.Post(() => KeyboardPage.ShowFocus(kind, ticket, restored));
            ImeHost.Current.NativeKey = (key, up, done) =>
                MainThreadDispatcher.Post(() => KeyboardPage.SendNativeKey(key, up, done));
            HostLog.Info("Exodus keyboard hooks loaded.");
        }
        catch
        {
            try
            {
                Unload();
            }
            catch (Exception cleanup)
            {
                HostLog.Error("Could not remove the Exodus keyboard hooks. " + cleanup.Message);
            }
            throw;
        }
    }

    public override bool Unload()
    {
        KeyboardPage.Detach("plugin-unload");
        PreeditSettings.Unload();
        _harmony?.UnpatchSelf();
        _harmony = null;
        return true;
    }
}
