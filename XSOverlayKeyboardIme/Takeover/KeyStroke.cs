using XSOverlayKeyboardIme.Input;

namespace XSOverlayKeyboardIme.Takeover
{
    /// <summary>What one stroke carries. See ADR 0036.</summary>
    internal enum KeyStrokeKind
    {
        /// <summary>A character the page already resolved.</summary>
        Text,

        /// <summary>A digit that expires when composition ends. See ADR 0071.</summary>
        Candidate,

        /// <summary>A named key, optionally with shift held.</summary>
        Key,

        /// <summary>The system's own language switch, Win+Space.</summary>
        System,

        /// <summary>An explicit modifier transition decided by XSOverlay. See ADR 0040.</summary>
        ModifierDown,
        ModifierUp,
        ModifierPress,
    }

    /// <summary>One key the composition host receives: a typed character or a named key.</summary>
    internal readonly struct KeyStroke
    {
        private KeyStroke(char text, VirtualKey key, bool shift, KeyStrokeKind kind)
        {
            Text = text;
            Key = key;
            Shift = shift;
            Kind = kind;
        }

        internal KeyStrokeKind Kind { get; }

        internal char Text { get; }

        internal VirtualKey Key { get; }

        internal bool Shift { get; }

        internal static KeyStroke FromText(char text, VirtualKey key, bool shift, bool candidate = false)
        {
            return new KeyStroke(text, key, shift, candidate ? KeyStrokeKind.Candidate : KeyStrokeKind.Text);
        }

        internal static KeyStroke FromKey(VirtualKey key, bool shift)
        {
            return new KeyStroke(default, key, shift, KeyStrokeKind.Key);
        }

        /// <summary>The language switch belongs to Windows, so it is a chord, not a key.</summary>
        internal static KeyStroke FromSystem()
        {
            return new KeyStroke(default, default, false, KeyStrokeKind.System);
        }

        /// <summary>XSOverlay already decided which transition this modifier needs.</summary>
        internal static KeyStroke FromModifier(VirtualKey key, KeyStrokeKind kind)
        {
            return new KeyStroke(default, key, false, kind);
        }

        internal bool IsModifier =>
            Kind is KeyStrokeKind.ModifierDown or KeyStrokeKind.ModifierUp or KeyStrokeKind.ModifierPress;

        internal bool CountsAsComposition => Kind is KeyStrokeKind.Text or KeyStrokeKind.Key or KeyStrokeKind.Candidate;

        internal string Describe()
        {
            switch (Kind)
            {
                case KeyStrokeKind.Text:
                case KeyStrokeKind.Candidate:
                    return "'" + Text + "'";
                case KeyStrokeKind.System:
                    return "Win+Space";
                case KeyStrokeKind.ModifierDown:
                    return Key + " down";
                case KeyStrokeKind.ModifierUp:
                    return Key + " up";
                case KeyStrokeKind.ModifierPress:
                    return Key + " press";
                default:
                    return Key + (Shift ? " shift" : string.Empty);
            }
        }
    }
}
