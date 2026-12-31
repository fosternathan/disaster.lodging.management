namespace LodgingOps.Application.Mapping;

/// <summary>
/// The Field Mapping settings: one "Template Field = App.Value" per line, for template names that don't match an app value by
/// themselves (see <see cref="SigningValueMatcher"/>). A mapped name always wins over an automatic match.
/// </summary>
public static class SigningFieldMapping
{
    /// <summary>Reads the lines that are complete; blank lines and lines starting with # are ignored. Null when there are none.</summary>
    public static IReadOnlyDictionary<string, string>? Parse(string? text)
    {
        var map = new Dictionary<string, string>();
        foreach (var line in Lines(text))
            if (Split(line) is { } pair) map[pair.Field] = pair.Value;
        return map.Count == 0 ? null : map;
    }

    /// <summary>What is wrong with a mapping an admin is about to save; null when it is fine.</summary>
    public static string? Validate(string? text)
    {
        var seen = new HashSet<string>();
        foreach (var line in Lines(text))
        {
            if (Split(line) is not { } pair) return $"'{line}' is not a mapping. Write each line as Template Field = App.Value.";
            if (!ContractSigningTokens.ValueNames.Contains(pair.Value)) return $"'{pair.Value}' is not an app value. The names are listed at /api/signing/values.";
            if (!seen.Add(SigningValueMatcher.Normalize(pair.Field))) return $"'{pair.Field}' is mapped more than once.";
        }
        return null;
    }

    /// <summary>The app's values with each mapped template name added, and any similarly spelled name set to the same value.</summary>
    public static Dictionary<string, string> Apply(IReadOnlyDictionary<string, string> values, IReadOnlyDictionary<string, string>? mapping)
    {
        var result = new Dictionary<string, string>(values);
        foreach (var (field, source) in mapping ?? new Dictionary<string, string>())
        {
            if (!values.TryGetValue(source, out var value)) continue; // e.g. an amendment-only value on an initial contract
            var normalized = SigningValueMatcher.Normalize(field);
            foreach (var same in values.Keys.Where(k => SigningValueMatcher.Normalize(k) == normalized)) result[same] = value;
            result[field] = value;
        }
        return result;
    }

    private static IEnumerable<string> Lines(string? text) =>
        (text ?? string.Empty).Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#'));

    // The last "=" separates the two: an app value never contains one, a template name might.
    private static (string Field, string Value)? Split(string line)
    {
        var at = line.LastIndexOf('=');
        if (at < 0) return null;
        var (field, value) = (line[..at].Trim(), line[(at + 1)..].Trim());
        return SigningValueMatcher.Normalize(field).Length == 0 || value.Length == 0 ? null : (field, value);
    }
}
