using System;
using System.Collections.Generic;
using HarmonyLib;
using XSOverlay.Keyboard.Input;
using XSOverlay.Platform;
using XSOverlayKeyboardIme.Ime;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Page;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Game;

internal static class KeyboardCapture
{
    private static readonly Action<VirtualKeyboard> ReleaseSticky = AccessTools.MethodDelegate<Action<VirtualKeyboard>>(
        AccessTools.DeclaredMethod(typeof(VirtualKeyboard), "ReleaseSticky")
    );
    private static readonly AccessTools.FieldRef<VirtualKeyboard, HashSet<VirtualKeyCode>> Sticky =
        AccessTools.FieldRefAccess<VirtualKeyboard, HashSet<VirtualKeyCode>>("sticky");
    private static readonly AccessTools.FieldRef<VirtualKeyboard, HashSet<VirtualKeyCode>> Held =
        AccessTools.FieldRefAccess<VirtualKeyboard, HashSet<VirtualKeyCode>>("held");
    private static readonly VirtualKey[] MirroredModifiers =
    [
        VirtualKey.LeftShift,
        VirtualKey.RightShift,
        VirtualKey.LeftControl,
        VirtualKey.RightControl,
        VirtualKey.LeftAlt,
        VirtualKey.RightAlt,
    ];
    private static VirtualKeyboard _keyboard;
    private static IInputTarget _composer;

    internal static IInputTarget FocusedComposer =>
        _keyboard != null && _keyboard.FocusedTarget == _composer ? _composer : null;

    internal static void RememberComposer(VirtualKeyboard keyboard, IInputTarget composer)
    {
        _keyboard = keyboard;
        _composer = composer;
    }

    internal static bool TryAccept(
        VirtualKeyboard keyboard,
        KeyboardEvent input,
        FocusTicket? source = null,
        bool includePageKeys = true
    )
    {
        if (!KeyboardPage.Bound || keyboard != _keyboard || FocusedComposer == null)
            return false;
        if (input.KeyPressStyle != 0 || input.Value is not { Length: > 0 })
            return false;

        Enum.TryParse(input.Value[0], ignoreCase: true, out VirtualKeyCode nativeKey);
        var key = new PageKey(
            PageKeyStyle.Standard,
            input.Value,
            input.WebValue,
            PageModifiersFor(keyboard),
            (VirtualKey)nativeKey
        );
        return ImeHost.Current?.TryAcceptKey(key, () => ReleaseSticky(keyboard), source, includePageKeys) == true;
    }

    internal static void AcceptCandidate(int index, FocusTicket source)
    {
        var keyboard = _keyboard;
        if (
            keyboard == null
            || FocusedComposer == null
            || !CandidateDigit.TryRead(index, out char digit, out VirtualKey nativeKey)
        )
            return;

        var key = new PageKey(PageKeyStyle.Candidate, null, digit.ToString(), PageModifiersFor(keyboard), nativeKey);
        ImeHost.Current?.TryAcceptKey(key, () => ReleaseSticky(keyboard), source, includePageKeys: true);
    }

    private static PageModifiers PageModifiersFor(VirtualKeyboard keyboard)
    {
        var state = keyboard.State();
        var modifiers = PageModifiers.None;
        if (state.leftShift || state.rightShift)
            modifiers |= PageModifiers.Shift;
        if (state.leftCtrl || state.rightCtrl)
            modifiers |= PageModifiers.Control;
        if (state.leftAlt || state.rightAlt)
            modifiers |= PageModifiers.Alt;
        if (state.activeKeys.Contains("LWIN") || state.activeKeys.Contains("RWIN"))
            modifiers |= PageModifiers.Meta;
        return modifiers;
    }

    internal static bool TryAcceptCapsLock(VirtualKeyboard keyboard, KeyboardEvent input) =>
        KeyboardPage.Bound
        && keyboard == _keyboard
        && FocusedComposer != null
        && input is { KeyPressStyle: 2, Value: [var key, ..] }
        && string.Equals(key, nameof(VirtualKeyCode.CAPITAL), StringComparison.OrdinalIgnoreCase)
        && ImeHost.Current?.TryPostModifier(KeyStroke.FromModifier(VirtualKey.Capital, KeyStrokeKind.ModifierPress))
            == true;

    internal static int ReadModifiers(VirtualKeyboard keyboard)
    {
        if (keyboard != _keyboard)
            return 0;
        var sticky = Sticky(keyboard);
        var held = Held(keyboard);
        int mask = 0;
        for (var i = 0; i < MirroredModifiers.Length; i++)
        {
            var key = (VirtualKeyCode)MirroredModifiers[i];
            if (sticky.Contains(key) || held.Contains(key))
                mask |= 1 << i;
        }
        return mask;
    }

    internal static void MirrorModifiers(VirtualKeyboard keyboard, int before)
    {
        var host = ImeHost.Current;
        if (host == null || keyboard != _keyboard)
            return;
        int after = ReadModifiers(keyboard);
        int changed = before ^ after;
        for (var i = 0; i < MirroredModifiers.Length; i++)
        {
            var bit = 1 << i;
            if ((changed & bit) == 0)
                continue;
            var down = (after & bit) != 0;
            if (!down || (KeyboardPage.Bound && FocusedComposer != null))
            {
                host.TryPostModifier(
                    KeyStroke.FromModifier(
                        MirroredModifiers[i],
                        down ? KeyStrokeKind.ModifierDown : KeyStrokeKind.ModifierUp
                    )
                );
            }
        }
    }

    internal static bool TryAcceptReturn(FocusTicket source) =>
        _keyboard != null
        && TryAccept(_keyboard, new KeyboardEvent(0, ["RETURN"], "Enter", null), source, includePageKeys: false);
}
