using System.Text.RegularExpressions;

namespace LodgingOps.Application.Mapping;

/// <summary>Turns what an admin pasted (an https URL or a full &lt;iframe&gt; snippet) into the https embed URL to store.</summary>
public static partial class ReportEmbed
{
    [GeneratedRegex("<iframe\\b[^>]*?\\bsrc\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex IframeSrc();

    /// <summary>Returns the https URL, or null when the input holds no valid https URL.</summary>
    public static string? ExtractUrl(string? input)
    {
        var text = input?.Trim();
        if (string.IsNullOrEmpty(text)) return null;

        var match = IframeSrc().Match(text);
        var candidate = match.Success ? (match.Groups[1].Success ? match.Groups[1].Value : match.Groups[2].Value) : text;
        candidate = System.Net.WebUtility.HtmlDecode(candidate).Trim();

        return Uri.TryCreate(candidate, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps ? uri.AbsoluteUri : null;
    }
}
