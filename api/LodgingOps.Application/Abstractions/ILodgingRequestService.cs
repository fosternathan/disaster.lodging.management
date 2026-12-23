using LodgingOps.Application.Dtos;

namespace LodgingOps.Application.Abstractions;

public interface ILodgingRequestService
{
    /// <summary>UC-1: creates a Client or Staff request (ClientId null => Staff) with a generated RequestId.</summary>
    Task<LodgingRequestDto> CreateAsync(CreateLodgingRequestDto dto, CancellationToken cancellationToken);

    /// <summary>The RequestId <see cref="CreateAsync"/> would generate now (client request when clientId is given, else staff). Null if the DR/client isn't found.</summary>
    Task<string?> PreviewRequestIdAsync(int disasterResponseId, int? clientId, CancellationToken cancellationToken, string? vcnNumber = null);

    /// <summary>
    /// UC-9/UC-10: creates a Cancellation or Extension request tied to an
    /// existing one, and — if that request's rooms are already covered by an
    /// executed Contract — a new sequential Contract version.
    /// The version is null when the existing request wasn't on an executed Contract.
    /// </summary>
    Task<(LodgingRequestDto NewRequest, ContractDto? Amendment)> CreateCancellationOrExtensionAsync(CreateCancellationOrExtensionDto dto, CancellationToken cancellationToken, bool preview = false);
}
