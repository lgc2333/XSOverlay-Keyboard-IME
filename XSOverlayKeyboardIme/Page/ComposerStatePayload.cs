using System.Linq;
using XSOverlayKeyboardIme.Ime;

namespace XSOverlayKeyboardIme.Page
{
    internal static class ComposerStatePayload
    {
        internal static object Build(ComposerState state) =>
            new
            {
                active = state.Active,
                ime = state.Ime,
                activeProfile = state.ActiveProfile,
                candidateClick = state.CandidateClick,
                profiles = state.Profiles.Select(profile => new { name = profile.Name, language = profile.Language }),
            };
    }
}
