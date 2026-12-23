using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

public record DisasterResponseDto(
    int Id,
    string Name,
    int DrNumber,
    int FiscalYear,
    string DroNumber,
    DisasterResponseStatus Status,
    DateTime CreatedAtUtc,
    string CreatedBy,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    List<FeatureFlagDto> FeatureFlags,
    bool AllowStaffRequests = true,
    bool AllowClientRequests = true,
    int UserCount = 0,
    string? RowVersion = null);

public record FeatureFlagDto(int Id, string FeatureKey, bool IsEnabled);

public record UpsertDisasterResponseDto(
    string Name,
    int DrNumber,
    int FiscalYear,
    DisasterResponseStatus Status,
    bool AllowStaffRequests = true,
    bool AllowClientRequests = true,
    string? RowVersion = null);

/// <summary>The DR-only users assigned to a Disaster Response (sign-in emails).</summary>
public record SetDisasterResponseUsersDto(List<string> Emails);

public record DisasterResponseUsersDto(List<string> Emails);

public record SetFeatureFlagDto(string FeatureKey, bool IsEnabled);
