using XSOverlayKeyboardIme.Input;

namespace XSOverlayKeyboardIme.Takeover
{
    /// <summary>
    /// The digit a candidate carries on the bar: the first nine are 1 to 9. Picking a
    /// candidate is pressing its digit; what the IME does with that key stays its answer.
    /// </summary>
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
