using System.Linq;
using XSOverlayKeyboardIme.Ime;

namespace XSOverlayKeyboardIme.Page
{
    internal static class CompositionPayload
    {
        internal static object Build(CompositionView view) =>
            new
            {
                preedit = view.Preedit,
                selected = view.Selected,
                selectionStart = view.Selection.Start,
                selectionEnd = view.Selection.End,
                composing = view.Composing,
                candidates = view.Candidates.Select(candidate => candidate ?? string.Empty),
            };
    }
}
