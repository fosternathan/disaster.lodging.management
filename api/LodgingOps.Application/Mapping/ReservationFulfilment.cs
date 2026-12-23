using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Mapping;

/// <summary>Which Lodging Requests are done once their Contract's Reservation Report has been emailed.</summary>
public static class ReservationFulfilment
{
    /// <summary>
    /// Marks the Contract's fulfilled requests Completed and returns them. A request other than a New one is done as soon as
    /// the report is sent. A New client request needs its assigned rooms to cover the rooms asked for. Staff rooms are never
    /// assigned, so New staff requests share the Contract's own Single, Double and ADA rooms: those already Completed hold
    /// their rooms, then the oldest is filled first. Conference rooms never count, and Cancelled requests are left alone.
    /// </summary>
    public static IReadOnlyList<LodgingRequest> Complete(Contract contract, IEnumerable<LodgingRequest> requests)
    {
        var open = requests.Where(r => r.Status != LodgingRequestStatus.Cancelled).OrderBy(r => r.Id).ToList();
        var done = new List<LodgingRequest>();

        var staffRoomsLeft = contract.SingleRoomCount + contract.DoubleRoomCount + contract.AdaRoomCount
            - open.Where(r => IsNewStaff(r) && r.Status == LodgingRequestStatus.Completed).Sum(StaffRoomsNeeded);

        foreach (var request in open.Where(r => r.Status != LodgingRequestStatus.Completed))
        {
            bool fulfilled;
            if (request.ActionType != LodgingRequestActionType.New)
            {
                fulfilled = true;
            }
            else if (request.ClientId is null)
            {
                var needed = StaffRoomsNeeded(request);
                staffRoomsLeft -= needed;
                fulfilled = needed > 0 && staffRoomsLeft >= 0;
            }
            else
            {
                var assigned = request.NumberSingleRoomsAssigned + request.NumberDoubleRoomsAssigned + request.NumberAdaRoomsAssigned;
                fulfilled = assigned > 0 && assigned >= request.NumberOfRooms;
            }

            if (!fulfilled) continue;
            request.Status = LodgingRequestStatus.Completed;
            done.Add(request);
        }

        return done;
    }

    private static bool IsNewStaff(LodgingRequest r) => r.ClientId is null && r.ActionType == LodgingRequestActionType.New;

    // A request for conference rooms only asks for none of the rooms that count here.
    private static int StaffRoomsNeeded(LodgingRequest r)
    {
        var staff = r.StaffRoomsNeeded + r.StaffAdaRoomsNeeded;
        return staff > 0 || r.StaffConferenceRoomsNeeded > 0 ? staff : r.NumberOfRooms;
    }
}
