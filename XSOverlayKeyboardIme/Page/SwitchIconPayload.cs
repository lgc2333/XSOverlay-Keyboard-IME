using XSOverlayKeyboardIme.Ime;

namespace XSOverlayKeyboardIme.Page
{
    internal static class SwitchIconPayload
    {
        internal static object Build(InputModeView view) =>
            view == null
                ? null
                : new
                {
                    kind = view.Kind,
                    enabled = view.Enabled,
                    tooltip = view.Tooltip,
                    glyph = view.Glyph,
                    font = view.Font,
                    width = view.Icon?.Width ?? 0,
                    height = view.Icon?.Height ?? 0,
                    rgba = view.Icon?.Rgba,
                    tint = view.Icon?.Tint ?? false,
                };
    }
}
