namespace LodgingOps.Application.Dtos;

/// <summary>What another application may know about a hotel: its name, address and phone. No rates, contracts, guests or notes.</summary>
public record IntegrationHotelDto(int Id, string Name, string? AddressLine1, string? City, string? StateCode, string? ZipCode, string? Phone);

/// <summary>The hotels in use on a Disaster Response. <paramref name="DrFound"/> is false when Lodging has no DR with that number.</summary>
public record IntegrationHotelsDto(string DrNumber, bool DrFound, List<IntegrationHotelDto> Hotels);
