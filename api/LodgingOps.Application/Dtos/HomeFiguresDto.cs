namespace LodgingOps.Application.Dtos;

/// <summary>The counts behind the Home screen's tiles, worked out in the database so the browser does not download every list to count them.</summary>
public record HomeFiguresDto(
    int ActiveDisasterOperations,
    int ActiveContracts,
    int InactiveContracts,
    int ActiveStaffRooms,
    int InactiveStaffRooms,
    int NewLodgingRequests,
    int HousedClients,
    int Hotels);
