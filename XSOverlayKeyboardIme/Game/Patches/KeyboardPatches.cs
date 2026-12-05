using System;
using System.Reflection;
using HarmonyLib;
using XSOverlay.API;
using XSOverlay.Keyboard.Input;
using XSOverlay.Platform;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Page;

namespace XSOverlayKeyboardIme.Game.Patches;

internal static class KeyboardPatches
{
    [ThreadStatic]
    private static bool _isKeyboardPageCommand;

    private static MethodBase HostCommand(string name) =>
        AccessTools.DeclaredMethod(AccessTools.TypeByName("XSOverlay.App.HostCommands"), name)
        ?? throw new MissingMethodException("XSOverlay.App.HostCommands", name);

    [HarmonyPatch(typeof(ApiServer), nameof(ApiServer.StartAsync))]
    private static class RegisterPage
    {
        private static void Prefix(ApiServer __instance)
        {
            try
            {
                KeyboardPage.Register(__instance);
            }
            catch (Exception error) when (error is System.IO.IOException or System.IO.InvalidDataException)
            {
                HostLog.Warn("The Exodus keyboard page could not be registered. " + error.Message);
            }
        }
    }

    [HarmonyPatch]
    private static class PageMessage
    {
        private static MethodBase TargetMethod() => HostCommand("Dispatch");

        private static bool Prefix(ApiMessage __0, out bool __state)
        {
            __state = _isKeyboardPageCommand;
            _isKeyboardPageCommand =
                __0 is { Sender: KeyboardPage.Sender, Command: "SendKeyboardEvent", CommandLevel: 2 };
            if (__0 is { Sender: KeyboardPage.Sender, Command: "SendVRChatChatboxText", CommandLevel: 2 })
                ChatboxIntegration.BeginSubmission();
            if (__0?.Command != KeyboardPage.Incoming)
                return true;
            KeyboardPage.Receive(__0);
            return false;
        }

        private static void Finalizer(bool __state) => _isKeyboardPageCommand = __state;
    }

    [HarmonyPatch(typeof(VirtualKeyboard), nameof(VirtualKeyboard.Focus))]
    private static class Composer
    {
        private static void Postfix(VirtualKeyboard __instance, IInputTarget __0, bool __4)
        {
            if (__4 && __instance.FocusedTarget == __0)
                KeyboardCapture.RememberComposer(__instance, __0);
        }
    }

    [HarmonyPatch(typeof(VirtualKeyboard), nameof(VirtualKeyboard.Send))]
    private static class Takeover
    {
        private static bool Prefix(VirtualKeyboard __instance, KeyboardEvent __0, out int __state)
        {
            __state = -1;
            if (!_isKeyboardPageCommand)
                return true;
            if (KeyboardCapture.TryAcceptCapsLock(__instance, __0))
                return false;
            if (__0 is { KeyPressStyle: 1 or 2 })
                __state = KeyboardCapture.ReadModifiers(__instance);
            return !KeyboardCapture.TryAccept(__instance, __0);
        }

        private static void Postfix(VirtualKeyboard __instance, int __state)
        {
            if (__state >= 0)
                KeyboardCapture.MirrorModifiers(__instance, __state);
        }
    }

    [HarmonyPatch]
    private static class ReleaseModifiers
    {
        private static System.Collections.Generic.IEnumerable<MethodBase> TargetMethods()
        {
            yield return AccessTools.DeclaredMethod(typeof(VirtualKeyboard), "ReleaseSticky");
            yield return AccessTools.DeclaredMethod(typeof(VirtualKeyboard), "ClearKeys");
        }

        private static void Prefix(VirtualKeyboard __instance, out int __state) =>
            __state = KeyboardCapture.ReadModifiers(__instance);

        private static void Postfix(VirtualKeyboard __instance, int __state) =>
            KeyboardCapture.MirrorModifiers(__instance, __state);
    }

    [HarmonyPatch]
    private static class Pump
    {
        private static MethodBase TargetMethod() => HostCommand("Update");

        private static void Postfix()
        {
            MainThreadDispatcher.Drain();
            ChatboxIntegration.Pump();
        }
    }

    [HarmonyPatch]
    private static class Visibility
    {
        private static MethodBase TargetMethod() => HostCommand("KeyboardVisibilityChanged");

        private static void Postfix(bool __0) => KeyboardPage.SetVisible(__0);
    }

    [HarmonyPatch]
    private static class PageDisconnected
    {
        private static MethodBase TargetMethod() => HostCommand("ConnectionChanged");

        private static void Postfix(string __0, bool __1)
        {
            if (!__1 && __0 == KeyboardPage.Sender)
                KeyboardPage.Detach();
        }
    }
}
