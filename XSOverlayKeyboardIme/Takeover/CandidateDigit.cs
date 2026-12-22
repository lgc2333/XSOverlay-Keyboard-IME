using XSOverlayKeyboardIme.Input;

namespace XSOverlayKeyboardIme.Takeover
{
    /// <summary>The candidate bar's digit-to-key mapping. See ADR 0071.</summary>
    internal static class CandidateDigit
    {
        internal const int Count = 9;

        internal static bool TryRead(int index, out char digit, out VirtualKey key)
        {
            digit = default;
            key = default;
            if (index < 0 || index >= Count)
            {
                return false;
            }

            digit = (char)('1' + index);
            key = (VirtualKey)((int)VirtualKey.One + index);
            return true;
        }
    }
}
