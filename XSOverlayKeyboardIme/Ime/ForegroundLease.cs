using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Interop;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Ime
{
    /// <summary>Applies and traces the native foreground requests. See ADR 0055.</summary>
    internal sealed class Win32Foreground
    {
        private readonly ForegroundAcquisition _acquisition;
        private readonly Platform _platform = new Platform();
        private readonly IntPtr _host;

        internal Win32Foreground(IntPtr hostWindow)
        {
            _host = hostWindow;
            _acquisition = new ForegroundAcquisition(_platform, hostWindow);
        }

        internal bool Acquire(Func<bool> valid, FocusTicket ticket)
        {
            long started = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            IntPtr before = _platform.Foreground;
            _platform.ResetAcquisitionTrace();
            bool acquired = _acquisition.Acquire(valid, out string outcome);
            string detail =
                $" acquired={acquired} outcome={(acquired ? "held" : outcome)} startUnixMs={started}"
                + $" before=0x{before.ToInt64():x} host=0x{_host.ToInt64():x} threadFocus=0x{_platform.Focus.ToInt64():x}"
                + $" normalReturn={_platform.NormalResult} retryReturn={_platform.RetryResult}"
                + $" guard={_platform.IdleBlock ?? "none"} altInserted={_platform.AltInserted?.ToString() ?? "not-attempted"}"
                + $" altToRetryUs={_platform.AltToRetryUs?.ToString() ?? "not-attempted"}";
            if (acquired)
                FocusLog.Debug("foreground-acquisition", ticket, detail);
            else
                FocusLog.Warn("foreground-acquisition", ticket, detail);
            return acquired;
        }

        /// <summary>Observes focus only; old work must never reacquire it.</summary>
        internal bool Ensure() => _acquisition.Ensure();

        internal bool Restore(ForegroundRelease release)
        {
            IntPtr before = Win32Native.GetForegroundWindow();
            _platform.ResetAcquisitionTrace();
            bool restored = _acquisition.Restore(release);
            FocusLog.Debug(
                "foreground-restore",
                detail: $" before=0x{before.ToInt64():x} restored={restored} requested={_platform.NormalResult}"
                    + $" confirmed={_platform.ConfirmationResult}"
            );
            return restored;
        }

        internal bool RecoverSubmission(Func<bool> valid, FocusTicket ticket)
        {
            bool acquired = _acquisition.RecoverSubmission(valid);
            if (acquired)
                FocusLog.Debug("foreground-submit-recovery", ticket, " acquired=True");
            else
                FocusLog.Warn("foreground-submit-recovery", ticket, " acquired=False");
            return acquired;
        }

        /// <summary>Tries the normal foreground switch once. See ADR 0041.</summary>
        private sealed class Platform : IForegroundPlatform
        {
            private const uint WmNull = 0;
            private const uint SmtoAbortIfHung = 0x0002;
            private const uint SmtoErrorOnExit = 0x0020;
            private const uint ForegroundActivationTimeoutMs = 250;
            private long? _altInsertedAt;
            internal bool? NormalResult { get; private set; }
            internal bool? RetryResult { get; private set; }
            internal bool? ConfirmationResult { get; private set; }
            internal uint? AltInserted { get; private set; }
            internal long? AltToRetryUs { get; private set; }
            internal string IdleBlock { get; private set; }
            public IntPtr Foreground => Win32Native.GetForegroundWindow();
            public IntPtr Focus => Win32Native.GetFocus();

            internal void ResetAcquisitionTrace()
            {
                _altInsertedAt = null;
                NormalResult = null;
                RetryResult = null;
                ConfirmationResult = null;
                AltInserted = null;
                AltToRetryUs = null;
                IdleBlock = null;
            }

            public WindowIdentity? Identify(IntPtr window)
            {
                if (window == IntPtr.Zero || !Win32Native.IsWindow(window))
                    return null;
                uint thread = Win32Native.GetWindowThreadProcessId(window, out uint process);
                return thread == 0 ? (WindowIdentity?)null : new WindowIdentity(window, process, thread);
            }

            public bool RequestForeground(IntPtr window)
            {
                bool retry = _altInsertedAt.HasValue;
                if (retry)
                {
                    AltToRetryUs = Stopwatch.GetElapsedTime(_altInsertedAt.Value).Ticks / 10;
                    _altInsertedAt = null;
                }
                bool result = Win32Native.SetForegroundWindow(window);
                if (retry)
                    RetryResult = result;
                else
                    NormalResult = result;
                return result;
            }

            public bool ConfirmForegroundActivation(IntPtr window)
            {
                Win32Native.GetWindowThreadProcessId(window, out uint process);
                if (process == 0 || process == Environment.ProcessId)
                    return false;
                bool confirmed =
                    Win32Native.SendMessageTimeoutW(
                        window,
                        WmNull,
                        IntPtr.Zero,
                        IntPtr.Zero,
                        SmtoAbortIfHung | SmtoErrorOnExit,
                        ForegroundActivationTimeoutMs,
                        out _
                    ) != IntPtr.Zero;
                ConfirmationResult = confirmed;
                return confirmed;
            }

            public void FocusWindow(IntPtr window) => Win32Native.SetFocus(window);

            public bool KeysAndMenusIdle(IntPtr original)
            {
                if (!ForegroundKeyState.IsIdle(Win32Native.GetAsyncKeyState))
                {
                    IdleBlock = "held-input";
                    return false;
                }
                uint originalThread = Win32Native.GetWindowThreadProcessId(original, out _);
                IdleBlock =
                    originalThread == 0 ? "foreground-thread-unavailable" : MenuBlock(originalThread) ?? MenuBlock(0);
                return IdleBlock == null;
            }

            private static string MenuBlock(uint thread)
            {
                var info = new Win32Native.GuiThreadInfo { Size = (uint)Marshal.SizeOf<Win32Native.GuiThreadInfo>() };
                if (!Win32Native.GetGUIThreadInfo(thread, ref info))
                    return "gui-thread-info-unavailable";
                return (info.Flags & 0x1c) == 0 && info.MenuOwner == IntPtr.Zero && info.MoveSize == IntPtr.Zero
                    ? null
                    : "menu-or-window-move-active";
            }

            public uint InsertAltPair()
            {
                var input = new[]
                {
                    KeyInput.Create(VirtualKey.LeftAlt, 0),
                    KeyInput.Create(VirtualKey.LeftAlt, Win32Native.KeyEventKeyUp),
                };
                uint count = Win32Native.SendInput(2, input, Marshal.SizeOf<NativeInput>());
                _altInsertedAt = Stopwatch.GetTimestamp();
                AltInserted = count;
                return count;
            }
        }
    }
}
