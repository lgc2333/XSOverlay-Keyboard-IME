using System;
using System.Collections.Generic;
using XSOverlayKeyboardIme.Takeover;
using Xunit;

namespace XSOverlayKeyboardIme.Tests;

public sealed class ForegroundLeaseLifecycleTests
{
    [Fact]
    public void Loss_inside_native_acquisition_revokes_before_restoring_and_clearing_the_page()
    {
        var host = new Host();
        var lease = host.Lease;
        var first = host.Open("page-a");
        bool allowedAfterLoss = true;
        bool workRetiredAfterLoss = false;
        int updatesDuringAcquire = -1;
        host.Activating = () =>
        {
            lease.NativeFocusLost("win32-WM_KILLFOCUS");
            allowedAfterLoss = lease.CanSend(first);
            workRetiredAfterLoss = host.PageWorkRetired;
            host.Drain();
            updatesDuringAcquire = host.Updates.Count;
        };

        lease.Request(first);
        host.Drain();

        Assert.False(allowedAfterLoss);
        Assert.True(workRetiredAfterLoss);
        Assert.Equal(0, updatesDuringAcquire);
        Assert.False(lease.CanSend(first));
        var clear = Assert.Single(host.Updates);
        Assert.Equal("clear", clear.Kind);
        Assert.Equal(first.Revision + 1, clear.Ticket.Revision);
        Assert.True(clear.Restored);
        Assert.Equal(Host.Desktop, host.Foreground);
    }

    [Fact]
    public void A_new_explicit_request_requires_host_cleanup_and_confirmation_for_the_current_clear()
    {
        var host = new Host();
        var lease = host.Lease;
        var first = host.Open("page-a");
        lease.Request(first);
        host.Drain();
        Assert.True(lease.CanSend(first));
        host.Updates.Clear();
        var next = new FocusTicket(first.Document, first.Revision + 1);
        var fresh = new FocusTicket(next.Document, next.Revision, 2);
        host.Restoring = () =>
        {
            lease.PageCleared(next);
            lease.Request(fresh);
            host.Drain();
        };

        lease.NativeFocusLost("win32-WM_ACTIVATE-inactive");
        Assert.False(lease.CanSend(first));
        host.Drain();

        var clear = Assert.Single(host.Updates);
        Assert.Equal("clear", clear.Kind);
        Assert.True(clear.Restored);
        Assert.Equal(Host.Desktop, host.Foreground);
        host.Updates.Clear();
        lease.PageCleared(new FocusTicket(first.Document, first.Revision));
        Assert.False(lease.Request(fresh));
        host.Drain();
        Assert.Empty(host.Updates);

        lease.PageCleared(clear.Ticket);
        Assert.False(lease.Request(first));
        host.Drain();
        Assert.Equal("open", Assert.Single(host.Updates).Kind);

        Assert.True(lease.Request(fresh));
        host.Drain();
        Assert.Equal("held", host.Updates[1].Kind);
        Assert.True(lease.CanSend(fresh));
        Assert.False(lease.CanSend(first));
    }

    [Fact]
    public void Foreground_check_for_an_old_key_cannot_revoke_a_newly_held_request()
    {
        var host = new Host();
        var lease = host.Lease;
        var first = host.Open("page-a");
        lease.Request(first);
        host.Drain();
        Assert.True(lease.CanSend(first));
        host.Updates.Clear();
        host.MoveToDesktop();
        var fresh = new FocusTicket(first.Document, first.Revision + 1, 2);
        host.CheckingFocus = () =>
        {
            lease.NativeFocusLost("win32-WM_ACTIVATE-inactive");
            host.Drain();
            lease.PageCleared(host.Updates[0].Ticket);
            lease.Request(fresh);
            host.Drain();
        };

        Assert.False(lease.CanSend(first));
        Assert.True(lease.CanSend(fresh));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Submit_reports_whether_the_previous_foreground_was_restored(bool hostStillFocused)
    {
        var host = new Host();
        var lease = host.Lease;
        var current = host.Open("page-a");
        Assert.True(lease.Request(current));
        host.Drain();
        host.Updates.Clear();
        if (!hostStillFocused)
            host.MoveToDesktop();

        lease.Submit(current);
        host.Drain();

        var clear = Assert.Single(host.Updates);
        Assert.Equal("submit-cleared", clear.Kind);
        Assert.Equal(current.Revision + 1, clear.Ticket.Revision);
        Assert.Equal(hostStillFocused, clear.Restored);
        Assert.False(lease.CanSend(current));
        Assert.Equal(Host.Desktop, host.Foreground);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Submission_recovery_preserves_the_previous_target_and_respects_new_foreground(bool switched)
    {
        var host = new Host();
        var lease = host.Lease;
        var current = host.Open("page-a");
        Assert.False(lease.Request(current, recovery: true));
        Assert.True(lease.Request(current));
        host.Drain();
        host.Updates.Clear();
        lease.Submit(current);
        host.Drain();

        var clear = Assert.Single(host.Updates).Ticket;
        lease.PageCleared(clear);
        if (switched)
            host.MoveToAnotherWindow();
        var recovered = new FocusTicket(clear.Document, clear.Revision, 2);
        Assert.True(lease.Request(recovered, recovery: true));
        host.Drain();

        Assert.Equal(!switched, lease.CanSend(recovered));
        Assert.False(lease.CanSend(current));
        if (switched)
            Assert.Equal(Host.OtherWindow, host.Foreground);
        else
        {
            lease.Submit(recovered);
            host.Drain();
            Assert.Equal(Host.Desktop, host.Foreground);
        }
    }

    private sealed class Host : IForegroundLeaseHost, IForegroundPlatform
    {
        internal static readonly IntPtr Desktop = (IntPtr)1;
        internal static readonly IntPtr OtherWindow = (IntPtr)3;
        private static readonly IntPtr Window = (IntPtr)2;
        private readonly Queue<Action> _actions = new();
        private readonly ForegroundAcquisition _acquisition;
        internal readonly List<(string Kind, FocusTicket Ticket, bool Restored)> Updates = new();

        internal Host()
        {
            _acquisition = new ForegroundAcquisition(this, Window);
            Lease = new ForegroundLeaseLifecycle(this);
        }

        internal ForegroundLeaseLifecycle Lease { get; }
        internal Action Activating { get; set; }
        internal Action Restoring { get; set; }
        internal Action CheckingFocus { get; set; }
        internal bool PageWorkRetired { get; private set; }
        public IntPtr Foreground { get; private set; } = Desktop;
        public IntPtr Focus { get; private set; }

        internal FocusTicket Open(string document)
        {
            Lease.Bind(document);
            Drain();
            var clear = Assert.Single(Updates);
            Lease.PageCleared(clear.Ticket);
            Updates.Clear();
            PageWorkRetired = false;
            return new FocusTicket(document, clear.Ticket.Revision, 1);
        }

        internal void Drain()
        {
            while (_actions.TryDequeue(out var action))
                action();
        }

        internal void MoveToDesktop() => Foreground = Desktop;

        internal void MoveToAnotherWindow() => Foreground = OtherWindow;

        public void Post(Action action) => _actions.Enqueue(action);

        public bool Acquire(Func<bool> current, FocusTicket ticket) => _acquisition.Acquire(current, out _);

        public bool HasFocus()
        {
            bool focused = _acquisition.Ensure();
            var callback = CheckingFocus;
            CheckingFocus = null;
            callback?.Invoke();
            return focused;
        }

        public bool RecoverSubmission(Func<bool> current, FocusTicket ticket) =>
            _acquisition.RecoverSubmission(current);

        public bool Restore(ForegroundRelease release) => _acquisition.Restore(release);

        public void RetirePageWork() => PageWorkRetired = true;

        public void EndPageWork() { }

        public void RefreshComposer() { }

        public void Publish(string kind, FocusTicket ticket, bool restored) => Updates.Add((kind, ticket, restored));

        public void Trace(string stage, FocusTicket? ticket, string detail) { }

        public void Warn(string message) { }

        public WindowIdentity? Identify(IntPtr window) => new WindowIdentity(window, 10, 20);

        public bool RequestForeground(IntPtr window)
        {
            if (window == Window)
                Activating?.Invoke();
            else
                Restoring?.Invoke();
            Foreground = window;
            return true;
        }

        public bool ConfirmForegroundActivation(IntPtr window) => false;

        public void FocusWindow(IntPtr window) => Focus = window;

        public bool KeysAndMenusIdle(IntPtr original) => true;

        public uint InsertAltPair() => 2;
    }
}
