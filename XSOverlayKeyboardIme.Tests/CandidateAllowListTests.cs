using System;
using XSOverlayKeyboardIme.Ime;
using XSOverlayKeyboardIme.Takeover;
using Xunit;

namespace XSOverlayKeyboardIme.Tests
{
    public sealed class CandidateAllowListTests
    {
        private static LanguageProfile Profile(string service, string id, ushort language = 0x0804) =>
            new LanguageProfile(
                KeyboardInputType.TextService,
                language,
                Guid.Parse(service),
                Guid.Parse(id),
                IntPtr.Zero
            );

        [Fact]
        public void The_verified_microsoft_pinyin_profile_is_allowed()
        {
            var profile = Profile("81d4e9c9-1d3b-41bc-9e6c-4b40bf79e35e", "fa550b04-5ad7-411f-a5ac-ca038ec515d7");

            Assert.True(CandidateAllowList.IsAllowed(profile, string.Empty));
            Assert.False(CandidateAllowList.IsAllowed(profile, string.Empty, enabled: false));
        }

        [Fact]
        public void Wechat_and_iflytek_are_allowed()
        {
            Assert.True(
                CandidateAllowList.IsAllowed(
                    Profile("86598fb9-66a2-463e-b9c2-aeb906d477ad", "607fdf85-fcc8-4dbd-a365-41296f980c9c"),
                    string.Empty
                )
            );
            Assert.True(
                CandidateAllowList.IsAllowed(
                    Profile("b722b5d7-0c4c-4933-a7b9-df8c91f2c643", "0c7479af-f27f-488c-a46b-5bda6bf43e50"),
                    string.Empty
                )
            );
        }

        [Fact]
        public void A_user_can_add_an_unlisted_profile_with_its_language()
        {
            var profile = Profile(
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
                0x0409
            );
            string extra = "0x0409:11111111-1111-1111-1111-111111111111:22222222-2222-2222-2222-222222222222";

            Assert.True(CandidateAllowList.IsAllowed(profile, extra));
        }

        [Fact]
        public void A_profile_without_its_language_does_not_match_a_language_entry()
        {
            var profile = Profile(
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
                0x0804
            );

            Assert.False(
                CandidateAllowList.IsAllowed(
                    profile,
                    "0409:11111111-1111-1111-1111-111111111111:22222222-2222-2222-2222-222222222222"
                )
            );
        }

        [Fact]
        public void Disabling_the_list_allows_unlisted_text_services_only()
        {
            var unlisted = Profile("11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222");
            var layout = new LanguageProfile(
                KeyboardInputType.KeyboardLayout,
                0x0409,
                Guid.Empty,
                Guid.Empty,
                new IntPtr(1)
            );

            Assert.False(CandidateAllowList.IsAllowed(unlisted, ""));
            Assert.True(CandidateAllowList.IsAllowed(unlisted, "", onlyAllowListed: false));
            Assert.False(CandidateAllowList.IsAllowed(unlisted, "", enabled: false, onlyAllowListed: false));
            Assert.False(CandidateAllowList.IsAllowed(layout, "", onlyAllowListed: false));
            Assert.False(CandidateAllowList.IsAllowed(null, "", onlyAllowListed: false));
        }

        [Fact]
        public void An_explicit_two_part_entry_matches_all_languages_among_other_entries()
        {
            const string service = "11111111-1111-1111-1111-111111111111";
            const string profile = "22222222-2222-2222-2222-222222222222";
            string extra = $"invalid; {service} : {profile},bad";

            Assert.True(CandidateAllowList.IsAllowed(Profile(service, profile, 0x0409), extra));
            Assert.True(CandidateAllowList.IsAllowed(Profile(service, profile, 0x0804), extra));
        }

        [Theory]
        [InlineData(":11111111-1111-1111-1111-111111111111:22222222-2222-2222-2222-222222222222")]
        [InlineData("11111111-1111-1111-1111-111111111111::22222222-2222-2222-2222-222222222222")]
        [InlineData("11111111-1111-1111-1111-111111111111:22222222-2222-2222-2222-222222222222:")]
        public void Empty_fields_cannot_turn_a_malformed_entry_into_a_language_wildcard(string extra)
        {
            Assert.Empty(CandidateAllowList.Parse(extra));
        }

        [Fact]
        public void Malformed_extra_entries_are_ignored()
        {
            Assert.Empty(CandidateAllowList.Parse("not-a-guid; :; 0804:bad:guid"));
        }
    }
}
