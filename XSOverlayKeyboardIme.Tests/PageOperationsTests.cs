using System;
using System.Collections.Generic;
using System.Text.Json;
using XSOverlayKeyboardIme.Page;
using XSOverlayKeyboardIme.Takeover;
using Xunit;

namespace XSOverlayKeyboardIme.Tests;

public class PageOperationsTests
{
    private static readonly string[] OldAndCurrentWritebacks = { "old", "current" };

    [Fact]
    public void EditSubmissionAndUnrelatedReceiptsCannotAdvanceWriteback()
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.Operations.WriteBack("字");
        bridge.RunPage();

        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);
        bridge.RunHost();
        bridge.RunPage();
        Assert.Equal(edit, bridge.SingleMessage("nativeKeySubmitted").GetString());
        Assert.Equal((0x08, false), Assert.Single(bridge.Edges));
        Assert.DoesNotContain(bridge.Messages, message => message.Kind == "insert");

        bridge.Operations.NativeDone("unrelated", "observed");
        bridge.RunHost();
        bridge.RunPage();
        Assert.DoesNotContain(bridge.Messages, message => message.Kind == "insert");

        bridge.Operations.NativeDone(edit, "observed");
        bridge.RunHost();
        bridge.RunPage();
        Assert.Equal("字", bridge.SingleMessage("insert").GetProperty("text").GetString());
    }

    [Fact]
    public void WritebackReceiptAdvancesTheFollowingEditOnlyOnce()
    {
        var bridge = new OperationBridge();
        bridge.Operations.WriteBack("字");
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.RunPage();

        long write = bridge.SingleMessage("insert").GetProperty("id").GetInt64();
        Assert.DoesNotContain(bridge.Messages, message => message.Kind == "armNativeKey");
        bridge.Operations.Inserted(write, true, "inserted");
        bridge.Operations.Inserted(write, true, "inserted");
        bridge.RunHost();
        bridge.RunPage();

        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);
        bridge.Operations.NativeArmed(edit, true);
        Assert.Equal((0x08, false), Assert.Single(bridge.Edges));
        Assert.Equal(edit, bridge.SingleMessage("nativeKeySubmitted").GetString());
    }

    [Fact]
    public void FocusLossRetiresAnEditEvenWhenItsReceiptIsAlreadyQueued()
    {
        var bridge = new OperationBridge();
        bool admitted = true;
        bridge.Operations.EditKey(0x08, up: false, () => admitted);
        bridge.Operations.WriteBack("old");
        bridge.RunPage();
        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);
        bridge.Operations.NativeDone(edit, "observed");

        admitted = false;
        bridge.RunHost();
        bridge.RunPage();
        Assert.DoesNotContain(bridge.Messages, message => message.Kind == "insert");
    }

    [Fact]
    public void ClosingPageRetiresQueuedWritebackAndReleasesItsHeldKey()
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.Operations.WriteBack("old");
        bridge.RunPage();
        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);
        bridge.Operations.NativeDone(edit, "observed");
        bridge.RunHost();
        bridge.RunPage();
        long oldWrite = bridge.SingleMessage("insert").GetProperty("id").GetInt64();

        bridge.Operations.WriteBack("discarded");
        bridge.Operations.Inserted(oldWrite, true, "inserted");
        bridge.ClosePage("keyboard-hidden");
        Assert.Equal(new[] { (0x08, false), (0x08, true) }, bridge.Edges);

        bridge.Operations.WriteBack("current");
        bridge.RunHost();
        bridge.RunPage();
        Assert.Equal(
            OldAndCurrentWritebacks,
            bridge
                .Messages.FindAll(message => message.Kind == "insert")
                .ConvertAll(message => message.Body.GetProperty("text").GetString())
        );

        bridge.Operations.Inserted(oldWrite, false, "focus-lost");
        bridge.Operations.NativeDone(edit, "observed");
        bridge.RunHost();
        Assert.True(bridge.Operations.Pending);
    }

    [Fact]
    public void RetirementDiscardsAnOldWritebackReceiptAndDeliversNewImeTextWithoutALease()
    {
        var bridge = new OperationBridge();
        bridge.Operations.WriteBack("old");
        bridge.Operations.WriteBack("discarded");
        bridge.RunPage();

        long oldWrite = bridge.SingleMessage("insert").GetProperty("id").GetInt64();
        bridge.Operations.Inserted(oldWrite, true, "inserted");
        bridge.Operations.RetirePending();
        bridge.Operations.WriteBack("current");

        bridge.RunHost();
        bridge.RunPage();
        Assert.Equal(
            OldAndCurrentWritebacks,
            bridge
                .Messages.FindAll(message => message.Kind == "insert")
                .ConvertAll(message => message.Body.GetProperty("text").GetString())
        );
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void DeferredFocusCleanupPreservesWritebackAfterLoss(bool pageAlreadyReceivedWriteback)
    {
        var bridge = new OperationBridge();
        FocusTicket ticket = bridge.OpenLease();

        bridge.Operations.EditKey(0x08, up: false, () => bridge.Lease.Allows(ticket));
        bridge.Operations.WriteBack("discarded");
        bridge.RunPage();
        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);

        bridge.Lease.NativeFocusLost("win32-WM_KILLFOCUS");
        Assert.False(bridge.Lease.Allows(ticket));
        bridge.Operations.WriteBack("current");
        bridge.Operations.WriteBack("next");
        if (pageAlreadyReceivedWriteback)
            bridge.RunPage();

        bridge.RunHost();
        bridge.RunPage();
        Assert.Equal(new[] { (0x08, false), (0x08, true) }, bridge.Edges);
        JsonElement current = bridge.SingleMessage("insert");
        Assert.Equal("current", current.GetProperty("text").GetString());
        Assert.True(bridge.Operations.Pending);
        bridge.SingleMessage("cancelNativeKey");
        bridge.Operations.NativeDone(edit, "observed");
        bridge.Operations.Inserted(current.GetProperty("id").GetInt64(), true, "inserted");
        bridge.RunHost();
        bridge.RunPage();
        Assert.True(Assert.Single(bridge.Completions));
        Assert.Equal("next", bridge.Messages[^1].Body.GetProperty("text").GetString());
    }

    [Theory]
    [InlineData("focus-lost", true)]
    [InlineData("empty", true)]
    [InlineData("rejected", false)]
    public void ExpectedWritebackDiscardLetsAConfirmedPageAcquireFocus(string outcome, bool acquires)
    {
        var bridge = new OperationBridge();
        FocusTicket first = bridge.OpenLease();
        bridge.Lease.NativeFocusLost("win32-WM_KILLFOCUS");
        bridge.RunHost();
        bridge.RunPage();
        var clear = new FocusTicket(first.Document, first.Revision + 1);
        bridge.Lease.PageCleared(clear);

        bridge.Operations.WriteBack("text");
        bridge.RunPage();
        long write = bridge.SingleMessage("insert").GetProperty("id").GetInt64();
        bridge.Operations.Inserted(write, false, outcome);
        var fresh = new FocusTicket(clear.Document, clear.Revision, 2);
        Assert.True(bridge.Lease.Request(fresh));

        bridge.RunHost();
        Assert.Equal(acquires, Assert.Single(bridge.Completions));
        Assert.Equal(acquires, bridge.Lease.CanSend(fresh));
    }

    [Fact]
    public void ClosingDuringReleaseDoesNotReleaseTheSameKeyTwice()
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.RunPage();
        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(edit, true);

        bridge.OnEdge = _ =>
        {
            bridge.OnEdge = null;
            bridge.ClosePage("socket-disconnected");
        };
        bridge.Operations.RetirePending();
        bridge.Operations.CleanUpRetired();
        bridge.RunPage();
        Assert.Equal(new[] { (0x08, false), (0x08, true) }, bridge.Edges);
    }

    [Theory]
    [InlineData("timeout")]
    [InlineData("send-exception")]
    [InlineData("early-observed")]
    public void FailedEditDiscardsItsTailWithoutRetry(string failure)
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.Operations.WriteBack("discarded");
        bridge.RunPage();
        string edit = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();

        if (failure == "send-exception")
            bridge.OnEdge = _ => throw new InvalidOperationException();
        if (failure != "early-observed")
            bridge.Operations.NativeArmed(edit, true);
        if (failure == "timeout")
            bridge.Operations.NativeDone(edit, "timeout-no-event");
        bridge.Operations.NativeDone(edit, "observed");
        bridge.RunHost();
        bridge.RunPage();

        Assert.False(Assert.Single(bridge.Completions));
        Assert.False(bridge.Operations.Pending);
        Assert.DoesNotContain(bridge.Messages, message => message.Kind == "insert");
        bridge.SingleMessage("armNativeKey");
    }

    [Fact]
    public void AClosingTransportCannotStrandTheNextWriteback()
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.RunPage();
        bridge.OnSend = kind => ObjectDisposedException.ThrowIf(kind == "cancelNativeKey", bridge);

        bridge.Operations.RetirePending();
        bridge.Operations.WriteBack("current");
        bridge.RunPage();
        long write = bridge.SingleMessage("insert").GetProperty("id").GetInt64();
        bridge.Operations.Inserted(write, true, "inserted");
        bridge.RunHost();
        Assert.True(Assert.Single(bridge.Completions));
    }

    [Fact]
    public void ClosingReleasesAKeyWhoseOrdinaryReleaseCouldNotBeSent()
    {
        var bridge = new OperationBridge();
        bridge.Operations.EditKey(0x08, up: false, () => true);
        bridge.RunPage();
        string down = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.Operations.NativeArmed(down, true);
        bridge.Operations.NativeDone(down, "observed");
        bridge.RunHost();
        bridge.Messages.Clear();

        bridge.Operations.EditKey(0x08, up: true, () => true);
        bridge.RunPage();
        string up = bridge.SingleMessage("armNativeKey").GetProperty("id").GetString();
        bridge.OnEdge = _ => throw new InvalidOperationException();
        bridge.Operations.NativeArmed(up, true);
        bridge.OnEdge = null;
        Assert.Equal((0x08, false), Assert.Single(bridge.Edges));

        bridge.ClosePage("keyboard-hidden");
        Assert.Equal(new[] { (0x08, false), (0x08, true) }, bridge.Edges);
    }

    private sealed class OperationBridge : IForegroundLeaseHost
    {
        private readonly Queue<Action> _host = new();
        private readonly Queue<Action> _page = new();

        internal OperationBridge()
        {
            Lease = new ForegroundLeaseLifecycle(this);
            var target = new NativeKeyTarget(
                new object(),
                (key, up, _) =>
                {
                    OnEdge?.Invoke((key, up));
                    Edges.Add((key, up));
                }
            );
            Operations = new PageOperations(
                _host.Enqueue,
                _page.Enqueue,
                success =>
                {
                    Completions.Add(success);
                    if (!success)
                        Lease.Revoke("page-operation-failed");
                },
                () => true,
                () => target,
                (kind, body) =>
                {
                    OnSend?.Invoke(kind);
                    Messages.Add((kind, JsonSerializer.SerializeToElement(body)));
                },
                (_, _, _) => { }
            );
        }

        internal PageOperations Operations { get; }
        internal ForegroundLeaseLifecycle Lease { get; }
        internal List<(string Kind, JsonElement Body)> Messages { get; } = new();
        internal List<(int Key, bool Up)> Edges { get; } = new();
        internal List<bool> Completions { get; } = new();
        internal Action<(int Key, bool Up)> OnEdge { get; set; }
        internal Action<string> OnSend { get; set; }

        internal JsonElement SingleMessage(string kind) =>
            Assert.Single(Messages, message => message.Kind == kind).Body;

        internal void RunPage() => Run(_page);

        internal void RunHost() => Run(_host);

        internal FocusTicket OpenLease()
        {
            FocusTicket ticket = new FocusTicket("page", 1, 1);
            Lease.Bind(ticket.Document);
            RunHost();
            RunPage();
            Lease.PageCleared(new FocusTicket(ticket.Document, ticket.Revision));
            Assert.True(Lease.Request(ticket));
            RunHost();
            Assert.True(Lease.CanSend(ticket));
            Messages.Clear();
            return ticket;
        }

        internal void ClosePage(string cause)
        {
            Lease.Detach();
            Operations.CleanUpClosedPage(cause);
        }

        public void Post(Action action) => _host.Enqueue(action);

        public bool Acquire(Func<bool> current, FocusTicket ticket) => current();

        public bool RecoverSubmission(Func<bool> current, FocusTicket ticket) => current();

        public bool HasFocus() => true;

        public bool Restore(ForegroundRelease release) => true;

        public void RetirePageWork() => Operations.RetirePending();

        public void EndPageWork() => Operations.CleanUpRetired();

        public void RefreshComposer() { }

        public void Publish(string kind, FocusTicket ticket, bool restored) { }

        public void Trace(string stage, FocusTicket? ticket, string detail) { }

        public void Warn(string message) { }

        private static void Run(Queue<Action> queue)
        {
            while (queue.TryDequeue(out Action next))
                next();
        }
    }
}
