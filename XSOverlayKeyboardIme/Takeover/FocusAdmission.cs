namespace XSOverlayKeyboardIme.Takeover
{
    /// <summary>Immutable page-event identity; never refreshed when queued work runs. See ADR 0060.</summary>
    internal readonly struct FocusTicket
    {
        internal FocusTicket(string document, long revision, long request = 0)
        {
            Document = document;
            Revision = revision;
            Request = request;
        }

        internal string Document { get; }
        internal long Revision { get; }
        internal long Request { get; }

        internal bool SameRevision(FocusTicket other) => Document == other.Document && Revision == other.Revision;

        internal bool SameRequest(FocusTicket other) => SameRevision(other) && Request == other.Request;
    }

    /// <summary>State-only admission shared by Unity and the STA. Never calls external code under its lock.</summary>
    internal sealed class FocusAdmission
    {
        private enum Phase
        {
            Detached,
            Detaching,
            Clearing,
            AwaitingPage,
            Open,
            Acquiring,
            Held,
        }

        private readonly object _sync = new object();
        private Phase _phase;
        private FocusTicket _ticket;
        private bool _submissionRecovery;

        internal void Bind(string document)
        {
            lock (_sync)
            {
                _ticket = new FocusTicket(document, 1);
                _phase = Phase.Clearing;
                _submissionRecovery = false;
            }
        }

        internal void Detach()
        {
            lock (_sync)
            {
                _phase = Phase.Detaching;
                _ticket = default;
                _submissionRecovery = false;
            }
        }

        internal bool Acknowledge(FocusTicket ticket)
        {
            lock (_sync)
            {
                if (_phase != Phase.AwaitingPage || !_ticket.SameRequest(ticket))
                    return false;
                _phase = Phase.Open;
                return true;
            }
        }

        internal bool TryAcquire(FocusTicket ticket, bool recovery = false)
        {
            lock (_sync)
            {
                if (
                    _phase != Phase.Open
                    || ticket.Request <= 0
                    || !_ticket.SameRevision(ticket)
                    || (recovery && !_submissionRecovery)
                )
                    return false;
                _submissionRecovery = false;
                _ticket = ticket;
                _phase = Phase.Acquiring;
                return true;
            }
        }

        internal bool Complete(FocusTicket ticket)
        {
            lock (_sync)
            {
                if (_phase != Phase.Acquiring || !_ticket.SameRequest(ticket))
                    return false;
                _phase = Phase.Held;
                return true;
            }
        }

        internal bool IsAcquiring(FocusTicket ticket)
        {
            lock (_sync)
                return _phase == Phase.Acquiring && _ticket.SameRequest(ticket);
        }

        internal bool Allows(FocusTicket ticket)
        {
            lock (_sync)
                return _phase == Phase.Held && _ticket.SameRequest(ticket);
        }

        internal FocusTicket? Current
        {
            get
            {
                lock (_sync)
                    return _phase == Phase.Held ? _ticket : (FocusTicket?)null;
            }
        }

        internal bool TryGetPendingCleanup(out FocusTicket? clear)
        {
            lock (_sync)
            {
                clear = _phase == Phase.Clearing ? _ticket : (FocusTicket?)null;
                return clear.HasValue || _phase == Phase.Detaching;
            }
        }

        internal bool CompleteCleanup(FocusTicket? clear, bool submission = false)
        {
            lock (_sync)
            {
                if (_phase == Phase.Detaching && !clear.HasValue)
                {
                    _phase = Phase.Detached;
                    return true;
                }
                if (_phase != Phase.Clearing || !clear.HasValue || !_ticket.SameRevision(clear.Value))
                    return false;
                _submissionRecovery = submission;
                _phase = Phase.AwaitingPage;
                return true;
            }
        }

        internal bool Revoke(out FocusTicket retired, out FocusTicket clear)
        {
            lock (_sync)
                return RevokeLocked(out retired, out clear);
        }

        internal bool RevokeHeld(FocusTicket ticket, out FocusTicket clear) =>
            RevokeCurrent(ticket, Phase.Held, out clear);

        internal bool RejectAcquisition(FocusTicket ticket, out FocusTicket clear) =>
            RevokeCurrent(ticket, Phase.Acquiring, out clear);

        private bool RevokeCurrent(FocusTicket ticket, Phase phase, out FocusTicket clear)
        {
            lock (_sync)
            {
                if (_phase != phase || !_ticket.SameRequest(ticket))
                {
                    clear = default;
                    return false;
                }

                return RevokeLocked(out _, out clear);
            }
        }

        internal bool Cancel(FocusTicket ticket)
        {
            lock (_sync)
            {
                if (!_ticket.SameRevision(ticket) || ticket.Request <= 0)
                    return false;
                if (_phase != Phase.Open && !_ticket.SameRequest(ticket))
                    return false;
                return RevokeLocked(out _, out _);
            }
        }

        private bool RevokeLocked(out FocusTicket retired, out FocusTicket clear)
        {
            retired = default;
            clear = default;
            if (_phase is Phase.Detached or Phase.Detaching or Phase.Clearing or Phase.AwaitingPage)
                return false;
            retired = _ticket;
            _ticket = new FocusTicket(_ticket.Document, _ticket.Revision + 1);
            _phase = Phase.Clearing;
            _submissionRecovery = false;
            clear = _ticket;
            return true;
        }
    }
}
