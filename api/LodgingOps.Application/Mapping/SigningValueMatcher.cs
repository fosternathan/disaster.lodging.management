namespace LodgingOps.Application.Mapping;

/// <summary>
/// Matches the app's values to the names a template actually uses, so a template token or field is filled even when it is
/// spelled a little differently ("Hotel Name", "hotel_name" and "Hotel.Name" all match). Provider-neutral.
/// </summary>
public static class SigningValueMatcher
{
    /// <summary>Case, spaces, dots, underscores, dashes and other punctuation are ignored.</summary>
    public static string Normalize(string name) => new(name.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());

    /// <returns>Template name (exactly as the template spells it) to the value to fill it with, for every template name that has one.</returns>
    public static Dictionary<string, string> Match(IEnumerable<string> templateNames, IReadOnlyDictionary<string, string> values)
    {
        var byNormalized = new Dictionary<string, string>();
        foreach (var (name, value) in values) byNormalized.TryAdd(Normalize(name), value);

        // Templates often leave off the group ("Start Date" for Contract.StartDate); allow that only when it points at one value.
        var short_ = values.Where(v => v.Key.Contains('.'))
            .GroupBy(v => Normalize(v.Key[(v.Key.IndexOf('.') + 1)..]))
            .Where(g => g.Count() == 1);
        foreach (var g in short_) byNormalized.TryAdd(g.Key, g.Single().Value);

        var matched = new Dictionary<string, string>();
        foreach (var templateName in templateNames)
            if (byNormalized.TryGetValue(Normalize(templateName), out var value)) matched[templateName] = value;
        return matched;
    }
}
