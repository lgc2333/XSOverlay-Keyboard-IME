using System;
using System.Text.Json.Serialization;

namespace XSOverlayKeyboardIme.Chatbox
{
    /// <summary>Coordinates native submissions and silent OSC previews of composer text.</summary>
    internal sealed class ChatboxBroadcast
    {
        private readonly Action<string, object[]> _send;
        private readonly Action<Action> _postRefresh;
        private readonly Action<ChatboxRefresh> _refreshPage;
        private int _revision;
        private object _pageLifetime;
        private object _editLifetime;
        private object _submissionPage;
        private object _submissionEdit;
        private int _pendingSubmissions;
        private bool _submissionSucceeded;
        private bool _active;
        private bool _submitting;
        private bool _typing;
        private string _text = string.Empty;
        private string _sentText = string.Empty;
        private long? _lastSent;

        internal ChatboxBroadcast(
            Action<string, object[]> send,
            Action<Action> postRefresh,
            Action<ChatboxRefresh> refreshPage
        )
        {
            _send = send;
            _postRefresh = postRefresh;
            _refreshPage = refreshPage;
        }

        internal void BindPage()
        {
            _pageLifetime = new object();
            _editLifetime = new object();
            _refreshPage(new ChatboxRefresh(_revision, false, null));
        }

        internal void ClosePage()
        {
            _pageLifetime = null;
            _editLifetime = null;
            ClearPreview();
        }

        internal void BeginEditing()
        {
            if (_pageLifetime == null)
                return;
            _editLifetime = new object();
            if (_pendingSubmissions != 0)
                ClearPreview();
        }

        internal bool TryUpdate(bool active, string text, bool submitting, int revision)
        {
            if (_pageLifetime == null || _pendingSubmissions != 0 || revision != _revision)
                return false;
            _active = active;
            _text = Preview(text ?? string.Empty);
            _submitting = submitting;
            if (!active || _text.Length == 0)
                _sentText = string.Empty;
            return true;
        }

        internal void BeginSubmission()
        {
            if (_pendingSubmissions == 0)
            {
                _submissionPage = _pageLifetime;
                _submissionEdit = _editLifetime;
                _submissionSucceeded = false;
            }
            // Native replies have no request ID. Only a batch from one edit can report an outcome.
            else if (_submissionEdit != _editLifetime)
                _submissionEdit = null;
            _revision++;
            _pendingSubmissions++;
        }

        internal void CompleteSubmission(long nowMilliseconds, bool success, string message = null)
        {
            if (_pendingSubmissions == 0)
                return;
            _pendingSubmissions--;
            _submissionSucceeded |= success;
            if (success && _submissionEdit != null && _submissionEdit == _editLifetime)
                ClearPreview();
            if (_pendingSubmissions != 0)
                return;

            // A page bound during the send may have received the in-flight revision.
            _revision++;
            _lastSent = nowMilliseconds;
            _sentText = string.Empty;
            var page = _pageLifetime;
            if (page == null)
                return;
            var edit = _submissionEdit;
            var revision = _revision;
            var succeeded = _submissionSucceeded;
            // A failure can report to its original page after the user begins a new edit.
            var error = !success && edit != null && _submissionPage == page ? message ?? string.Empty : null;
            _postRefresh(() =>
            {
                // A replacement binding publishes its own revision when it registers.
                // A binding already present at completion needs the revision even for an older edit's result.
                if (_pageLifetime == page)
                    _refreshPage(new ChatboxRefresh(revision, succeeded && _editLifetime == edit, error));
            });
        }

        internal void ResetDelivery()
        {
            _typing = false;
            _sentText = string.Empty;
        }

        internal void Pump(long nowMilliseconds)
        {
            bool typing = _active && !_submitting && _pendingSubmissions == 0;
            bool typingChanged = _typing != typing;
            if (typingChanged)
            {
                _typing = typing;
                _send("/chatbox/typing", new object[] { typing });
            }
            if (!typing || _text.Length == 0 || _text == _sentText)
                return;
            if (_lastSent.HasValue && nowMilliseconds - _lastSent.Value < 1000)
                return;

            _lastSent = nowMilliseconds;
            _sentText = _text;
            _send("/chatbox/input", new object[] { _text, true, false });
            if (!typingChanged)
                _send("/chatbox/typing", new object[] { true });
        }

        private void ClearPreview()
        {
            _active = false;
            _text = string.Empty;
            _submitting = false;
            _sentText = string.Empty;
        }

        private static string Preview(string text)
        {
            if (text.Length <= 144)
                return text;
            int length = char.IsHighSurrogate(text[143]) && char.IsLowSurrogate(text[144]) ? 143 : 144;
            return text.Substring(0, length);
        }
    }

    internal readonly record struct ChatboxRefresh(
        [property: JsonPropertyName("revision")] int Revision,
        [property: JsonPropertyName("success")] bool Success,
        [property: JsonPropertyName("error")] string Error
    );
}
