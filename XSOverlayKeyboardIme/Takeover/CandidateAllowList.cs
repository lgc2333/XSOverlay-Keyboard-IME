using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using XSOverlayKeyboardIme.Ime;

namespace XSOverlayKeyboardIme.Takeover
{
    internal readonly struct AllowedInputMethod
    {
        internal AllowedInputMethod(ushort? language, Guid service, Guid profile)
        {
            Language = language;
            Service = service;
            Profile = profile;
        }

        internal ushort? Language { get; }
        internal Guid Service { get; }
        internal Guid Profile { get; }

        internal bool Matches(LanguageProfile profile)
        {
            if (
                profile.Type != KeyboardInputType.TextService
                || profile.Service != Service
                || profile.Profile != Profile
            )
                return false;
            return !Language.HasValue || Language.Value == profile.Language;
        }
    }

    /// <summary>
    /// The input methods whose digit keys are known to select candidates. Users can add
    /// their own profiles as <c>language:service:profile</c> or <c>service:profile</c>.
    /// </summary>
    internal static class CandidateAllowList
    {
        private static readonly char[] EntrySeparators = [';', ',', '\n', '\r'];
        private static readonly AllowedInputMethod[] BuiltIn =
        {
            new AllowedInputMethod(
                0x0804,
                new Guid("81d4e9c9-1d3b-41bc-9e6c-4b40bf79e35e"),
                new Guid("fa550b04-5ad7-411f-a5ac-ca038ec515d7")
            ),
            new AllowedInputMethod(
                0x0804,
                new Guid("e7ea138e-69f8-11d7-a6ea-00065b844310"),
                new Guid("e7ea138f-69f8-11d7-a6ea-00065b844311")
            ),
            new AllowedInputMethod(
                0x0804,
                new Guid("170462e1-875a-4dc4-a37d-eb3cefde9fef"),
                new Guid("a8805af7-e396-4ac8-b3c6-ba49083b7d22")
            ),
            new AllowedInputMethod(
                0x0404,
                new Guid("b115690a-ea02-48d5-a231-e3578d2fdf80"),
                new Guid("b2f9c502-1742-11d4-9790-0080c882687e")
            ),
            new AllowedInputMethod(
                0x0804,
                new Guid("86598fb9-66a2-463e-b9c2-aeb906d477ad"),
                new Guid("607fdf85-fcc8-4dbd-a365-41296f980c9c")
            ),
            new AllowedInputMethod(
                0x0804,
                new Guid("b722b5d7-0c4c-4933-a7b9-df8c91f2c643"),
                new Guid("0c7479af-f27f-488c-a46b-5bda6bf43e50")
            ),
        };

        /// <summary>Only a known text service can opt into digit clicks. See ADR 0070.</summary>
        internal static bool IsAllowed(
            LanguageProfile? profile,
            string extra,
            bool enabled = true,
            bool onlyAllowListed = true
        )
        {
            if (!enabled || profile is not { Type: KeyboardInputType.TextService } active)
                return false;
            if (!onlyAllowListed)
                return true;

            bool Matches(AllowedInputMethod item) => item.Matches(active);
            return BuiltIn.Any(Matches) || Parse(extra).Any(Matches);
        }

        internal static List<AllowedInputMethod> Parse(string text)
        {
            var result = new List<AllowedInputMethod>();
            if (string.IsNullOrWhiteSpace(text))
                return result;

            foreach (string raw in text.Split(EntrySeparators, StringSplitOptions.RemoveEmptyEntries))
            {
                // Preserve empty fields so a missing language cannot become a wildcard.
                string[] parts = raw.Split(':', StringSplitOptions.TrimEntries);
                if (
                    parts.Length is not (2 or 3)
                    || !Guid.TryParse(parts[^2], out Guid service)
                    || !Guid.TryParse(parts[^1], out Guid profile)
                )
                    continue;

                ushort? language = null;
                if (parts.Length == 3)
                {
                    string languageText = parts[0];
                    if (languageText.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
                        languageText = languageText.Substring(2);
                    if (
                        !ushort.TryParse(
                            languageText,
                            NumberStyles.HexNumber,
                            CultureInfo.InvariantCulture,
                            out ushort parsedLanguage
                        )
                    )
                        continue;
                    language = parsedLanguage;
                }

                result.Add(new AllowedInputMethod(language, service, profile));
            }

            return result;
        }
    }
}
