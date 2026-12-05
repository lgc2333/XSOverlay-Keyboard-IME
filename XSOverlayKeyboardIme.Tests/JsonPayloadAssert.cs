using System.Text.Json;
using Xunit;

namespace XSOverlayKeyboardIme.Tests
{
    internal static class JsonPayloadAssert
    {
        internal static void Equal(string expected, object actual)
        {
            string serialized = JsonSerializer.Serialize(actual);
            using var expectedJson = JsonDocument.Parse(expected);
            using var actualJson = JsonDocument.Parse(serialized);
            Assert.True(JsonElement.DeepEquals(expectedJson.RootElement, actualJson.RootElement), serialized);
        }
    }
}
