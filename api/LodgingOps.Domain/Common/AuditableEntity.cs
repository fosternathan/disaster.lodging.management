namespace LodgingOps.Domain.Common;

/// <summary>
/// Base for every entity that needs field-level audit history captured on save
/// (parity with SharePoint's per-field version history) plus a quick
/// created/modified stamp (parity with the Canvas app's cmpAuditDetails display).
/// </summary>
public abstract class AuditableEntity
{
    public int Id { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTime ModifiedAtUtc { get; set; }
    public string ModifiedBy { get; set; } = string.Empty;
}
