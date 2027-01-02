using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace LodgingOps.Application.Abstractions;

/// <summary>
/// What the API and its services need from the database: the tables, saving, and change tracking. Code outside Infrastructure depends on this
/// instead of the concrete context, so a service can be tested against a fake and the EF context stays an Infrastructure detail.
/// </summary>
public interface IApplicationDbContext
{
    DbSet<AuditLogEntry> AuditLog { get; }
    DbSet<SecurityLogEntry> SecurityLog { get; }
    DbSet<RoleDefinition> RoleDefinitions { get; }
    DbSet<RoleScreenAccess> RoleScreenAccess { get; }
    DbSet<ImportLogEntry> ImportLog { get; }
    DbSet<AppSetting> AppSettings { get; }
    DbSet<LookupValue> LookupValues { get; }
    DbSet<Report> Reports { get; }
    DbSet<UserPreference> UserPreferences { get; }
    DbSet<AppUser> AppUsers { get; }
    DbSet<UserSession> UserSessions { get; }
    DbSet<EmailSignInCode> EmailSignInCodes { get; }
    DbSet<DisasterResponse> DisasterResponses { get; }
    DbSet<DisasterResponseFeatureFlag> DisasterResponseFeatureFlags { get; }
    DbSet<DisasterResponseUser> DisasterResponseUsers { get; }
    DbSet<LodgingRequestIntake> LodgingRequestIntakes { get; }
    DbSet<Client> Clients { get; }
    DbSet<Hotel> Hotels { get; }
    DbSet<Contract> Contracts { get; }
    DbSet<ContractAmendment> ContractAmendments { get; }
    DbSet<ContractDocument> ContractDocuments { get; }
    DbSet<ContractLink> ContractLinks { get; }
    DbSet<ContractLodgingRequest> ContractLodgingRequests { get; }
    DbSet<ContractTax> ContractTaxes { get; }
    DbSet<ContractTemplate> ContractTemplates { get; }
    DbSet<LodgingRequest> LodgingRequests { get; }

    ChangeTracker ChangeTracker { get; }

    EntityEntry Entry(object entity);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
