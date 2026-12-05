using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using XSOverlayKeyboardIme.Diagnostics;
using XSOverlayKeyboardIme.Input;
using XSOverlayKeyboardIme.Interop;

namespace XSOverlayKeyboardIme.Ime
{
    /// <summary>
    /// The hidden window the IME composes into, and the message pump that feeds it.
    /// Text the IME does not compose arrives here as WM_CHAR. See ADR 0005 and ADR 0022.
    /// </summary>
    internal sealed class HostWindow
    {
        internal const uint StrokeMessage = Win32Native.WmApp + 1;
        internal const uint SwitchMessage = Win32Native.WmApp + 2;
        internal const uint LanguageMessage = Win32Native.WmApp + 3;
        internal const uint ComposerMessage = Win32Native.WmApp + 4;
        internal const uint ProfileMessage = Win32Native.WmApp + 6;
        private const uint DispatchMessage = Win32Native.WmApp + 8;

        private const string WindowClassName = "XSOverlayKeyboardImeHost";
        private const string WindowTitle = "XSOverlay Keyboard IME host";
        private const int OffscreenCoordinate = -32000;
        private const int BackgroundBrush = 6;
        private const int DrainLimit = 512;

        // The window procedure is a static entry point, so exactly one host window
        // may exist per process; the plugin never needs a second one.
        private static readonly Win32Native.WndProcDelegate WindowProcedureRef = WindowProcedure;
        private static HostWindow _current;

        private readonly Action<uint> _onHostMessage;
        private readonly Action<string> _onFocusLost;
        private readonly HostTextBuffer _typed = new HostTextBuffer();
        private readonly object _dispatchLock = new object();
        private readonly Queue<Action> _actions = new Queue<Action>();
        private IntPtr _handle;
        internal Func<Win32Native.Msg, bool> ProcessKeyboard;
        internal Func<bool> KeyboardPaused;
        internal Action<string> Typed;

        private HostWindow(Action<uint> onHostMessage, Action<string> onFocusLost)
        {
            _onHostMessage = onHostMessage;
            _onFocusLost = onFocusLost;
        }

        internal IntPtr Handle
        {
            get { return _handle; }
        }

        internal static HostWindow Create(Action<uint> onHostMessage, Action<string> onFocusLost)
        {
            var window = new HostWindow(onHostMessage, onFocusLost);
            window.CreateNative();
            _current = window;
            return window;
        }

        internal void Post(uint message)
        {
            Win32Native.PostMessageW(_handle, message, IntPtr.Zero, IntPtr.Zero);
        }

        /// <summary>Runs a worker completion on the host STA, unless its window has closed.</summary>
        internal bool Post(Action action)
        {
            lock (_dispatchLock)
            {
                if (_handle == IntPtr.Zero)
                    return false;
                _actions.Enqueue(action);
                if (!Win32Native.PostMessageW(_handle, DispatchMessage, IntPtr.Zero, IntPtr.Zero))
                {
                    _actions.Clear();
                    return false;
                }
                return true;
            }
        }

        private void DispatchActions()
        {
            while (true)
            {
                Action action;
                lock (_dispatchLock)
                {
                    if (!_actions.TryDequeue(out action))
                        return;
                }
                action();
            }
        }

        internal int PumpMessages()
        {
            int result;
            while (
                (
                    result = Win32Native.GetMessageW(
                        out Win32Native.Msg message,
                        IntPtr.Zero,
                        KeyboardPaused?.Invoke() == true ? Win32Native.WmApp : 0,
                        KeyboardPaused?.Invoke() == true ? 0xFFFFu : 0
                    )
                ) > 0
            )
            {
                Dispatch(ref message);
            }

            return result;
        }

        /// <summary>
        /// Takes the characters the IME let through since the last call. Only the host
        /// thread reads or writes them.
        /// </summary>
        internal string TakeTyped()
        {
            return _typed.Take();
        }

        internal void Close()
        {
            _current = null;
            IntPtr handle;
            lock (_dispatchLock)
            {
                handle = _handle;
                _handle = IntPtr.Zero;
                _actions.Clear();
            }
            if (handle != IntPtr.Zero)
                Win32Native.DestroyWindow(handle);
        }

        /// <summary>
        /// Dispatches keyboard messages the injected keys left in this thread's queue.
        /// Posted messages outrank pending input, so a read that follows a send sees
        /// stale state until the input queue is drained.
        /// </summary>
        internal int DrainKeyboardInput()
        {
            return DrainMessages(Win32Native.WmKeyFirst, Win32Native.WmKeyLast);
        }

        private int DrainMessages(uint first, uint last)
        {
            const uint PmRemove = 1;
            int count = 0;
            while (
                count < DrainLimit
                && KeyboardPaused?.Invoke() != true
                && Win32Native.PeekMessageW(out Win32Native.Msg message, IntPtr.Zero, first, last, PmRemove)
            )
            {
                Dispatch(ref message);
                count++;
            }

            return count;
        }

        /// <summary>
        /// Lives off screen with no taskbar entry. It still has to be shown and focused,
        /// because the IME only composes into the foreground window.
        /// </summary>
        private void CreateNative()
        {
            IntPtr instance = Win32Native.GetModuleHandleW(null);

            var windowClass = new Win32Native.WndClassEx
            {
                CbSize = (uint)Marshal.SizeOf<Win32Native.WndClassEx>(),
                LpfnWndProc = Marshal.GetFunctionPointerForDelegate(WindowProcedureRef),
                HInstance = instance,
                HbrBackground = (IntPtr)(BackgroundBrush + 1),
                LpszClassName = WindowClassName,
            };
            Win32Native.RegisterClassExW(ref windowClass);

            _handle = Win32Native.CreateWindowExW(
                Win32Native.WsExTopmost | Win32Native.WsExToolWindow,
                WindowClassName,
                WindowTitle,
                Win32Native.WsPopup | Win32Native.WsVisible,
                OffscreenCoordinate,
                OffscreenCoordinate,
                480,
                160,
                IntPtr.Zero,
                IntPtr.Zero,
                instance,
                IntPtr.Zero
            );

            Win32Native.ShowWindow(_handle, Win32Native.SwShow);
            Win32Native.UpdateWindow(_handle);

            if (_handle == IntPtr.Zero)
            {
                throw new InvalidOperationException("host window creation failed");
            }

            HostLog.Info("host window ready, off screen");
        }

        /// <summary>
        /// Keeps the text the IME did not compose. A control character belongs to a key
        /// the session already acts on, such as Enter or Backspace, so it is dropped.
        /// </summary>
        private void Collect(IntPtr wParam)
        {
            char character = (char)(wParam.ToInt64() & 0xFFFF);
            if (character >= ' ' && character != '\u007F')
            {
                _typed.Append(character);
            }
        }

        private void Dispatch(ref Win32Native.Msg message)
        {
            if (
                message.Message >= Win32Native.WmKeyFirst
                && message.Message <= Win32Native.WmKeyLast
                && ProcessKeyboard?.Invoke(message) == true
            )
                return;
            Win32Native.TranslateMessage(ref message);
            Win32Native.DispatchMessageW(ref message);
            // TranslateMessage posts WM_CHAR behind pending keys. Deliver it before the next edit.
            while (
                KeyboardPaused?.Invoke() != true
                && Win32Native.PeekMessageW(
                    out Win32Native.Msg character,
                    IntPtr.Zero,
                    Win32Native.WmChar,
                    Win32Native.WmChar,
                    1
                )
            )
                Win32Native.DispatchMessageW(ref character);
        }

        private static IntPtr WindowProcedure(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam)
        {
            try
            {
                HostWindow window = _current;
                if (window != null)
                {
                    string focusLoss = message switch
                    {
                        Win32Native.WmKillFocus => "win32-WM_KILLFOCUS",
                        Win32Native.WmActivate when (wParam.ToInt64() & 0xffff) == 0 => "win32-WM_ACTIVATE-inactive",
                        Win32Native.WmActivateApp when wParam == IntPtr.Zero => "win32-WM_ACTIVATEAPP-inactive",
                        _ => null,
                    };
                    if (focusLoss != null)
                    {
                        // Revoke on the original STA before any asynchronous page update.
                        window._onFocusLost(focusLoss);
                    }
                    if (message == DispatchMessage)
                    {
                        window.DispatchActions();
                        return IntPtr.Zero;
                    }
                    if (message >= Win32Native.WmApp)
                    {
                        window._onHostMessage(message);
                        return IntPtr.Zero;
                    }

                    if (message == Win32Native.WmChar)
                    {
                        window.Collect(wParam);
                        string typed = window.TakeTyped();
                        if (typed.Length > 0)
                            window.Typed?.Invoke(typed);
                        return IntPtr.Zero;
                    }

                    if (message == Win32Native.WmInputLangChange)
                    {
                        window._onHostMessage(LanguageMessage);
                        return (IntPtr)1;
                    }
                }

                if (message == Win32Native.WmClose)
                {
                    Win32Native.DestroyWindow(hwnd);
                    return IntPtr.Zero;
                }

                if (message == Win32Native.WmDestroy)
                {
                    Win32Native.PostQuitMessage(0);
                    return IntPtr.Zero;
                }
            }
            catch (Exception ex)
            {
                // An exception must never unwind through the native window procedure.
                HostLog.Error("window procedure threw " + ex.GetType().Name + ": " + ex.Message);
            }

            return Win32Native.DefWindowProcW(hwnd, message, wParam, lParam);
        }
    }
}
