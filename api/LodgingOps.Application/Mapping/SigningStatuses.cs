namespace LodgingOps.Application.Mapping;

/// <summary>Normalizes the signing tool's document status for display and decides when to stop checking it.</summary>
public static class SigningStatuses
{
    public const string Completed = "completed";

    /// <summary>PandaDoc reports "document.completed"; keep just the lower-case word ("completed"). Blank stays blank.</summary>
    public static string Normalize(string? status)
    {
        var value = (status ?? string.Empty).Trim().ToLowerInvariant();
        const string prefix = "document.";
        return value.StartsWith(prefix, StringComparison.Ordinal) ? value[prefix.Length..] : value;
    }

    /// <summary>A completed document can't change any more, so it is never checked again.</summary>
    public static bool IsFinal(string? status) => Normalize(status) == Completed;
}
