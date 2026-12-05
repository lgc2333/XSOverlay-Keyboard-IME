using System.Numerics;

namespace XSOverlayKeyboardIme.Page;

internal sealed record CandidateScrollArea(
    float Left,
    float Top,
    float Right,
    float Bottom,
    float ScrollX,
    float ScrollY
)
{
    internal bool IsValid =>
        float.IsFinite(Left)
        && float.IsFinite(Top)
        && float.IsFinite(Right)
        && float.IsFinite(Bottom)
        && Right > Left
        && Bottom > Top
        && ScrollX is >= 0 and <= 1
        && ScrollY is >= 0 and <= 1;

    internal bool Contains(Vector2 hit) => hit.X >= Left && hit.X <= Right && hit.Y >= Top && hit.Y <= Bottom;
}
