using System;
using System.Collections.Generic;
using System.Numerics;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.CompilerServices;
using HarmonyLib;
using XSOverlay.Overlays.Content.Browser;
using XSOverlay.Overlays.Interaction;
using XSOverlay.Platform;
using XSOverlay.XR;
using XSOverlayKeyboardIme.Page;

namespace XSOverlayKeyboardIme.Game.Patches;

[HarmonyPatch(typeof(ControllerPointer), nameof(ControllerPointer.Update))]
internal static class CandidateScrollPatch
{
    private static readonly AccessTools.FieldRef<ControllerPointer, Vector2> Cursor = AccessTools.FieldRefAccess<
        ControllerPointer,
        Vector2
    >("currentUv");
    private static readonly ConditionalWeakTable<ScrollMotion, CandidateTarget> Targets = new();

    private static IEnumerable<CodeInstruction> Transpiler(IEnumerable<CodeInstruction> instructions)
    {
        var sample = AccessTools.DeclaredMethod(typeof(ScrollMotion), nameof(ScrollMotion.Sample));
        var value = AccessTools.PropertyGetter(typeof(ActionValue), nameof(ActionValue.Value));
        var code = new List<CodeInstruction>(instructions);
        int call = code.FindIndex(instruction => instruction.Calls(sample));
        if (call < 0 || code.FindIndex(call + 1, instruction => instruction.Calls(sample)) >= 0)
            throw new InvalidOperationException("The controller scroll sampler was not found at a unique call site.");

        // The native sample reads Y from the ActionValue local. Pass that same value to the adapter.
        int axis = code.FindLastIndex(call - 1, instruction => instruction.Calls(value));
        if (axis <= 0 || !(code[axis - 1].opcode == OpCodes.Ldloca || code[axis - 1].opcode == OpCodes.Ldloca_S))
            throw new InvalidOperationException("The controller scroll action value was not found.");

        var loadPointer = new CodeInstruction(OpCodes.Ldarg_0);
        loadPointer.labels.AddRange(code[call].labels);
        loadPointer.blocks.AddRange(code[call].blocks);
        code[call] = new CodeInstruction(
            OpCodes.Call,
            AccessTools.DeclaredMethod(typeof(CandidateScrollPatch), nameof(Sample))
        );
        var loadAction = code[axis - 1];
        code.InsertRange(call, [loadPointer, new CodeInstruction(loadAction.opcode, loadAction.operand)]);
        return code;
    }

    private static int Sample(
        ScrollMotion motion,
        float vertical,
        float speed,
        float delta,
        bool desktop,
        ControllerPointer pointer,
        in ActionValue action
    )
    {
        var area = KeyboardPage.ScrollArea;
        var browser = pointer.Hovered as BrowserOverlay;
        var target = Targets.GetValue(motion, static _ => new CandidateTarget());
        var inCandidates =
            area != null
            && browser is { IsKeyboard: true, FrameWidth: > 0, FrameHeight: > 0 }
            && area.Contains(Cursor(pointer));
        var current = inCandidates ? browser : null;
        if (!ReferenceEquals(target.Browser, current))
        {
            motion.Reset();
            target.Browser = current;
        }
        if (!inCandidates)
            return motion.Sample(vertical, speed, delta, desktop);

        int pixels = motion.Sample(action.Active ? action.Value.X : 0f, speed, delta, desktop: false);
        if (pixels != 0)
        {
            var x = Math.Clamp((int)(area.ScrollX * browser.FrameWidth), 0, browser.FrameWidth - 1);
            var y = Math.Clamp((int)(area.ScrollY * browser.FrameHeight), 0, browser.FrameHeight - 1);
            browser.Input.Mouse(MouseAction.Wheel, x, y, MouseButton.Left, 1, pixels, 0);
        }
        return 0;
    }

    private sealed class CandidateTarget
    {
        internal BrowserOverlay Browser;
    }
}
