using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

/// <summary>One hotel line on the Reservation Report. A Contract has exactly one Hotel, so the report has one line plus totals.</summary>
public record ReservationReportHotelDto(
    int HotelId,
    string HotelName,
    string? AddressLine1,
    string? AddressLine2,
    string? City,
    string? StateCode,
    string? ZipCode,
    int Singles,
    int Doubles,
    int Adas,
    int Confs,
    DateOnly Arrival,
    DateOnly Departure,
    decimal SingleRate,
    decimal DoubleRate,
    decimal AdaRate,
    decimal ConfRate,
    string CancellationPolicy,
    string? ConfirmationNumber = null);

public record ReservationReportTotalsDto(int Singles, int Doubles, int Adas, int Confs);

/// <summary>
/// Everything the Reservation Report shows for the one Contract version it is opened from.
/// RequestIds are display strings: a staff request shows as "&lt;RequestId&gt;:&lt;VCN&gt;", any other as just its request id.
/// </summary>
public record ReservationReportDto(
    int Id,
    int ContractId,
    int Version,
    int DisasterResponseId,
    string DroNumber,
    string DisasterResponseName,
    DateOnly StartDate,
    DateOnly EndDate,
    int Nights,
    List<string> RequestIds,
    List<ReservationReportHotelDto> Hotels,
    ReservationReportTotalsDto Totals);
