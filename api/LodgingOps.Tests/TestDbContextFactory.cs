using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Tests;

internal static class TestDbContextFactory
{
    /// <summary>A fresh, isolated in-memory database. The context's audit stamps use <paramref name="role"/>'s test user.</summary>
    public static ApplicationDbContext Create(AppRole role = AppRole.Admin)
    {
        var db = new ApplicationDbContext(
            new DbContextOptionsBuilder<ApplicationDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .Options,
            new TestCurrentUser(role));
        // The API seeds the built-in lookup values at startup, and saves are validated against them.
        LookupSeeder.EnsureDefaultsAsync(db).GetAwaiter().GetResult();
        return db;
    }
}

/// <summary>Stand-in for the request's user; pass to controllers to exercise role checks.</summary>
internal sealed class TestCurrentUser(AppRole role = AppRole.Admin, string userName = "unit-test") : ICurrentUserService
{
    public string UserName { get; } = userName;
    public AppRole Role { get; } = role;
}
