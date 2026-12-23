using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Persistence;

public static class ContractQueryExtensions
{
    /// <summary>Loads each contract's additional taxes together with their tax type (needed to build a contract's DTO or signing values).</summary>
    public static IQueryable<Contract> WithTaxes(this IQueryable<Contract> query) =>
        query.Include(c => c.AdditionalTaxes).ThenInclude(t => t.TaxType);

    /// <summary>
    /// Everything a contract's DTO shows: taxes, hotel, disaster response, requests (and the requests on amendments and on
    /// additional contracts), documents and links. Pair it with <c>AsSplitQuery()</c> for reads.
    /// </summary>
    public static IQueryable<Contract> WithDetails(this IQueryable<Contract> query) =>
        query.WithEditGraph()
            .Include(c => c.Amendments).ThenInclude(a => a.LodgingRequest);

    /// <summary>The graph loaded before a contract is changed: <see cref="WithDetails"/> without each amendment's own request.</summary>
    public static IQueryable<Contract> WithEditGraph(this IQueryable<Contract> query) =>
        query.WithTaxes()
            .Include(c => c.Hotel).Include(c => c.DisasterResponse)
            .Include(c => c.LodgingRequests)
            .Include(c => c.AdditionalLodgingRequests).ThenInclude(a => a.LodgingRequest)
            .Include(c => c.Documents).Include(c => c.Links);
}
