using System.Reflection;
using HarmonyLib;
using XSOverlay.API;
using XSOverlay.Integrations.VRChat;
using XSOverlayKeyboardIme.Page;

namespace XSOverlayKeyboardIme.Game.Patches;

internal static class ChatboxPatches
{
    [HarmonyPatch]
    private static class TargetDiscovery
    {
        private static readonly System.Type Session = AccessTools.TypeByName("XSOverlay.App.Processes.VrChatSession");
        private static readonly PropertyInfo Osc = AccessTools.DeclaredProperty(Session, "Osc");

        private static MethodBase TargetMethod() => AccessTools.DeclaredMethod(Session, "Start");

        private static void Postfix(object __instance) =>
            ChatboxIntegration.Attach((VRChatOscService)Osc.GetValue(__instance));
    }

    [HarmonyPatch(typeof(ApiServer), nameof(ApiServer.Send))]
    private static class SubmissionResult
    {
        private static void Postfix(ApiMessage __0)
        {
            if (__0 is { Sender: "xsoverlay", Target: KeyboardPage.Sender, Command: "VRChatChatboxTextResult" })
                ChatboxIntegration.CompleteSubmission(__0.JsonData);
        }
    }
}
