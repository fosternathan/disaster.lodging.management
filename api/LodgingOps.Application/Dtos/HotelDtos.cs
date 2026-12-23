using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

public record HotelDto(
    int Id,
    string Name,
    string? AddressLine1,
    string? AddressLine2,
    string? City,
    string? StateCode,
    string? ZipCode,
    string? ContactName,
    string? ContactPhone,
    string? ContactEmail,
    bool ArePetsAllowed,
    string? Notes,
    int DefaultSingleRoomCount,
    int DefaultDoubleRoomCount,
    int DefaultAdaRoomCount,
    int DefaultConferenceRoomCount,
    string? DefaultPaymentMethod,
    string? DefaultCancellationPolicy,
    // Geocoded server-side from the address whenever it changes (Azure Maps) — null until first successfully geocoded.
    decimal? Latitude,
    decimal? Longitude,
    DateTime CreatedAtUtc,
    string CreatedBy,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    string? RowVersion = null);

public record UpsertHotelDto(
    string Name,
    string? AddressLine1,
    string? AddressLine2,
    string? City,
    string? StateCode,
    string? ZipCode,
    string? ContactName,
    string? ContactPhone,
    string? ContactEmail,
    bool ArePetsAllowed,
    string? Notes,
    int DefaultSingleRoomCount,
    int DefaultDoubleRoomCount,
    int DefaultAdaRoomCount,
    int DefaultConferenceRoomCount,
    string? DefaultPaymentMethod,
    string? DefaultCancellationPolicy,
    string? RowVersion = null);

/// <summary>Result of geocoding an arbitrary free-text search (address/city/state/zip) for the Hotels radius search — not tied to any Hotel record.</summary>
public record GeocodeResultDto(
    decimal Latitude,
    decimal Longitude,
    // "state"/"country" tells the frontend to switch from point+radius to bounding-box containment,
    // since a radius around a whole state's geometric center misses most of that state's own cities.
    string? AddressType,
    decimal? BoundingBoxSouth,
    decimal? BoundingBoxNorth,
    decimal? BoundingBoxWest,
    decimal? BoundingBoxEast);
