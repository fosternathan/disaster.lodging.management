using LodgingOps.Api.Services;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using Microsoft.AspNetCore.Http;

namespace LodgingOps.Tests;

public class AuditingTests
{
    [Fact]
    public async Task Saving_stamps_created_and_modified_by_the_current_user()
    {
        await using var db = TestDbContextFactory.Create();

        var hotel = Seed.Hotel(db);

        Assert.Equal("unit-test", hotel.CreatedBy);
        Assert.Equal("unit-test", hotel.ModifiedBy);
        Assert.NotEqual(default, hotel.CreatedAtUtc);
    }

    [Fact]
    public async Task Adds_and_field_changes_are_written_to_the_audit_log()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db, "Old Name");

        hotel.Name = "New Name";
        await db.SaveChangesAsync();

        var entries = db.AuditLog.Where(a => a.EntityName == nameof(Hotel) && a.EntityId == hotel.Id && a.FieldName == nameof(Hotel.Name)).ToList();
        Assert.Contains(entries, e => e.ChangeType == "Added" && e.NewValue == "Old Name");
        Assert.Contains(entries, e => e.ChangeType == "Modified" && e.OldValue == "Old Name" && e.NewValue == "New Name" && e.ChangedBy == "unit-test");
        Assert.DoesNotContain(db.AuditLog, e => e.FieldName == nameof(Hotel.ModifiedBy));
    }

    [Fact]
    public async Task Deletes_are_audited_with_old_values()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db, "Gone");

        db.Hotels.Remove(hotel);
        await db.SaveChangesAsync();

        Assert.Contains(db.AuditLog, e => e.ChangeType == "Deleted" && e.FieldName == nameof(Hotel.Name) && e.OldValue == "Gone");
    }
}

public class MappingTests
{
    private static Contract ContractRunning(DateOnly start, DateOnly end, DisasterResponseStatus drStatus = DisasterResponseStatus.Open) => new()
    {
        StartDate = start,
        EndDate = end,
        DisasterResponse = new DisasterResponse { Name = "DR", DrNumber = 1, FiscalYear = 2026, Status = drStatus },
    };

    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    [Fact]
    public void Contract_is_active_while_today_is_within_its_dates()
    {
        Assert.Equal(ContractAvailability.Active, ContractRunning(Today.AddDays(-1), Today.AddDays(1)).ToDto().Availability);
    }

    [Fact]
    public void Contract_is_inactive_outside_its_dates()
    {
        Assert.Equal(ContractAvailability.Inactive, ContractRunning(Today.AddDays(1), Today.AddDays(5)).ToDto().Availability);
        Assert.Equal(ContractAvailability.Inactive, ContractRunning(Today.AddDays(-9), Today.AddDays(-1)).ToDto().Availability);
    }

    [Fact]
    public void Contract_under_a_closed_disaster_response_is_archived_regardless_of_dates()
    {
        Assert.Equal(ContractAvailability.Archived, ContractRunning(Today.AddDays(-1), Today.AddDays(1), DisasterResponseStatus.Closed).ToDto().Availability);
    }

    [Fact]
    public void Original_request_is_the_earliest_New_request_even_if_another_is_older()
    {
        var contract = ContractRunning(Today, Today);
        contract.LodgingRequests =
        [
            new LodgingRequest { Id = 1, RequestId = "1-26-0001", ActionType = LodgingRequestActionType.CheckOut, RequestDate = new DateOnly(2026, 1, 1) },
            new LodgingRequest { Id = 2, RequestId = "1-26-0002", ActionType = LodgingRequestActionType.New, RequestDate = new DateOnly(2026, 2, 1) },
            new LodgingRequest { Id = 3, RequestId = "1-26-0003", ActionType = LodgingRequestActionType.Extension, RequestDate = new DateOnly(2026, 3, 1) },
        ];

        var dto = contract.ToDto();

        Assert.Equal("1-26-0002", dto.OriginalRequestId);
        Assert.Equal("1-26-0003", dto.VersionRequestId);
        Assert.Equal(3, dto.LodgingRequestCount);
    }

    [Fact]
    public void Related_disaster_response_name_is_dro_number_and_name()
    {
        var client = new Client
        {
            FirstName = "A",
            LastName = "B",
            DisasterResponse = new DisasterResponse { Name = "Winter Storm", DrNumber = 789, FiscalYear = 2025 },
        };

        Assert.Equal("789-25 — Winter Storm", client.ToDto().DisasterResponseName);
    }
}

