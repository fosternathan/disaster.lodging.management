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
    /// their rooms, then the oldest is filled first. A staff request's conference rooms are covered separately by the
    /// Contract's conference rooms, in the same order, so it needs both. Cancelled requests are left alone.
    /// </summary>
    public static IReadOnlyList<LodgingRequest> Complete(Contract contract, IEnumerable<LodgingRequest> requests)
    {
        var open = requests.Where(r => r.Status != LodgingRequestStatus.Cancelled).OrderBy(r => r.Id).ToList();
        var done = new List<LodgingRequest>();

        var staffRoomsLeft = contract.SingleRoomCount + contract.DoubleRoomCount + contract.AdaRoomCount
            - open.Where(r => IsNewStaff(r) && r.Status == LodgingRequestStatus.Completed).Sum(StaffRoomsNeeded);
        var conferenceRoomsLeft = contract.ConferenceRoomCount
            - open.Where(r => IsNewStaff(r) && r.Status == LodgingRequestStatus.Completed).Sum(r => r.StaffConferenceRoomsNeeded);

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
                var conference = request.StaffConferenceRoomsNeeded;
                staffRoomsLeft -= needed;
                conferenceRoomsLeft -= conference;
                fulfilled = needed + conference > 0 && (needed == 0 || staffRoomsLeft >= 0) && (conference == 0 || conferenceRoomsLeft >= 0);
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

    // A request for conference rooms only asks for no sleeping rooms.
    private static int StaffRoomsNeeded(LodgingRequest r)
    {
        var staff = r.StaffRoomsNeeded + r.StaffAdaRoomsNeeded;
        return staff > 0 || r.StaffConferenceRoomsNeeded > 0 ? staff : r.NumberOfRooms;
    }
}
