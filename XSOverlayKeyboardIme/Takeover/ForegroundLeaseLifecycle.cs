using System;

namespace XSOverlayKeyboardIme.Takeover;

internal interface IForegroundLeaseHost
{
    void Post(Action action);
    bool Acquire(Func<bool> current, FocusTicket ticket);
    bool RecoverSubmission(Func<bool> current, FocusTicket ticket);
    bool HasFocus();
    bool Restore(ForegroundRelease release);
    void RetirePageWork();
    void EndPageWork();
    void RefreshComposer();
    void Publish(string kind, FocusTicket ticket, bool restored);
    void Trace(string stage, FocusTicket? ticket, string detail);
    void Warn(string message);
}

/// <summary>Coordinates composer admission and the STA foreground transitions. See ADR 0050 and ADR 0060.</summary>
internal sealed class ForegroundLeaseLifecycle(IForegroundLeaseHost host)
{
    private readonly FocusAdmission _admission = new();
    private bool _hostTransitionInProgress;
    private (FocusTicket Ticket, ForegroundRelease Release)? _submissionClear;

    internal FocusTicket? Current => _admission.Current;

    /// <summary>Checks the ticket for queued work on either thread.</summary>
    internal bool Allows(FocusTicket ticket) => _admission.Allows(ticket);

    internal void Bind(string document)
    {
        _admission.Bind(document);
        host.RetirePageWork();
        host.Post(RunPendingCleanupOnHost);
    }

    internal void Detach()
    {
        _admission.Detach();
        host.RetirePageWork();
        host.Post(RunPendingCleanupOnHost);
    }

    internal void PageCleared(FocusTicket ticket)
    {
        bool accepted = _admission.Acknowledge(ticket);
        host.Trace("page-cleared", ticket, $" accepted={accepted}");
        if (accepted)
            Publish("open", ticket);
    }

    internal bool Request(FocusTicket ticket, bool recovery = false)
    {
        bool accepted = _admission.TryAcquire(ticket, recovery);
        host.Trace(recovery ? "focus-recover-request" : "focus-request", ticket, $" accepted={accepted}");
        if (accepted)
            host.Post(() => AcquireOnHost(ticket, recovery));
        return accepted;
    }

    internal void Cancel(FocusMessage message)
    {
        FocusTicket ticket = message.Ticket;
        bool cancelled = _admission.Cancel(ticket);
        if (cancelled)
            host.RetirePageWork();
        string cause = message.CancelReason is "focusout" or "window-blur" or "document-hidden" or "new-page-action"
            ? message.CancelReason
            : "unspecified";
        string next = message.NextFocus is "keyboard-key" or "other-element" or "none"
            ? message.NextFocus
            : "unspecified";
        host.Trace(
            "page-cancel",
            ticket,
            $" cause={cause} next={next} pageUnixMs={message.PageEventUnixMs} accepted={cancelled}"
        );
        if (cancelled)
            host.Post(RunPendingCleanupOnHost);
    }

    internal void Submit(FocusTicket ticket, bool chatbox = false) =>
        host.Post(() =>
        {
            if (_admission.RevokeHeld(ticket, out var clear))
            {
                _submissionClear = (clear, chatbox ? ForegroundRelease.ChatboxSend : ForegroundRelease.KeyboardSend);
                host.RetirePageWork();
                TraceRevocation(ticket, clear, "composer-submit");
                RunPendingCleanupOnHost();
            }
        });

    internal void NativeFocusLost(string cause)
    {
        FocusTicket? held = _admission.Current;
        bool revoked = _admission.Revoke(out var retired, out var clear);
        if (revoked)
            host.RetirePageWork();
        host.Trace("native-focus-event", held, $" cause={cause}");
        if (revoked)
            ScheduleRevocation(retired, clear, cause);
    }

    /// <summary>Checks the ticket and observes Windows focus on the STA.</summary>
    internal bool CanSend(FocusTicket ticket)
    {
        if (!_admission.Allows(ticket))
            return false;
        if (host.HasFocus())
            return _admission.Allows(ticket);
        RevokeHeld(ticket, "send-guard-host-unfocused");
        return false;
    }

    internal void Revoke(string cause)
    {
        if (_admission.Revoke(out var retired, out var clear))
        {
            host.RetirePageWork();
            ScheduleRevocation(retired, clear, cause);
        }
    }

    internal void RevokeHeld(FocusTicket ticket, string cause)
    {
        if (_admission.RevokeHeld(ticket, out var clear))
        {
            host.RetirePageWork();
            ScheduleRevocation(ticket, clear, cause);
        }
    }

    private void ScheduleRevocation(FocusTicket retired, FocusTicket clear, string cause)
    {
        TraceRevocation(retired, clear, cause);
        host.Post(RunPendingCleanupOnHost);
    }

    private void TraceRevocation(FocusTicket retired, FocusTicket clear, string cause) =>
        host.Trace("focus-revoked", retired, $" cause={cause} clearRev={clear.Revision}");

    private void AcquireOnHost(FocusTicket ticket, bool recovery)
    {
        bool Current() => _admission.IsAcquiring(ticket);
        if (!Current())
            return;

        _hostTransitionInProgress = true;
        try
        {
            bool acquired = recovery ? host.RecoverSubmission(Current, ticket) : host.Acquire(Current, ticket);
            if (acquired && _admission.Complete(ticket))
            {
                Publish("held", ticket);
                host.RefreshComposer();
            }
            else if (_admission.RejectAcquisition(ticket, out var clear))
            {
                host.RetirePageWork();
                ScheduleRevocation(ticket, clear, "focus-acquisition-rejected");
            }
        }
        catch (Exception exception)
        {
            host.Warn("focus acquisition failed: " + exception.Message);
            if (_admission.RejectAcquisition(ticket, out var clear))
            {
                host.RetirePageWork();
                ScheduleRevocation(ticket, clear, "focus-acquisition-exception");
            }
        }
        finally
        {
            _hostTransitionInProgress = false;
            RunPendingCleanupOnHost();
        }
    }

    internal void ShutdownOnHost(Action disposeNativeServices)
    {
        _admission.Detach();
        host.RetirePageWork();
        _hostTransitionInProgress = true;
        try
        {
            host.EndPageWork();
            disposeNativeServices();
            host.Restore(ForegroundRelease.FocusLoss);
        }
        finally
        {
            _admission.CompleteCleanup(null);
            _hostTransitionInProgress = false;
        }
    }

    internal void RunPendingCleanupOnHost()
    {
        // Win32 can dispatch host work inside an acquire or restore call. Let that call finish first.
        if (_hostTransitionInProgress)
            return;

        while (_admission.TryGetPendingCleanup(out FocusTicket? clear))
        {
            var release =
                clear is { } retired && _submissionClear is { } submitted && submitted.Ticket.SameRevision(retired)
                    ? submitted.Release
                    : ForegroundRelease.FocusLoss;
            bool submission = release != ForegroundRelease.FocusLoss;
            _submissionClear = null;
            bool restored;
            _hostTransitionInProgress = true;
            try
            {
                host.EndPageWork();
                restored = host.Restore(release);
                host.RefreshComposer();
            }
            finally
            {
                _hostTransitionInProgress = false;
            }
            if (_admission.CompleteCleanup(clear, submission) && clear.HasValue)
                Publish(submission ? "submit-cleared" : "clear", clear.Value, restored);
        }
    }

    private void Publish(string kind, FocusTicket ticket, bool restored = false)
    {
        host.Trace("focus-" + kind, ticket, kind is "clear" or "submit-cleared" ? $" restored={restored}" : null);
        host.Publish(kind, ticket, restored);
    }
}
