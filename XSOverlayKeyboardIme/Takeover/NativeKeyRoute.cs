namespace XSOverlayKeyboardIme.Takeover
{
    internal static class NativeKeyRoute
    {
        // Layout-produced text, including AltGr and dead keys, stays in TranslateMessage.
        internal static bool UsesBrowser(int key, bool eaten, bool shortcut, bool layoutText) =>
            !eaten && CanRelay(key) && (!IsCharacter(key) || shortcut && !layoutText);

        internal static bool CanRelay(int key) =>
            key
                is 0x08
                    or 0x09
                    or 0x0D
                    or 0x10
                    or 0x11
                    or 0x12
                    or 0x1B
                    or 0x20
                    or (>= 0x21 and <= 0x28)
                    or 0x2D
                    or 0x2E
                    or 0x5B
                    or 0x5C
                    or (>= 0x30 and <= 0x39)
                    or (>= 0x41 and <= 0x5A)
                    or (>= 0x60 and <= 0x6B)
                    or (>= 0x6D and <= 0x87)
                    or (>= 0xA0 and <= 0xA5)
                    or (>= 0xBA and <= 0xC0)
                    or (>= 0xDB and <= 0xDE)
                    or 0xE2;

        private static bool IsCharacter(int key) =>
            key
                is 0x20
                    or (>= 0x30 and <= 0x39)
                    or (>= 0x41 and <= 0x5A)
                    or (>= 0x60 and <= 0x6F)
                    or (>= 0xBA and <= 0xC0)
                    or (>= 0xDB and <= 0xDF)
                    or 0xE2;
    }
}
