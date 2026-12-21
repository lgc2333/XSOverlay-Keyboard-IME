using System.Collections.Generic;
using System.Text.Json;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Takeover;
using Xunit;

namespace XSOverlayKeyboardIme.Tests
{
    public sealed class CandidateDigitTests
    {
        [Fact]
        public void A_missing_index_cannot_select_the_first_candidate()
        {
            var message = JsonSerializer.Deserialize<FocusMessage>(
                """{"kind":"candidate"}""",
                JsonSerializerOptions.Web
            );

            Assert.False(CandidateDigit.TryRead(message.Index, out _, out _));
        }

        [Fact]
        public void The_first_candidate_is_the_one_key()
        {
            Assert.True(CandidateDigit.TryRead(0, out char digit, out VirtualKey key));
            Assert.Equal('1', digit);
            Assert.Equal(VirtualKey.One, key);
        }

        [Fact]
        public void The_ninth_candidate_is_still_a_digit()
        {
            Assert.True(CandidateDigit.TryRead(8, out char digit, out VirtualKey key));
            Assert.Equal('9', digit);
            Assert.Equal(VirtualKey.Nine, key);
        }

        [Fact]
        public void A_candidate_keeps_its_origin_and_shift_until_delivery()
        {
            var press = new PageKey(PageKeyStyle.Candidate, null, "3", PageModifiers.Shift, VirtualKey.Three);
            var strokes = new List<KeyStroke>();

            Assert.Equal(
                KeyOwnership.Ime,
                KeyStrokeReader.Read(press, TakeoverGate.Composing, strokes, includePageKeys: true)
            );
            KeyStroke stroke = Assert.Single(strokes);
            Assert.Equal(KeyStrokeKind.Candidate, stroke.Kind);
            Assert.Equal(VirtualKey.Three, stroke.Key);
            Assert.True(stroke.Shift);
            Assert.True(stroke.CountsAsComposition);

            Assert.Equal(
                KeyOwnership.Swallow,
                KeyStrokeReader.Read(press, TakeoverGate.Idle, strokes, includePageKeys: true)
            );
            Assert.Empty(strokes);
        }

        [Fact]
        public void Win_plus_a_candidate_is_swallowed_like_win_plus_a_digit()
        {
            var press = new PageKey(PageKeyStyle.Candidate, null, "1", PageModifiers.Meta, VirtualKey.One);
            var strokes = new List<KeyStroke>();

            Assert.Equal(
                KeyOwnership.Swallow,
                KeyStrokeReader.Read(press, TakeoverGate.Composing, strokes, includePageKeys: true)
            );
            Assert.Empty(strokes);
        }

        [Theory]
        [InlineData(-1)]
        [InlineData(9)]
        [InlineData(1000)]
        [InlineData(int.MaxValue)]
        public void A_candidate_the_bar_cannot_number_carries_no_key(int index)
        {
            Assert.False(CandidateDigit.TryRead(index, out char digit, out VirtualKey key));
            Assert.Equal('\0', digit);
            Assert.Equal((VirtualKey)0, key);
        }
    }
}
