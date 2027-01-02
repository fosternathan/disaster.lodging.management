using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// A template in one of the signing tools that contract documents are created from: what it is used for, and which app value fills
/// each of its fields. Managed by admins on the Settings page, under Signing Provider. Any number can be added for each tool.
/// </summary>
public class ContractTemplate : AuditableEntity
{
    public const int TemplateIdMaxLength = 200;
    public const int TemplateNameMaxLength = 300;
    public const int DescriptionMaxLength = 500;

    /// <summary>The tool that holds the template, see <see cref="SigningProviders"/>.</summary>
    public string Provider { get; set; } = SigningProviders.Default;

    /// <summary>The tool's own id for the template.</summary>
    public string TemplateId { get; set; } = string.Empty;

    /// <summary>The template's name in the tool when it was chosen, so the list can be shown without calling the tool.</summary>
    public string TemplateName { get; set; } = string.Empty;

    public string? Description { get; set; }

    /// <summary>One of <see cref="ContractTemplateUse"/>.</summary>
    public string UsedFor { get; set; } = ContractTemplateUse.New;

    /// <summary>One "Template Field = App.Value" per line (see SigningFieldMapping); only the fields the app does not fill by name.</summary>
    public string FieldMapping { get; set; } = string.Empty;
}

/// <summary>The kinds of contract a template can be for. A contract's signing status cannot tell these apart (a document is only ever created for a Draft); its version and its request can.</summary>
public static class ContractTemplateUse
{
    /// <summary>The initial contract (version 0).</summary>
    public const string New = "New";
    public const string Modification = "Modification";
    public const string Extension = "Extension";
    public const string Cancellation = "Cancellation";

    /// <summary>Any later version that has no template of its own kind.</summary>
    public const string Amendment = "Amendment";

    public static readonly IReadOnlyList<string> All = [New, Modification, Extension, Cancellation, Amendment];

    public static string? Find(string? use) => All.FirstOrDefault(u => string.Equals(u, use?.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>In a sentence: "a new contract", "a cancellation", ...</summary>
    public static string Describe(string use) => use switch
    {
        New => "a new contract",
        Modification => "a modification",
        Extension => "an extension",
        Cancellation => "a cancellation",
        _ => "an amendment",
    };

    /// <summary>
    /// What a contract's document is: new for version 0; for a later version an extension or cancellation when its newest lodging
    /// request is one, otherwise a modification (for example a duplicated contract). Needs <see cref="Contract.LodgingRequests"/> loaded.
    /// </summary>
    public static string For(Contract contract)
    {
        if (contract.Version == 0) return New;
        var action = contract.LodgingRequests.OrderByDescending(l => l.RequestDate).ThenByDescending(l => l.Id).FirstOrDefault()?.ActionType;
        return action switch
        {
            LodgingRequestActionType.Extension => Extension,
            LodgingRequestActionType.Cancellation => Cancellation,
            _ => Modification,
        };
    }

    /// <summary>The templates that fit a use: those made for it, or for a later version with none of its own, the ones for any amendment.</summary>
    public static List<ContractTemplate> Matching(IEnumerable<ContractTemplate> templates, string use)
    {
        var all = templates.ToList();
        var exact = all.Where(t => t.UsedFor == use).ToList();
        return exact.Count > 0 || use == New ? exact : all.Where(t => t.UsedFor == Amendment).ToList();
    }
}
