using System;
using BepInEx.Configuration;
using XSOverlayKeyboardIme.Takeover;

namespace XSOverlayKeyboardIme.Ime
{
    internal static class CandidateClickSettings
    {
        private static ConfigEntry<bool> _enabled;
        private static ConfigEntry<bool> _onlyAllowListed;
        private static ConfigEntry<string> _extraAllowedInputMethods;

        internal static Action Changed;

        internal static void Initialize(ConfigFile config)
        {
            _enabled = config.Bind(
                "CandidateClick",
                "Enabled",
                true,
                "Enable clicking candidates on the keyboard bar."
            );
            _onlyAllowListed = config.Bind(
                "CandidateClick",
                "OnlyAllowListed",
                true,
                "Only allow input methods in the built-in list or ExtraAllowedInputMethods."
            );
            _extraAllowedInputMethods = config.Bind(
                "CandidateClick",
                "ExtraAllowedInputMethods",
                string.Empty,
                "Additional input methods, separated by ';' or ','; each entry is language:serviceGuid:profileGuid or serviceGuid:profileGuid."
            );
            _enabled.SettingChanged += OnSettingChanged;
            _onlyAllowListed.SettingChanged += OnSettingChanged;
            _extraAllowedInputMethods.SettingChanged += OnSettingChanged;
        }

        internal static void Unload()
        {
            if (_enabled != null)
                _enabled.SettingChanged -= OnSettingChanged;
            if (_onlyAllowListed != null)
                _onlyAllowListed.SettingChanged -= OnSettingChanged;
            if (_extraAllowedInputMethods != null)
                _extraAllowedInputMethods.SettingChanged -= OnSettingChanged;
            _enabled = null;
            _onlyAllowListed = null;
            _extraAllowedInputMethods = null;
            Changed = null;
        }

        internal static bool IsEnabled(LanguageProfile? profile) =>
            CandidateAllowList.IsAllowed(
                profile,
                _extraAllowedInputMethods?.Value,
                enabled: _enabled?.Value == true,
                onlyAllowListed: _onlyAllowListed?.Value ?? true
            );

        private static void OnSettingChanged(object sender, EventArgs args) => Changed?.Invoke();
    }
}
