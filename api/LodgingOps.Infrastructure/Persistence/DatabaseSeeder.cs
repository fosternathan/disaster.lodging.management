using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Persistence;

/// <summary>
/// Comprehensive local dev sample data covering every feature surface: multiple
/// Disaster Responses (one closed, to exercise Archived contracts), hotels,
/// clients across every ClientStatus, contracts across every ContractStatus and
/// ContractAvailability (including a sibling Contract on the same Hotel+DR pair,
/// which the Contracts grid nests as a child row), lodging requests across every
/// ActionType (client and staff), and a multi-amendment Contract Amendment
/// history. Run via `dotnet run -- seed` (see README). Idempotent: clears the
/// feature tables first, so it's safe to re-run after a schema or data change.
/// </summary>
public static class DatabaseSeeder
{
    /// <summary>
    /// Seeds a fresh test database once. Unlike SeedAsync (the explicit reset
    /// command), this never clears or overwrites existing application data.
    /// </summary>
    public static async Task<bool> SeedIfEmptyAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var hasApplicationData = await db.DisasterResponses.AnyAsync(ct)
            || await db.Hotels.AnyAsync(ct)
            || await db.Clients.AnyAsync(ct)
            || await db.Contracts.AnyAsync(ct)
            || await db.LodgingRequests.AnyAsync(ct);

        if (hasApplicationData)
            return false;

        // Startup seeding avoids external geocoding calls; explicit `seed` can
        // still populate map coordinates when a geocoding service is available.
        await SeedAsync(db, geocoding: null, ct);
        return true;
    }

    /// <summary>
    /// Resets any negative assigned-room counts on lodging requests to 0. Older sample data (and old amendments)
    /// stored a cancellation's room reduction as a negative assignment, which can't be assigned to a hotel.
    /// Returns how many requests were corrected.
    /// </summary>
    public static async Task<int> ZeroNegativeAssignedRoomsAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var negative = await db.LodgingRequests
            .Where(l => l.NumberSingleRoomsAssigned < 0 || l.NumberDoubleRoomsAssigned < 0
                || l.NumberAdaRoomsAssigned < 0 || l.NumberConferenceRoomsAssigned < 0)
            .ToListAsync(ct);
        foreach (var l in negative)
        {
            l.NumberSingleRoomsAssigned = Math.Max(0, l.NumberSingleRoomsAssigned);
            l.NumberDoubleRoomsAssigned = Math.Max(0, l.NumberDoubleRoomsAssigned);
            l.NumberAdaRoomsAssigned = Math.Max(0, l.NumberAdaRoomsAssigned);
            l.NumberConferenceRoomsAssigned = Math.Max(0, l.NumberConferenceRoomsAssigned);
        }
        if (negative.Count > 0) await db.SaveChangesAsync(ct);
        return negative.Count;
    }

    /// <summary>
    /// One sample person per role below Admin, so each can be signed in to (Test environment: the Users page or the test sign-in).
    /// The bootstrap administrator is always present too. Users are never removed by a data reset, and existing users keep their roles.
    /// </summary>
    public static readonly IReadOnlyList<(string Email, string DisplayName, AppRole Role)> SampleUsers =
    [
        ("fullaccess@example.org", "Sam Full Access", AppRole.FullAccess),
        ("viewer@example.org", "Vic Viewer", AppRole.Viewer),
        ("dr.user@example.org", "Dana DR User", AppRole.DrUser),
    ];

    /// <summary>Adds the sample users when they are missing. Never changes an existing user's role. The bootstrap administrator is ensured at startup, not here.</summary>
    public static async Task SeedSampleUsersAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = await db.AppUsers.Select(u => u.Email).ToListAsync(ct);
        foreach (var (email, displayName, role) in SampleUsers.Where(u => !existing.Contains(u.Email)))
            db.AppUsers.Add(new AppUser { Email = email, DisplayName = displayName, Role = role, IsActive = true });
        await db.SaveChangesAsync(ct);
    }

    public static async Task SeedAsync(ApplicationDbContext db, IGeocodingService? geocoding = null, CancellationToken ct = default)
    {
        await ClearAsync(db, ct);
        await SeedSampleUsersAsync(db, ct);

        // ---- Disaster Responses ----------------------------------------------
        var hurricane = new DisasterResponse
        {
            Name = "Hurricane Test",
            DrNumber = 123,
            FiscalYear = 2026,
            Status = DisasterResponseStatus.Open,
            FeatureFlags = [new DisasterResponseFeatureFlag { FeatureKey = "NcsFormImport", IsEnabled = true }],
        };
        var wildfire = new DisasterResponse
        {
            Name = "Wildfire Response",
            DrNumber = 456,
            FiscalYear = 2026,
            Status = DisasterResponseStatus.Open,
            FeatureFlags = [new DisasterResponseFeatureFlag { FeatureKey = "NcsFormImport", IsEnabled = false }],
        };
        var winterStorm = new DisasterResponse
        {
            Name = "Winter Storm Relief",
            DrNumber = 789,
            FiscalYear = 2025,
            Status = DisasterResponseStatus.Closed,
        };
        // The DR user sample account can see the lodging requests for Hurricane Test (and nothing else).
        hurricane.Users.Add(new DisasterResponseUser { UserEmail = SampleUsers.Single(u => u.Role == AppRole.DrUser).Email });
        db.DisasterResponses.AddRange(hurricane, wildfire, winterStorm);

        // ---- Hotels -------------------------------------------------------------
        var testInn = new Hotel
        {
            Name = "Test Inn",
            AddressLine1 = "1309 Main St",
            City = "Dallas",
            StateCode = "TX",
            ZipCode = "75202",
            // Approximate coordinates so sample hotels appear on the map and in radius searches without an external geocoding call.
            Latitude = 32.7800m,
            Longitude = -96.7970m,
            ContactName = "Alice Hendricks",
            ContactPhone = "555-010-1000",
            ContactEmail = "alice@testinn.example.com",
            ArePetsAllowed = true,
            DefaultSingleRoomCount = 10,
            DefaultDoubleRoomCount = 5,
            DefaultAdaRoomCount = 2,
            DefaultConferenceRoomCount = 1,
            DefaultPaymentMethod = PaymentMethod.DirectBill,
            DefaultCancellationPolicy = CancellationPolicy.Hours48,
        };
        var lakeside = new Hotel
        {
            Name = "Lakeside Suites",
            AddressLine1 = "500 E 4th St",
            City = "Austin",
            StateCode = "TX",
            ZipCode = "78701",
            Latitude = 30.2650m,
            Longitude = -97.7400m,
            ContactName = "Marcus Webb",
            ContactPhone = "555-010-2000",
            ContactEmail = "marcus@lakesidesuites.example.com",
            ArePetsAllowed = false,
            DefaultSingleRoomCount = 20,
            DefaultDoubleRoomCount = 10,
            DefaultAdaRoomCount = 3,
            DefaultConferenceRoomCount = 2,
            DefaultPaymentMethod = PaymentMethod.CreditCard,
            DefaultCancellationPolicy = CancellationPolicy.Hours72,
        };
        var mountainView = new Hotel
        {
            Name = "Mountain View Lodge",
            AddressLine1 = "1900 Washington Ave",
            City = "Golden",
            StateCode = "CO",
            ZipCode = "80401",
            Latitude = 39.7550m,
            Longitude = -105.2210m,
            ContactName = "Priya Nair",
            ContactPhone = "555-010-3000",
            ContactEmail = "priya@mountainviewlodge.example.com",
            ArePetsAllowed = true,
            DefaultSingleRoomCount = 8,
            DefaultDoubleRoomCount = 4,
            DefaultAdaRoomCount = 1,
            DefaultConferenceRoomCount = 1,
            DefaultPaymentMethod = PaymentMethod.DirectBill,
            DefaultCancellationPolicy = CancellationPolicy.Hours24,
        };
        db.Hotels.AddRange(testInn, lakeside, mountainView);

        // Best-effort geocoding (same as HotelsController does on real saves) so the
        // Hotels map view has pins to show out of the box. A few hotels is cheap on Azure Maps,
        // so there is only a courteous gap between calls.
        if (geocoding is not null)
        {
            foreach (var hotel in new[] { testInn, lakeside, mountainView })
            {
                if (string.IsNullOrWhiteSpace(hotel.AddressLine1)) continue;
                var result = await geocoding.GeocodeAsync(hotel.AddressLine1, hotel.City, hotel.StateCode, hotel.ZipCode, ct);
                // Keep the fixed sample coordinates if the live lookup fails.
                if (result is null) continue;
                hotel.Latitude = result.Latitude;
                hotel.Longitude = result.Longitude;
                await Task.Delay(1100, ct);
            }
        }

        // Lookups survive a reset; make sure they exist so Clients can reference pet types by id.
        await LookupSeeder.EnsureDefaultsAsync(db, ct);
        var dogPetTypeId = (await db.LookupValues.FirstAsync(l => l.Category == LookupCategory.PetType && l.Code == "Dog", ct)).Id;

        // ---- Clients, across every ClientStatus --------------------------------
        var jane = new Client
        {
            DisasterResponse = hurricane,
            FirstName = "Jane",
            LastName = "Smith",
            Status = ClientStatus.CheckedIn,
            CheckInDate = new DateOnly(2026, 11, 1),
            RoomNumber = "204",
            NumberOfPeople = 2,
            NumberOfVehicles = 1,
            NumberOfPets = 1,
            PetTypes = dogPetTypeId.ToString(),
            CurrentLocation = "Test Inn",
            LengthOfStayDays = 14,
            NumberOfRooms = 1,
        };
        var john = new Client
        {
            DisasterResponse = hurricane,
            FirstName = "John",
            LastName = "Doe",
            // Has an assigned room via a Lodging Request but hasn't checked in yet.
            Status = ClientStatus.Assigned,
            NumberOfPeople = 1,
            LengthOfStayDays = 7,
        };
        var mary = new Client
        {
            DisasterResponse = hurricane,
            FirstName = "Mary",
            LastName = "Johnson",
            Status = ClientStatus.CheckedOut,
            CheckInDate = new DateOnly(2026, 10, 1),
            CheckOutDate = new DateOnly(2026, 10, 15),
            NumberOfPeople = 1,
            LengthOfStayDays = 14,
        };
        var robert = new Client
        {
            DisasterResponse = hurricane,
            FirstName = "Robert",
            LastName = "Lee",
            Status = ClientStatus.New,
            NumberOfPeople = 3,
        };
        var patricia = new Client
        {
            DisasterResponse = hurricane,
            FirstName = "Patricia",
            LastName = "Brown",
            Status = ClientStatus.LockedOut,
            LockoutDate = new DateOnly(2026, 11, 2),
            LockoutReason = "No contact for 72 hours",
            NumberOfPeople = 1,
        };
        var carlos = new Client
        {
            DisasterResponse = wildfire,
            FirstName = "Carlos",
            LastName = "Vega",
            Status = ClientStatus.CheckedIn,
            CheckInDate = new DateOnly(2026, 11, 3),
            RoomNumber = "112",
            NeedsAdaRoom = true,
            NumberOfPeople = 1,
            LengthOfStayDays = 10,
        };
        var linda = new Client
        {
            DisasterResponse = winterStorm,
            FirstName = "Linda",
            LastName = "Park",
            Status = ClientStatus.CheckedOut,
            CheckInDate = new DateOnly(2025, 12, 1),
            CheckOutDate = new DateOnly(2025, 12, 20),
            NumberOfPeople = 2,
        };
        db.Clients.AddRange(jane, john, mary, robert, patricia, carlos, linda);

        // ---- Contracts, across every ContractStatus and ContractAvailability ---

        // Active, Executed — original Contract version (0).
        var contract1 = new Contract
        {
            ContractId = 1,
            DisasterResponse = hurricane,
            Hotel = testInn,
            ReservationType = ReservationType.Client,
            StartDate = new DateOnly(2026, 11, 1),
            EndDate = new DateOnly(2026, 11, 30),
            SingleRoomCount = 5,
            DoubleRoomCount = 3,
            AdaRoomCount = 1,
            SingleRoomRate = 89.99m,
            DoubleRoomRate = 109.99m,
            AdaRoomRate = 99.99m,
            CancellationPolicy = CancellationPolicy.Hours48,
            PaymentMethod = PaymentMethod.DirectBill,
            ArePetsAllowed = true,
            DailyTaxRate = 0.08m,
            Status = ContractStatus.Executed,
            EnvelopeId = "env-demo-0001",
            Notes = "Primary hotel contract for Hurricane Test.",
        };

        // Amendments are Contract rows with sequential versions starting at 1.
        var contract1Version1 = new Contract
        {
            ContractId = 1,
            Version = 1,
            ChangeDescription = "Double rooms: 3 to 4; extended stay through December 15.",
            DisasterResponse = hurricane,
            Hotel = testInn,
            ReservationType = contract1.ReservationType,
            StartDate = contract1.StartDate,
            EndDate = new DateOnly(2026, 12, 15),
            SingleRoomCount = contract1.SingleRoomCount,
            DoubleRoomCount = contract1.DoubleRoomCount + 1,
            AdaRoomCount = contract1.AdaRoomCount,
            ConferenceRoomCount = contract1.ConferenceRoomCount,
            SingleRoomRate = contract1.SingleRoomRate,
            DoubleRoomRate = contract1.DoubleRoomRate,
            AdaRoomRate = contract1.AdaRoomRate,
            ConferenceRoomRate = contract1.ConferenceRoomRate,
            CancellationPolicy = contract1.CancellationPolicy,
            PaymentMethod = contract1.PaymentMethod,
            ArePetsAllowed = contract1.ArePetsAllowed,
            DailyTaxRate = contract1.DailyTaxRate,
            Status = ContractStatus.Draft,
            Notes = contract1.Notes,
        };

        // Inactive (future-dated), Sent — paid by card.
        var contract2 = new Contract
        {
            ContractId = 2,
            DisasterResponse = hurricane,
            Hotel = lakeside,
            ReservationType = ReservationType.Ftap,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2027, 1, 15),
            SingleRoomCount = 10,
            DoubleRoomCount = 5,
            SingleRoomRate = 119.00m,
            DoubleRoomRate = 139.00m,
            CancellationPolicy = CancellationPolicy.Hours72,
            PaymentMethod = PaymentMethod.CreditCard,
            CardLastFour = "4242",
            CardFundedAmount = 5000.00m,
            DailyTaxRate = 0.07m,
            Status = ContractStatus.Sent,
            EnvelopeId = "env-demo-0002",
        };

        // Active, Draft — staff reservation, not yet sent for signature.
        var contract3 = new Contract
        {
            ContractId = 3,
            DisasterResponse = wildfire,
            Hotel = mountainView,
            ReservationType = ReservationType.Staff,
            StartDate = new DateOnly(2026, 11, 1),
            EndDate = new DateOnly(2026, 11, 30),
            SingleRoomCount = 4,
            DoubleRoomCount = 2,
            AdaRoomCount = 1,
            SingleRoomRate = 79.00m,
            DoubleRoomRate = 95.00m,
            AdaRoomRate = 85.00m,
            CancellationPolicy = CancellationPolicy.Hours24,
            PaymentMethod = PaymentMethod.DirectBill,
            DailyTaxRate = 0.06m,
            Status = ContractStatus.Draft,
        };

        // Archived (closed DR), Executed — demonstrates historical/closed-out contracts.
        var contract4 = new Contract
        {
            ContractId = 4,
            DisasterResponse = winterStorm,
            Hotel = testInn,
            ReservationType = ReservationType.Oc,
            StartDate = new DateOnly(2025, 12, 1),
            EndDate = new DateOnly(2025, 12, 31),
            SingleRoomCount = 6,
            DoubleRoomCount = 2,
            SingleRoomRate = 85.00m,
            DoubleRoomRate = 105.00m,
            CancellationPolicy = CancellationPolicy.Hours48,
            PaymentMethod = PaymentMethod.DirectBill,
            DailyTaxRate = 0.08m,
            Status = ContractStatus.Executed,
            EnvelopeId = "env-demo-0004",
        };

        // Voided — a distinct, superseded contract for the same Hotel and Disaster Response.
        var contract5 = new Contract
        {
            ContractId = 5,
            DisasterResponse = hurricane,
            Hotel = testInn,
            ReservationType = ReservationType.Client,
            StartDate = new DateOnly(2026, 9, 1),
            EndDate = new DateOnly(2026, 9, 30),
            SingleRoomCount = 2,
            SingleRoomRate = 79.99m,
            CancellationPolicy = CancellationPolicy.Hours48,
            PaymentMethod = PaymentMethod.DirectBill,
            DailyTaxRate = 0.08m,
            Status = ContractStatus.Voided,
            Notes = "Superseded by Contract 1 — hotel requested a rate renegotiation.",
        };

        // Error — e-signature envelope failed.
        var contract6 = new Contract
        {
            ContractId = 6,
            DisasterResponse = wildfire,
            Hotel = lakeside,
            ReservationType = ReservationType.Client,
            StartDate = new DateOnly(2026, 11, 5),
            EndDate = new DateOnly(2026, 12, 5),
            SingleRoomCount = 3,
            SingleRoomRate = 99.00m,
            CancellationPolicy = CancellationPolicy.Hours72,
            PaymentMethod = PaymentMethod.CreditCard,
            CardLastFour = "1881",
            DailyTaxRate = 0.07m,
            Status = ContractStatus.Error,
            ErrorMessage = "PandaDoc envelope creation failed: template not found.",
        };

        // Active, Executed — staff reservation (Staff) with a client Lodging Request attached.
        // Good for testing the Reservation Report and amendments on a staff contract.
        var contract7 = new Contract
        {
            ContractId = 7,
            DisasterResponse = hurricane,
            Hotel = mountainView,
            ReservationType = ReservationType.Staff,
            StartDate = new DateOnly(2026, 11, 5),
            EndDate = new DateOnly(2026, 12, 5),
            SingleRoomCount = 3,
            AdaRoomCount = 1,
            SingleRoomRate = 79.00m,
            AdaRoomRate = 85.00m,
            CancellationPolicy = CancellationPolicy.Hours24,
            PaymentMethod = PaymentMethod.DirectBill,
            DailyTaxRate = 0.06m,
            Status = ContractStatus.Executed,
            EnvelopeId = "env-demo-0007",
            Notes = "Staff lodging for Hurricane Test responders.",
        };

        db.Contracts.AddRange(contract1, contract1Version1, contract2, contract3, contract4, contract5, contract6, contract7);

        // ---- Lodging Requests, across every ActionType -------------------------

        var janeNew = new LodgingRequest
        {
            RequestId = "123-26C-Smith-01",
            DisasterResponse = hurricane,
            Client = jane,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 10, 30),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.Completed,
            Hotel = testInn,
            Contract = contract1,
            NumberSingleRoomsAssigned = 1,
            NumberOfPeople = 2,
            LengthOfStayDays = 14,
        };

        // Extension — adds a Double and is attached to version 2.
        var janeExtension = new LodgingRequest
        {
            RequestId = "123-26C-Smith-01-A1",
            DisasterResponse = hurricane,
            Client = jane,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 10),
            ActionType = LodgingRequestActionType.Extension,
            Status = LodgingRequestStatus.Completed,
            Hotel = testInn,
            Contract = contract1Version1,
            NumberDoubleRoomsAssigned = 1,
            Notes = "Extended stay by 7 days; added 1 Double room for a family member joining.",
        };

        // Cancellation — drops a Single. Triggers amendment 1-A2.
        var janeCancellation = new LodgingRequest
        {
            RequestId = "123-26C-Smith-01-A2",
            DisasterResponse = hurricane,
            Client = jane,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 15),
            ActionType = LodgingRequestActionType.Cancellation,
            Status = LodgingRequestStatus.New,
            Hotel = testInn,
            Contract = contract1,
            NumberSingleRoomsAssigned = 0,
            Notes = "Cancelled 1 Single room — client relocated to family housing.",
        };

        var johnAssigned = new LodgingRequest
        {
            RequestId = "123-26C-Doe-01",
            DisasterResponse = hurricane,
            Client = john,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 2),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.InProgress,
            Hotel = testInn,
            Contract = contract1,
            NumberSingleRoomsAssigned = 1,
            NumberOfPeople = 1,
        };

        var maryCheckOut = new LodgingRequest
        {
            RequestId = "123-26C-Johnson-01",
            DisasterResponse = hurricane,
            Client = mary,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 10, 15),
            ActionType = LodgingRequestActionType.CheckOut,
            Status = LodgingRequestStatus.Completed,
            Hotel = testInn,
            Contract = contract1,
        };

        var patriciaLockOut = new LodgingRequest
        {
            RequestId = "123-26C-Brown-01",
            DisasterResponse = hurricane,
            Client = patricia,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 2),
            ActionType = LodgingRequestActionType.LockOut,
            Status = LodgingRequestStatus.Completed,
            Hotel = testInn,
            Contract = contract1,
            Notes = "Lockout — policy violation (unauthorized guest).",
        };

        var robertModification = new LodgingRequest
        {
            RequestId = "123-26C-Lee-01",
            DisasterResponse = hurricane,
            Client = robert,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 3),
            ActionType = LodgingRequestActionType.Modification,
            Status = LodgingRequestStatus.New,
            Hotel = lakeside,
            Contract = contract2,
            Notes = "Requested a Double room instead of Single — family of 3.",
            NumberOfPeople = 3,
        };

        var robertRoomMove = new LodgingRequest
        {
            RequestId = "123-26C-Lee-02",
            DisasterResponse = hurricane,
            Client = robert,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2026, 11, 4),
            ActionType = LodgingRequestActionType.RoomHotelMove,
            Status = LodgingRequestStatus.New,
            Hotel = testInn,
            Contract = contract1,
            Notes = "Moving from Lakeside Suites to Test Inn — pet policy.",
        };

        var hurricaneStaff = new LodgingRequest
        {
            RequestId = "123-26-0001",
            DisasterResponse = hurricane,
            RequestorEmail = "staffcoord@example.com",
            RequestDate = new DateOnly(2026, 11, 2),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.InProgress,
            Hotel = testInn,
            StaffRequestNumber = "123-0001",
            StaffRoomsNeeded = 2,
            NumberOfPeople = 2,
        };

        // Staff request attached to the staff contract (7). Staff ids are "<DR number>-<NNNN>" (RequestIdGenerator), and the VCN
        // (StaffRequestNumber) is "<DR #>-<NNNN>", shown beside the request id on the Reservation Report (123-26-0002:123-0002).
        var staffContractRequest = new LodgingRequest
        {
            RequestId = "123-26-0002",
            DisasterResponse = hurricane,
            RequestorEmail = "staffcoord@example.com",
            RequestDate = new DateOnly(2026, 11, 4),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.InProgress,
            Hotel = mountainView,
            Contract = contract7,
            StaffRequestNumber = "123-0002",
            StaffRoomsNeeded = 1,
            NumberOfPeople = 1,
        };

        var carlosNew = new LodgingRequest
        {
            RequestId = "456-26C-Vega-01",
            DisasterResponse = wildfire,
            Client = carlos,
            RequestorEmail = "opscoord@example.com",
            RequestDate = new DateOnly(2026, 11, 2),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.Completed,
            Hotel = lakeside,
            Contract = contract6,
            NeedsAdaRoom = true,
            NumberAdaRoomsAssigned = 1,
            NumberOfPeople = 1,
        };

        // Staff request attached to the wildfire staff contract (3): staff id "<DR number>-<NNNN>" and its VCN.
        var wildfireStaffContracted = new LodgingRequest
        {
            RequestId = "456-26-0001",
            DisasterResponse = wildfire,
            RequestorEmail = "opscoord@example.com",
            RequestDate = new DateOnly(2026, 11, 1),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.InProgress,
            Hotel = mountainView,
            Contract = contract3,
            StaffRequestNumber = "456-0001",
            StaffRoomsNeeded = 6,
            StaffAdaRoomsNeeded = 1,
            NumberOfPeople = 7,
        };

        // Pending/new — not yet sourced to a hotel, feeds the Home "New Lodging Requests" KPI.
        var wildfireStaffNew = new LodgingRequest
        {
            RequestId = "456-26-0002",
            DisasterResponse = wildfire,
            RequestorEmail = "opscoord@example.com",
            RequestDate = new DateOnly(2026, 11, 4),
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.New,
            StaffRequestNumber = "456-0002",
            StaffRoomsNeeded = 3,
            StaffAdaRoomsNeeded = 1,
            NumberOfPeople = 3,
        };

        var lindaCheckOut = new LodgingRequest
        {
            RequestId = "789-25C-Park-01",
            DisasterResponse = winterStorm,
            Client = linda,
            RequestorEmail = "jane@example.com",
            RequestDate = new DateOnly(2025, 11, 25),
            ActionType = LodgingRequestActionType.CheckOut,
            Status = LodgingRequestStatus.Completed,
            Hotel = testInn,
            Contract = contract4,
            NumberOfPeople = 2,
        };

        var lodgingRequests = new[]
        {
            janeNew, janeExtension, janeCancellation, johnAssigned, maryCheckOut,
            patriciaLockOut, robertModification, robertRoomMove, hurricaneStaff, staffContractRequest,
            carlosNew, wildfireStaffContracted, wildfireStaffNew, lindaCheckOut,
        };
        // Same derived rule as Controller.Update / LodgingRequestService — seeding
        // bypasses both, so it has to be applied here too for the data to be consistent.
        foreach (var request in lodgingRequests) request.IncludeOnReservationReport = request.Status == LodgingRequestStatus.New;
        db.LodgingRequests.AddRange(lodgingRequests);

        // ---- Contract Links (ported from the legacy ContractDetailsScreen) -----
        db.ContractLinks.AddRange(
            new ContractLink { Contract = contract1, Name = "Hotel contract negotiation email", Url = "https://mail.example.com/thread/12345" },
            new ContractLink { Contract = contract1, Name = "Test Inn rate sheet", Url = "https://testinn.example.com/rates/2026" });

        db.ImportLog.AddRange(SampleImportLog(hurricane, wildfire, winterStorm, DateTime.UtcNow));

        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Sample Import Log entries covering every outcome, tied to the seeded Disaster Responses (Hurricane is open with import
    /// on, Wildfire is open with import off, Winter Storm is closed) so the Import Log screen has something to show.
    /// </summary>
    public static List<ImportLogEntry> SampleImportLog(DisasterResponse hurricane, DisasterResponse wildfire, DisasterResponse winterStorm, DateTime nowUtc)
    {
        const string sender = "staff.services@example.org";
        var count = 0;

        ImportLogEntry Entry(string subject, ImportOutcome outcome, string message, DisasterResponse? dr = null, string? requestId = null)
        {
            count++;
            var processed = nowUtc.AddMinutes(-35 * count);
            return new ImportLogEntry
            {
                MessageId = $"<seed-import-{count}@example.org>",
                Subject = subject,
                FromAddress = sender,
                ReceivedAtUtc = processed.AddMinutes(-3),
                ProcessedAtUtc = processed,
                Outcome = outcome,
                Message = message,
                DisasterResponseId = dr?.Id,
                RequestId = requestId,
            };
        }

        return
        [
            Entry("123-2026 Request 123-0001 - Example", ImportOutcome.Imported,
                "Created request 123-26-0001 for 123-0001 (4 staff, 0 ADA rooms).", hurricane, "123-26-0001"),
            Entry("123-2026 Request 123-0002 - Sample", ImportOutcome.Imported,
                "Created request 123-26-0002 for 123-0002 (3 staff, 2 ADA rooms).", hurricane, "123-26-0002"),
            Entry("123-2026 Request 123-0001 - Example", ImportOutcome.Duplicate,
                "Request 123-0001 was already imported as 123-26-0001.", hurricane, "123-26-0001"),
            Entry("123-2026 Cancellation 123-0004 - Example", ImportOutcome.OriginalNotFound,
                "Cancellation 123-0004 refers to request 123-0099, which was not found in Disaster Response 123-26.", hurricane),
            Entry("123-2026 Modification 123-0005 - Example", ImportOutcome.Rejected,
                "Modification 123-0005 does not extend any room (no new end date is later than the original), so it needs to be handled manually.", hurricane),
            Entry("123-2026 Request 123-0006 - Example", ImportOutcome.Rejected,
                "Request 123-0006 asks for no beds (Beds Requested and ADA Beds Requested are both blank or zero).", hurricane),
            Entry("456-2026 Request 456-0003 - Example", ImportOutcome.ImportNotEnabled,
                "Disaster Response 456-2026 (Wildfire Response) was found but Import Lodging Requests is not enabled for it.", wildfire),
            Entry("789-2025 Request 789-0001 - Example", ImportOutcome.DrNotOpen,
                "Disaster Response 789-2025 (Winter Storm Relief) was found but it is not Open.", winterStorm),
            Entry("999-2026 Request 999-0001 - Nobody", ImportOutcome.DrNotFound,
                "No Disaster Response matches 999-2026."),
            Entry("Lunch on Friday?", ImportOutcome.Ignored,
                "The subject is not a staff lodging request (expected \"<DR>-<year> Request|Modification|Cancellation <number> - <last name>\")."),
        ];
    }

    /// <summary>
    /// Fiscal year runs July 1 – June 30 and is named for the year it ends
    /// (July 2026 – June 2027 is FY 2027).
    /// </summary>
    public static int CurrentFiscalYear(DateOnly today) => today.Month >= 7 ? today.Year + 1 : today.Year;

    /// <summary>
    /// Training data: adds <paramref name="count"/> empty Disaster Responses numbered
    /// 99#-{FY} (991-27, 992-27, ...). Like SeedAsync it clears the feature tables first,
    /// so the database ends up holding only the training DRs. Returns how many were created.
    /// </summary>
    public static async Task<int> SeedTrainingAsync(ApplicationDbContext db, int count, DateOnly today, CancellationToken ct = default)
    {
        await ClearAsync(db, ct);

        // Lookups survive a reset; make sure every built-in one (pet types, states and territories, ...) exists.
        await LookupSeeder.EnsureDefaultsAsync(db, ct);

        var fiscalYear = CurrentFiscalYear(today);
        var created = 0;
        for (var sequence = 1; sequence <= count; sequence++)
        {
            var drNumber = int.Parse($"99{sequence}");

            db.DisasterResponses.Add(new DisasterResponse
            {
                Name = $"Training Disaster Response {sequence}",
                DrNumber = drNumber,
                FiscalYear = fiscalYear,
                Status = DisasterResponseStatus.Open,
            });
            created++;
        }

        await db.SaveChangesAsync(ct);
        return created;
    }

    private static async Task ClearAsync(ApplicationDbContext db, CancellationToken ct)
    {
        // FK-dependency order: children before parents.
        db.ContractAmendments.RemoveRange(await db.ContractAmendments.ToListAsync(ct));
        db.ContractDocuments.RemoveRange(await db.ContractDocuments.ToListAsync(ct));
        db.ContractLinks.RemoveRange(await db.ContractLinks.ToListAsync(ct));
        db.LodgingRequests.RemoveRange(await db.LodgingRequests.ToListAsync(ct));
        db.Contracts.RemoveRange(await db.Contracts.ToListAsync(ct));
        db.Clients.RemoveRange(await db.Clients.ToListAsync(ct));
        db.DisasterResponseFeatureFlags.RemoveRange(await db.DisasterResponseFeatureFlags.ToListAsync(ct));
        db.DisasterResponses.RemoveRange(await db.DisasterResponses.ToListAsync(ct));
        db.Hotels.RemoveRange(await db.Hotels.ToListAsync(ct));
        db.AuditLog.RemoveRange(await db.AuditLog.ToListAsync(ct));
        db.ImportLog.RemoveRange(await db.ImportLog.ToListAsync(ct));
        await db.SaveChangesAsync(ct);
    }
}
