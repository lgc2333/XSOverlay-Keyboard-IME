using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Page;

internal sealed record NativeKeyTarget(object Identity, Action<int, bool, uint> Send);

/// <summary>Orders browser defaults and writeback on the STA. The main thread owns page receipts and held keys.</summary>
internal sealed class PageOperations(
    Action<Action> postHost,
    Action<Action> postPage,
    Action<bool> onCompleted,
    Func<bool> isBound,
    Func<NativeKeyTarget> focusedComposer,
    Action<string, object> send,
    Action<string, bool, string> traceFailure
)
{
    private readonly Queue<Operation> _queued = new();
    private volatile Operation _active;
    private long _retirement;
    private long _hostRetirement;
    private long _pageRetirement;
    private Dictionary<int, NativeKeyTarget> _held = new();
    private Delivery _delivery;
    private long _sequence;

    internal bool Pending => _active != null;

    internal void WriteBack(string text) => Enqueue(new Writeback(text));

    internal void EditKey(int key, bool up, Func<bool> admitted) => Enqueue(new NativeEdge(key, up, admitted));

    internal void RetirePending() => Interlocked.Increment(ref _retirement);

    internal void CleanUpRetired()
    {
        DiscardRetiredOperations();
        long retirement = _hostRetirement;
        postPage(() => CleanUpRetiredPage(retirement, "host-cancelled"));
    }

    internal void Inserted(long id, bool success, string outcome)
    {
        if (_delivery is { Operation: Writeback } delivery && delivery.Id == id)
        {
            string cause = outcome is "empty" or "focus-lost" or "rejected" ? outcome : "page-result-unspecified";
            // ADR 0057 allows the page to discard text without a focused composer.
            FinishDelivery(delivery, success || cause is "empty" or "focus-lost", cause);
        }
    }

    internal void NativeArmed(string id, bool ready)
    {
        if (_delivery is not { Operation: NativeEdge edge, Submitted: false } delivery || id != delivery.NativeId)
            return;
        if (!IsCurrent(edge, delivery.Retirement) || !edge.Admitted())
        {
            FailArm(delivery, "host-cancelled");
            return;
        }
        if (!ready || (!edge.Up && !ReferenceEquals(delivery.Target.Identity, focusedComposer()?.Identity)))
        {
            FailArm(delivery, ready ? "target-changed" : "page-arm-rejected");
            return;
        }
        var held = _held;
        bool sent = false;
        try
        {
            if (edge.Up)
                held.Remove(edge.Key);
            else
                held[edge.Key] = delivery.Target;
            delivery.Submitted = true;
            delivery.Target.Send(edge.Key, edge.Up, Modifiers());
            sent = true;
            if (ReferenceEquals(_delivery, delivery))
                send("nativeKeySubmitted", id);
        }
        catch (Exception error)
        {
            if (edge.Up && !sent && ReferenceEquals(_held, held))
                held[edge.Key] = delivery.Target;
            traceFailure("native-key-send-exception", true, $" exception={error.GetType().Name}");
            FailArm(delivery, "native-send-exception");
        }
    }

    internal void NativeDone(string id, string result)
    {
        if (_delivery is not { Operation: NativeEdge } delivery || id != delivery.NativeId)
            return;
        string cause = result switch
        {
            "observed" when !delivery.Submitted => "page-observed-before-submit",
            "timeout-no-event" or "timeout-different-key" or "timeout-different-edge" => result,
            "observed" or "focusout" or "window-blur" or "page-hidden" or "document-hidden" or "host-cancelled" =>
                result,
            _ => "page-result-unspecified",
        };
        FinishDelivery(delivery, cause == "observed", cause);
    }

    internal void CleanUpClosedPage(string cause) => CleanUpRetiredPage(Volatile.Read(ref _retirement), cause);

    private void CleanUpRetiredPage(long retirement, string cause)
    {
        if (retirement <= _pageRetirement)
            return;
        _pageRetirement = retirement;
        var held = _held;
        _held = new();
        if (_delivery is { } delivery)
            FinishDelivery(delivery, false, delivery.Operation is NativeEdge ? "host-cancelled" : cause);
        NotifyNativeCancel();
        foreach (var (key, target) in held)
        {
            try
            {
                target.Send(key, true, 0);
            }
            catch (ObjectDisposedException) { }
            catch (Exception error)
            {
                traceFailure("native-key-release-exception", true, $" exception={error.GetType().Name}");
            }
        }
    }

    private void Enqueue(Operation operation)
    {
        DiscardRetiredOperations();
        _queued.Enqueue(operation);
        StartNext();
    }

    private void StartNext()
    {
        if (!Pending && _queued.TryDequeue(out Operation operation))
        {
            _active = operation;
            long retirement = _hostRetirement;
            postPage(() => Deliver(operation, retirement));
        }
    }

    private void Deliver(Operation operation, long retirement)
    {
        if (!IsCurrent(operation, retirement))
            return;
        CleanUpRetiredPage(retirement, "host-cancelled");
        if (!IsCurrent(operation, retirement))
            return;
        var delivery = new Delivery(++_sequence, operation, retirement);
        _delivery = delivery;
        if (!isBound())
        {
            FinishDelivery(delivery, false, "page-unbound");
            return;
        }
        try
        {
            if (operation is Writeback text)
                send("insert", new { id = delivery.Id, text = text.Text });
            else if (operation is NativeEdge edge)
                Arm(delivery, edge);
        }
        catch (Exception error)
        {
            traceFailure("page-operation-threw", true, $" operation={operation.Kind} exception={error.GetType().Name}");
            FinishDelivery(delivery, false, "page-send-exception");
        }
    }

    private void Arm(Delivery delivery, NativeEdge edge)
    {
        if (!edge.Admitted())
        {
            FinishDelivery(delivery, false, "host-cancelled");
            return;
        }
        if (!NativeKeyRoute.CanRelay(edge.Key))
        {
            FinishDelivery(delivery, false, "unsupported-key");
            return;
        }
        delivery.Target = edge.Up ? _held.GetValueOrDefault(edge.Key) : focusedComposer();
        if (delivery.Target == null)
        {
            FinishDelivery(delivery, false, "no-target");
            return;
        }
        send(
            "armNativeKey",
            new
            {
                id = delivery.NativeId,
                key = edge.Key,
                up = edge.Up,
            }
        );
    }

    private void FailArm(Delivery delivery, string cause)
    {
        FinishDelivery(delivery, false, cause);
        NotifyNativeCancel();
    }

    private void NotifyNativeCancel()
    {
        try
        {
            send("cancelNativeKey", null);
        }
        catch (Exception error)
        {
            traceFailure("page-operation-threw", true, $" operation=cancelNativeKey exception={error.GetType().Name}");
        }
    }

    private void FinishDelivery(Delivery delivery, bool success, string cause)
    {
        if (!ReferenceEquals(_delivery, delivery))
            return;
        _delivery = null;
        if (!success)
            TraceFailure(delivery, cause);
        postHost(() => CompleteOperation(delivery.Operation, success));
    }

    private void CompleteOperation(Operation operation, bool success)
    {
        DiscardRetiredOperations();
        if (!ReferenceEquals(_active, operation))
            return;
        if (operation is NativeEdge edge && !edge.Admitted())
        {
            ClearQueue();
            return;
        }
        _active = null;
        if (!success)
            _queued.Clear();
        else
            StartNext();
        onCompleted(success);
    }

    private void DiscardRetiredOperations()
    {
        long retirement = Volatile.Read(ref _retirement);
        if (_hostRetirement != retirement)
        {
            _hostRetirement = retirement;
            ClearQueue();
        }
    }

    private bool IsCurrent(Operation operation, long retirement) =>
        retirement == Volatile.Read(ref _retirement) && ReferenceEquals(_active, operation);

    private void ClearQueue()
    {
        _active = null;
        _queued.Clear();
    }

    private void TraceFailure(Delivery delivery, string cause)
    {
        if (delivery.Operation is NativeEdge edge)
        {
            string category = edge.Key switch
            {
                0x08 => "Backspace",
                0x09 => "Tab",
                0x0D => "Return",
                0x10 or 0xA0 or 0xA1 => "Shift",
                0x11 or 0xA2 or 0xA3 => "Control",
                0x12 or 0xA4 or 0xA5 => "Alt",
                0x1B => "Escape",
                0x21 or 0x22 => "PageNavigation",
                0x23 or 0x24 => "HomeEnd",
                >= 0x25 and <= 0x28 => "Arrow",
                0x2D or 0x2E => "InsertDelete",
                _ => "other",
            };
            bool warn =
                cause
                is not (
                    "host-cancelled"
                    or "focusout"
                    or "window-blur"
                    or "page-hidden"
                    or "document-hidden"
                    or "page-unbound"
                );
            traceFailure(
                "native-key-failed",
                warn,
                $" cause={cause} id={delivery.NativeId} keyCategory={category} up={edge.Up}"
            );
        }
        else
            traceFailure("writeback-failed", cause == "rejected", $" cause={cause} id={delivery.Id}");
    }

    private uint Modifiers()
    {
        uint result = 0;
        foreach (int key in _held.Keys)
        {
            result |= (VirtualKey)key switch
            {
                VirtualKey.Shift or VirtualKey.LeftShift or VirtualKey.RightShift => 2u,
                VirtualKey.LeftControl or VirtualKey.RightControl => 4u,
                VirtualKey.Alt or VirtualKey.LeftAlt or VirtualKey.RightAlt => 8u,
                VirtualKey.LeftWin or VirtualKey.RightWin => 128u,
                _ when key == 0x11 => 4u,
                _ => 0u,
            };
        }
        return result;
    }

    private abstract record Operation(string Kind);

    private sealed record Writeback(string Text) : Operation("text-writeback");

    private sealed record NativeEdge(int Key, bool Up, Func<bool> Admitted) : Operation("native-key");

    private sealed class Delivery(long id, Operation operation, long retirement)
    {
        internal long Id { get; } = id;
        internal string NativeId { get; } = id.ToString(CultureInfo.InvariantCulture);
        internal Operation Operation { get; } = operation;
        internal long Retirement { get; } = retirement;
        internal NativeKeyTarget Target { get; set; }
        internal bool Submitted { get; set; }
    }
}
