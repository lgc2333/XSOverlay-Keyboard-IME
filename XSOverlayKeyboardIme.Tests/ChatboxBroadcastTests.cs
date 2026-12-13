using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using XSOverlayKeyboardIme.Chatbox;
using Xunit;

namespace XSOverlayKeyboardIme.Tests
{
    public sealed class ChatboxBroadcastTests
    {
        private static readonly string[] CoalescedPreviews = { "first", "latest" };
        private static readonly string[] PreviewsAfterRebinding = { "draft", "new draft" };
        private static readonly string[] PreviewsFromReplacementPage = { "old draft", "replacement draft" };
        private static readonly string[] ResumedDraftPreviews = { "draft", "draft" };
        private static readonly string[] PreviewsAfterRefocus = { "old draft", "new draft" };
        private static readonly string[] WhitespacePreviews = { " ", " " };

        private readonly List<(string Address, object[] Arguments)> _osc = new();
        private readonly List<(string Page, ChatboxRefresh Refresh)> _refreshes = new();
        private readonly Queue<Action> _pendingRefreshes = new();
        private readonly ChatboxBroadcast _broadcast;
        private string _page;

        public ChatboxBroadcastTests()
        {
            _broadcast = new ChatboxBroadcast(
                (address, arguments) => _osc.Add((address, arguments)),
                _pendingRefreshes.Enqueue,
                refresh => _refreshes.Add((_page, refresh))
            );
            BindPage("original");
        }

        [Fact]
        public void Updates_at_most_once_per_second_and_sends_the_latest_pending_text()
        {
            Snapshot("first");
            _broadcast.Pump(0);
            Snapshot("intermediate");
            _broadcast.Pump(200);
            Snapshot("latest");
            _broadcast.Pump(999);
            Assert.Equal("first", Assert.Single(Texts()));
            _broadcast.Pump(1000);
            Assert.Equal(CoalescedPreviews, Texts());
            Assert.All(
                _osc.Where(message => message.Address == "/chatbox/input"),
                message =>
                {
                    Assert.Equal(true, message.Arguments[1]);
                    Assert.Equal(false, message.Arguments[2]);
                }
            );
        }

        [Fact]
        public void Limits_the_preview_without_splitting_a_surrogate_pair_or_resending_overflow_edits()
        {
            string prefix = new string('a', 143);
            Snapshot(prefix + "😀tail");
            _broadcast.Pump(0);
            Assert.Equal(prefix, Assert.Single(Texts()));
            Snapshot(prefix + "😀changed tail");
            _broadcast.Pump(1000);
            Assert.Single(Texts());
            Snapshot("b" + new string('a', 142) + "😀tail");
            _broadcast.Pump(1000);
            Assert.Equal("b" + new string('a', 142), Texts()[1]);
        }

        [Fact]
        public void Submission_cancels_pending_previews_and_preserves_the_native_message()
        {
            Snapshot("preview");
            _broadcast.Pump(0);
            Snapshot("queued preview");
            var preSubmitRevision = LatestRefresh.Revision;
            _broadcast.BeginSubmission();
            Snapshot("stale queued page update");
            _broadcast.Pump(1000);
            _broadcast.CompleteSubmission(1200, true);
            DrainRefreshes();

            Assert.True(LatestRefresh.Success);
            Assert.Null(LatestRefresh.Error);
            Snapshot("late pre-submit page update", revision: preSubmitRevision);
            _broadcast.Pump(2000);
            Assert.Equal("preview", Assert.Single(Texts()));
            Assert.False(LatestTyping());

            _broadcast.BeginEditing();
            Snapshot("next draft");
            _broadcast.Pump(2199);
            Assert.Single(Texts());
            _broadcast.Pump(2200);
            Assert.Equal("next draft", Texts()[1]);
        }

        [Theory]
        [InlineData(false)]
        [InlineData(true)]
        public void Page_can_resume_typing_and_previews_with_the_serialized_revision_after_send(bool reopen)
        {
            _broadcast.BeginSubmission();
            _broadcast.CompleteSubmission(0, true);
            DrainRefreshes();
            if (reopen)
                ReplacePage();

            var refresh = JsonSerializer.SerializeToElement(LatestRefresh);
            var revision = refresh.GetProperty("revision").GetInt32();
            Assert.Equal(!reopen, refresh.GetProperty("success").GetBoolean());
            Assert.Equal(JsonValueKind.Null, refresh.GetProperty("error").ValueKind);
            _broadcast.BeginEditing();
            Snapshot("next draft", revision: revision);
            _broadcast.Pump(1000);

            Assert.True(LatestTyping());
            Assert.Equal("next draft", Assert.Single(Texts()));
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void Page_bound_during_a_submission_receives_a_new_revision_without_the_old_outcome(bool success)
        {
            Snapshot("draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            ReplacePage();
            var inFlightRevision = LatestRefresh.Revision;
            _broadcast.Pump(100);
            _broadcast.CompleteSubmission(200, success, "Old error");
            DrainRefreshes();

            Assert.Equal("replacement", _refreshes[^1].Page);
            Assert.True(LatestRefresh.Revision > inFlightRevision);
            Assert.False(LatestRefresh.Success);
            Assert.Null(LatestRefresh.Error);
            Snapshot("late active snapshot", revision: inFlightRevision);
            _broadcast.Pump(1200);
            Assert.Equal("draft", Assert.Single(Texts()));
            Assert.False(LatestTyping());

            Snapshot("new draft");
            _broadcast.Pump(1200);
            Assert.Equal(PreviewsAfterRebinding, Texts());
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void Rebinding_before_the_dispatcher_drains_discards_the_old_queued_outcome(bool success)
        {
            Snapshot("old draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.CompleteSubmission(100, success, "Old error");
            ReplacePage();
            Snapshot("replacement draft");
            DrainRefreshes();
            _broadcast.Pump(1100);

            var refresh = Assert.Single(_refreshes, publication => publication.Page == "replacement").Refresh;
            Assert.False(refresh.Success);
            Assert.Null(refresh.Error);
            Assert.Equal(PreviewsFromReplacementPage, Texts());
            Assert.True(LatestTyping());
        }

        [Fact]
        public void Overlapping_submissions_pause_previews_until_the_last_result()
        {
            Snapshot("draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.BeginSubmission();
            _broadcast.Pump(100);

            _broadcast.CompleteSubmission(200, false, "Earlier failure");
            DrainRefreshes();
            _broadcast.Pump(1200);
            Assert.Single(_refreshes);
            Assert.Equal("draft", Assert.Single(Texts()));
            Assert.False(LatestTyping());

            _broadcast.CompleteSubmission(1300, false, "Final failure");
            DrainRefreshes();
            _broadcast.Pump(2300);
            Assert.False(LatestRefresh.Success);
            Assert.Equal("Final failure", LatestRefresh.Error);
            Assert.Equal(ResumedDraftPreviews, Texts());
            Assert.True(LatestTyping());
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void Any_success_ends_an_edit_with_overlapping_submissions(bool firstResultSucceeded)
        {
            Snapshot("draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.BeginSubmission();
            _broadcast.Pump(100);

            _broadcast.CompleteSubmission(200, firstResultSucceeded, "first result");
            DrainRefreshes();
            Assert.Single(_refreshes);
            _broadcast.CompleteSubmission(300, !firstResultSucceeded, "second result");
            DrainRefreshes();
            _broadcast.Pump(1300);

            Assert.True(LatestRefresh.Success);
            Assert.Equal(firstResultSucceeded ? "second result" : null, LatestRefresh.Error);
            Assert.Equal("draft", Assert.Single(Texts()));
            Assert.False(LatestTyping());
        }

        [Fact]
        public void A_batch_that_crosses_bindings_publishes_the_revision_without_an_ambiguous_outcome()
        {
            _broadcast.BeginSubmission();
            ReplacePage();
            _broadcast.BeginSubmission();

            _broadcast.CompleteSubmission(200, true);
            _broadcast.CompleteSubmission(300, false, "Unattributed error");
            DrainRefreshes();

            Assert.Equal("replacement", _refreshes[^1].Page);
            Assert.False(LatestRefresh.Success);
            Assert.Null(LatestRefresh.Error);
            Snapshot("new draft");
            _broadcast.Pump(1300);
            Assert.Equal("new draft", Assert.Single(Texts()));
        }

        [Fact]
        public void A_batch_that_crosses_edits_on_the_same_page_publishes_only_the_revision()
        {
            _broadcast.BeginSubmission();
            _broadcast.BeginEditing();
            _broadcast.BeginSubmission();

            _broadcast.CompleteSubmission(200, true);
            _broadcast.CompleteSubmission(300, false, "Unattributed error");
            DrainRefreshes();

            Assert.True(LatestRefresh.Revision > 0);
            Assert.False(LatestRefresh.Success);
            Assert.Null(LatestRefresh.Error);
            Snapshot("new draft");
            _broadcast.Pump(1300);
            Assert.Equal("new draft", Assert.Single(Texts()));
        }

        [Fact]
        public void Refocusing_before_a_queued_success_keeps_the_new_edit_open()
        {
            Snapshot("old draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.CompleteSubmission(100, true);
            _broadcast.BeginEditing();
            DrainRefreshes();

            Assert.False(LatestRefresh.Success);
            Assert.Null(LatestRefresh.Error);
            Snapshot("new draft");
            _broadcast.Pump(1100);
            Assert.Equal(PreviewsAfterRefocus, Texts());
            Assert.True(LatestTyping());
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void Refocusing_does_not_hide_a_native_failure_from_the_same_page(bool refocusBeforeReply)
        {
            Snapshot("old draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            if (refocusBeforeReply)
                _broadcast.BeginEditing();
            _broadcast.CompleteSubmission(200, false, "Native error");
            if (!refocusBeforeReply)
                _broadcast.BeginEditing();
            DrainRefreshes();

            Assert.False(LatestRefresh.Success);
            Assert.Equal("Native error", LatestRefresh.Error);
            Snapshot("new draft");
            _broadcast.Pump(1200);
            Assert.Equal(PreviewsAfterRefocus, Texts());
            Assert.True(LatestTyping());
        }

        [Fact]
        public void Failed_submission_reports_the_error_and_restores_the_draft_without_a_new_snapshot()
        {
            Snapshot("draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.Pump(100);
            Assert.False(LatestTyping());

            _broadcast.CompleteSubmission(200, false, "Native error");
            DrainRefreshes();
            _broadcast.Pump(200);
            Assert.False(LatestRefresh.Success);
            Assert.Equal("Native error", LatestRefresh.Error);
            Assert.True(LatestTyping());
            _broadcast.Pump(1200);
            Assert.Equal(ResumedDraftPreviews, Texts());
        }

        [Fact]
        public void Closing_during_a_failed_submission_does_not_restore_the_old_draft()
        {
            Snapshot("draft");
            _broadcast.Pump(0);
            _broadcast.BeginSubmission();
            _broadcast.ClosePage();
            _broadcast.Pump(100);
            _broadcast.CompleteSubmission(200, false);
            DrainRefreshes();
            _broadcast.Pump(1200);

            Assert.Single(_refreshes);
            Assert.Equal("draft", Assert.Single(Texts()));
            Assert.False(LatestTyping());
        }

        [Fact]
        public void Clearing_or_disabling_drops_pending_text_and_reactivation_sends_whitespace_unchanged()
        {
            Snapshot(" ");
            _broadcast.Pump(0);
            Snapshot("queued");
            Snapshot("");
            _broadcast.Pump(1000);
            Assert.Equal(" ", Assert.Single(Texts()));
            Snapshot(" ");
            _broadcast.Pump(1000);
            Assert.Equal(WhitespacePreviews, Texts());
            Snapshot("never sent");
            Snapshot("never sent", active: false);
            _broadcast.Pump(2000);
            Assert.Equal(2, Texts().Length);
            Assert.False(LatestTyping());
        }

        private ChatboxRefresh LatestRefresh => _refreshes[^1].Refresh;

        private void BindPage(string page)
        {
            _page = page;
            _broadcast.BindPage();
        }

        private void ReplacePage()
        {
            _broadcast.ClosePage();
            BindPage("replacement");
        }

        private void DrainRefreshes()
        {
            while (_pendingRefreshes.TryDequeue(out var publish))
                publish();
        }

        private void Snapshot(string text, bool active = true, int? revision = null) =>
            _broadcast.TryUpdate(active, text, false, revision ?? LatestRefresh.Revision);

        private string[] Texts() =>
            _osc.Where(message => message.Address == "/chatbox/input")
                .Select(message => (string)message.Arguments[0])
                .ToArray();

        private bool LatestTyping() => (bool)_osc.Last(message => message.Address == "/chatbox/typing").Arguments[0];
    }
}
