using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using XSOverlay.API;
using XSOverlayKeyboardIme.Diagnostics;

namespace XSOverlayKeyboardIme.Page;

internal static class InjectedPage
{
    internal static bool TryRegister(ApiServer server, string pagePath, string bundleName)
    {
        const string endHead = "</head>";
        string bundlePath = "/xso-keyboard-ime/" + bundleName;
        try
        {
            var path = Path.GetFullPath(
                Path.Combine(
                    AppContext.BaseDirectory,
                    "..",
                    "..",
                    "SharedAssets/Plugins/Applications",
                    pagePath["/apps/".Length..]
                )
            );
            var html = File.ReadAllText(path);
            if (!html.Contains(endHead, StringComparison.Ordinal))
                throw new InvalidDataException("The page has no closing head element.");
            html = html.Replace(
                endHead,
                $"<script type='module' src='{bundlePath}'></script>\n{endHead}",
                StringComparison.Ordinal
            );

            using var stream =
                typeof(InjectedPage).Assembly.GetManifestResourceStream(bundleName)
                ?? throw new InvalidDataException($"The embedded page resource is missing: {bundleName}.");
            using var reader = new StreamReader(stream);
            var script = reader.ReadToEnd();
            server.MapLocalEndpoint(pagePath, context => Write(context, "text/html; charset=utf-8", html));
            server.MapLocalEndpoint(bundlePath, context => Write(context, "text/javascript; charset=utf-8", script));
            return true;
        }
        catch (Exception error) when (error is IOException or InvalidDataException)
        {
            HostLog.Warn($"Could not register {pagePath}. {error.Message}");
            return false;
        }
    }

    private static Task Write(HttpContext context, string contentType, string content)
    {
        context.Response.ContentType = contentType;
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsync(content);
    }
}
