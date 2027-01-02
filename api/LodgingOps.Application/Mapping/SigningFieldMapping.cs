namespace LodgingOps.Application.Mapping;

/// <summary>
/// A contract template's field mapping: which app value fills a template field whose name doesn't match one by itself (see
/// <see cref="SigningValueMatcher"/>). Stored as one "Template Field = App.Value" per line. A mapped name always wins over an
/// automatic match.
/// </summary>
public static class SigningFieldMapping
{
    private const int MaxFieldNameLength = 300;
    private const int MaxFields = 1000;

    /// <summary>Reads the lines that are complete; blank lines and lines starting with # are ignored.</summary>
    public static IReadOnlyDictionary<string, string> Parse(string? text)
    {
        var map = new Dictionary<string, string>();
        foreach (var line in (text ?? string.Empty).Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')))
        {
            // The last "=" separates the two: an app value never contains one, a template name might.
            var at = line.LastIndexOf('=');
            if (at < 0) continue;
            var (field, value) = (line[..at].Trim(), line[(at + 1)..].Trim());
            if (field.StartsWith('\\')) field = field[1..];
            if (SigningValueMatcher.Normalize(field).Length > 0 && value.Length > 0) map[field] = value;
        }
        return map;
    }

    /// <summary>The text that <see cref="Parse"/> reads back. A backslash keeps a name like "# of rooms" from reading as a comment.</summary>
    public static string Format(IEnumerable<(string Field, string Value)> pairs) =>
        string.Join('\n', pairs.Select(p => $"{(p.Field.Trim()[0] is '#' or '\\' ? "\\" : string.Empty)}{p.Field.Trim()} = {p.Value.Trim()}"));

    /// <summary>What is wrong with a mapping an admin is about to save; null when it is fine.</summary>
    public static string? Validate(IReadOnlyCollection<(string? Field, string? Value)> pairs)
    {
        if (pairs.Count > MaxFields) return $"A template can have at most {MaxFields} mapped fields.";
        var seen = new Dictionary<string, string>();
        foreach (var (field, value) in pairs)
        {
            var key = SigningValueMatcher.Normalize(field ?? string.Empty);
            if (key.Length == 0 || field!.Length > MaxFieldNameLength || field.Any(char.IsControl)) return $"'{field}' is not a template field name that can be mapped.";
            if (!ContractSigningTokens.ValueNames.Contains(value?.Trim() ?? string.Empty)) return $"'{value}' is not one of the app's fields.";
            if (!seen.TryAdd(key, value!.Trim()) && seen[key] != value.Trim())
                return $"'{field}' is mapped to two different fields. Names that differ only in spacing, punctuation or case count as the same.";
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
}
