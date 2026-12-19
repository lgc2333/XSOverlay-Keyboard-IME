using System;
using System.Collections.Generic;
using System.Globalization;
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
        internal static readonly AllowedInputMethod[] BuiltIn =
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

        internal static bool IsAllowed(LanguageProfile profile, string extra)
        {
            foreach (AllowedInputMethod item in BuiltIn)
            {
                if (item.Matches(profile))
                    return true;
            }

            foreach (AllowedInputMethod item in Parse(extra))
            {
                if (item.Matches(profile))
                    return true;
            }

            return false;
        }

        internal static List<AllowedInputMethod> Parse(string text)
        {
            var result = new List<AllowedInputMethod>();
            if (string.IsNullOrWhiteSpace(text))
                return result;

            foreach (string raw in text.Split(new[] { ';', ',', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string[] parts = raw.Trim().Split(new[] { ':' }, StringSplitOptions.RemoveEmptyEntries);
                ushort? language = null;
                string serviceText;
                string profileText;

                if (parts.Length == 2)
                {
                    serviceText = parts[0];
                    profileText = parts[1];
                }
                else if (parts.Length == 3)
                {
                    string languageText = parts[0].Trim();
                    if (
                        languageText.StartsWith("0x", StringComparison.OrdinalIgnoreCase)
                    )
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
                    serviceText = parts[1];
                    profileText = parts[2];
                }
                else
                {
                    continue;
                }

                if (
                    !Guid.TryParse(serviceText.Trim(), out Guid service)
                    || !Guid.TryParse(profileText.Trim(), out Guid profile)
                )
                    continue;

                result.Add(new AllowedInputMethod(language, service, profile));
            }

            return result;
        }
    }
}
