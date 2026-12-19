using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Takeover;
using Xunit;

namespace XSOverlayKeyboardIme.Tests
{
    public sealed class CandidateDigitTests
    {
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
