using LodgingOps.Api.Controllers;
using LodgingOps.Api.Services;
using LodgingOps.Application.Abstractions;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;

namespace LodgingOps.Tests;

/// <summary>Builds a <see cref="ContractsController"/> with the services DI would give it, so a test names only what it cares about.</summary>
internal static class ContractsControllerFactory
{
    public static ContractsController Create(ApplicationDbContext db, ICurrentUserService currentUser, IDocumentStorageService storage, IEmailSender? email = null)
    {
        var writer = new ContractWriter(db, currentUser);
        return new ContractsController(db, currentUser, writer,
            new ContractAmendmentService(db, currentUser, new RequestIdGenerator(db), writer),
            new ContractDocumentService(db, currentUser, storage),
            new ReservationReportService(db, currentUser, email));
    }
}
