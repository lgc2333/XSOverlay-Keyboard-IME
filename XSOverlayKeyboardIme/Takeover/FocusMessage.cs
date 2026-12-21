namespace XSOverlayKeyboardIme.Takeover
{
    /// <summary>Wire envelope captured at page event entry, not at native receipt.</summary>
    internal sealed class FocusMessage
    {
        public string Kind { get; set; }
        public string Document { get; set; }
        public long Revision { get; set; }
        public long Request { get; set; }
        public int Index { get; set; } = -1;
        public bool Chatbox { get; set; }
        public string CancelReason { get; set; }
        public long PageEventUnixMs { get; set; }
        public string NextFocus { get; set; }
        internal FocusTicket Ticket => new FocusTicket(Document, Revision, Request);
    }
}
