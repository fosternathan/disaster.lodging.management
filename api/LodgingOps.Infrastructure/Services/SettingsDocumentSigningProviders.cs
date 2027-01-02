using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Services;

/// <summary>Picks among the registered signing tools using the Signing Provider setting, read on every call.</summary>
public sealed class SettingsDocumentSigningProviders(IApplicationDbContext db, IEnumerable<IDocumentSigningProvider> providers) : IDocumentSigningProviders
{
    public async Task<IDocumentSigningProvider> GetActiveAsync(CancellationToken ct)
    {
        var name = await SettingsDocumentSigningSettings.ProviderSettingAsync(db, ct);
        return Find(name) ?? throw new DocumentSigningException($"The Signing Provider setting is '{name}'. It must be one of: {string.Join(", ", SigningProviders.All)}.");
    }

    public IDocumentSigningProvider? Find(string? name) =>
        SigningProviders.Find(name) is { } known ? providers.FirstOrDefault(p => p.Name == known) : null;
}
