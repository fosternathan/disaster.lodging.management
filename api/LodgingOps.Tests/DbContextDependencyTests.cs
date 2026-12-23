using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Infrastructure.Persistence;

namespace LodgingOps.Tests;

/// <summary>
/// Controllers and services outside Infrastructure ask for <see cref="IApplicationDbContext"/>, not the concrete EF context, so they can be
/// tested against a fake and the context stays an Infrastructure detail. The seeding controller is the one exception: it drives the seeders.
/// </summary>
public class DbContextDependencyTests
{
    [Fact]
    public void Nothing_in_the_api_or_its_services_takes_the_concrete_context()
    {
        var assemblies = new[] { typeof(ContractsController).Assembly, typeof(LodgingOps.Infrastructure.Services.RequestIdGenerator).Assembly };
        var offenders = assemblies.SelectMany(a => a.GetTypes())
            .Where(t => t.IsClass && !t.IsAbstract && t != typeof(TestDataController) && t != typeof(ApplicationDbContext) && !t.Name.Contains('<'))
            .Where(t => t.GetConstructors().Any(c => c.GetParameters().Any(p => p.ParameterType == typeof(ApplicationDbContext))))
            .Select(t => t.FullName)
            .ToList();

        Assert.Empty(offenders);
    }

    [Fact]
    public void The_interface_exposes_every_table_the_context_has()
    {
        var contextTables = typeof(ApplicationDbContext).GetProperties()
            .Where(p => p.PropertyType.IsGenericType && p.PropertyType.GetGenericTypeDefinition() == typeof(Microsoft.EntityFrameworkCore.DbSet<>))
            .Select(p => p.Name).ToHashSet();
        var interfaceTables = typeof(IApplicationDbContext).GetProperties().Select(p => p.Name).ToHashSet();

        Assert.Empty(contextTables.Except(interfaceTables));
    }
}
