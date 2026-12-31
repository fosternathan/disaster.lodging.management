using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;

namespace LodgingOps.Application.Mapping;

/// <summary>
/// Compares what the app is about to send with what the template expects, so an admin is told why a document came back
/// without its fields or signer instead of finding out by opening it. Provider-neutral.
/// </summary>
public static class SigningDocumentChecks
{
    /// <summary>Template variables that are always completed by hand in the signing tool, so never worth a warning.</summary>
    public static readonly IReadOnlySet<string> CompletedByHand = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "NbrNightDonated" };

    /// <param name="provider">The signing tool's name, to point at the right setting.</param>
    /// <param name="template">The template's real roles/tokens/fields, or null when they couldn't be read.</param>
    public static List<string> Warnings(SigningTemplateDetails? template, IReadOnlyDictionary<string, string> values,
        IReadOnlyList<SigningRecipient> recipients, string role, string provider = SigningProviders.PandaDoc)
    {
        var warnings = new List<string>();

        if (recipients.Count == 0)
            warnings.Add("The hotel has no contact email, so no signer was added. Add a contact email to the hotel, then create the document again.");

        if (template is null) return warnings;

        if (recipients.Count > 0 && template.Roles.Count > 0 && !template.Roles.Contains(role, StringComparer.OrdinalIgnoreCase))
            warnings.Add($"The template has no recipient role named '{role}' (it has: {string.Join(", ", template.Roles)}). " +
                $"Set the {provider} Hotel Recipient Role setting to one of them.");

        var unfilledTokens = template.Tokens.Except(SigningValueMatcher.Match(template.Tokens, values).Keys)
            .Except(template.DefaultedTokens ?? [], StringComparer.OrdinalIgnoreCase) // a template default is a fine value
            .Where(t => !CompletedByHand.Contains(t)).ToList();
        if (unfilledTokens.Count > 0)
            warnings.Add($"These template variables were not filled because the app has no value for them: {string.Join(", ", unfilledTokens)}.");

        var unfilledFields = template.Fields.Except(SigningValueMatcher.Match(template.Fields, values).Keys).ToList();
        if (unfilledFields.Count > 0)
            warnings.Add($"These template fields were left blank (fine if the signer completes them): {string.Join(", ", unfilledFields)}.");

        // A drop-down or radio group only takes one of its own options, so any other value is not sent.
        var choices = (template.FieldDetails ?? []).Where(f => f.Fillable && f.Options is { Count: > 0 }).ToList();
        var chosen = SigningValueMatcher.Match(choices.Select(f => f.Name), values);
        var mismatched = choices.Where(f => chosen.TryGetValue(f.Name, out var v) && !f.Options!.Contains(v, StringComparer.OrdinalIgnoreCase))
            .Select(f => $"{f.Name} ('{chosen[f.Name]}' is not one of: {string.Join(", ", f.Options!)})").Distinct().ToList();
        if (mismatched.Count > 0)
            warnings.Add($"These template choices were not set because the app's value is not one of their options: {string.Join("; ", mismatched)}.");

        // Only a field with a merge field name can be filled through the API; these have none, so they stay blank until the template is fixed.
        var unlinked = (template.UnlinkedFields ?? []).Where(f => values.ContainsKey(f) || SigningValueMatcher.Match([f], values).Count > 0).ToList();
        if (unlinked.Count > 0)
            warnings.Add($"These template fields could not be filled because they have no merge field name in PandaDoc: {string.Join(", ", unlinked)}. " +
                "In the template editor, set each field's merge field to that name.");

        return warnings;
    }
}
