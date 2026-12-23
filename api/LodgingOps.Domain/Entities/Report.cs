using LodgingOps.Domain.Common;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// An embedded report (e.g. a Power BI report) admins publish into the app. <see cref="EmbedUrl"/> is the iframe
/// <c>src</c>; <see cref="SortOrder"/> drives the order everywhere reports are listed (Home, the Reports menu, the Reports page).
/// </summary>
public class Report : AuditableEntity
{
    public string DisplayName { get; set; } = string.Empty;
    public string EmbedUrl { get; set; } = string.Empty;
    /// <summary>Key of the tile/menu icon (see the web app's report icon list); an unknown key falls back to the default icon.</summary>
    public string Icon { get; set; } = "DataBar";
    /// <summary>When true only admins can see or open the report (the API leaves it out for everyone else).</summary>
    public bool AdminOnly { get; set; }
    public bool ShowOnHome { get; set; } = true;
    public bool ShowInNav { get; set; } = true;
    /// <summary>Key of a screen built into the app that this report opens (see <see cref="BuiltInReports"/>), or null for a plain embedded report. A built-in report may also carry an embed URL, which adds a Power BI button to its screen.</summary>
    public string? BuiltInReport { get; set; }
    /// <summary>For a built-in report with an embed URL: whether its screen shows the Power BI button.</summary>
    public bool ShowPowerBiButton { get; set; } = true;
    public int SortOrder { get; set; }
}

/// <summary>The reports implemented as screens in the web app, which an admin can pick instead of (or alongside) a Power BI embed.</summary>
public static class BuiltInReports
{
    public const string Accrual = "Accrual";
    public const string Cumulative = "Cumulative";
    /// <summary>The three pages of the NCS Dashboard Power BI report, each its own report in the app.</summary>
    public const string NcsSiteSummary = "NcsSiteSummary";
    public const string NcsSites = "NcsSites";
    public const string NcsClientInformation = "NcsClientInformation";

    public static readonly IReadOnlyList<string> All = [Accrual, Cumulative, NcsSiteSummary, NcsSites, NcsClientInformation];
}
