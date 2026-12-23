using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Services;

namespace LodgingOps.Tests;

public class RequestIdGeneratorTests
{
    [Fact]
    public async Task Client_ids_increment_the_maximum_numeric_suffix()
    {
        await using var db = TestDbContextFactory.Create();
        db.LodgingRequests.AddRange(
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26C-Jones-02", ClientId = 5 },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26C-Jones-09", ClientId = 6 },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26C-Jones-invalid", ClientId = 7 },
            new LodgingRequest { DisasterResponseId = 2, RequestId = "123-26C-Jones-99", ClientId = 8 });
        await db.SaveChangesAsync();

        var id = await new RequestIdGenerator(db).GenerateClientRequestIdAsync(1, "123-26", "Jones", default);

        Assert.Equal("123-26C-Jones-10", id);
    }

    [Fact]
    public async Task Staff_ids_increment_only_staff_requests_for_the_same_response()
    {
        await using var db = TestDbContextFactory.Create();
        db.LodgingRequests.AddRange(
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0002" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0011" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0999", ClientId = 4 });
        await db.SaveChangesAsync();

        var id = await new RequestIdGenerator(db).GenerateStaffRequestIdAsync(1, "123-26", default);

        Assert.Equal("123-26-0012", id);
    }

    [Fact]
    public async Task Amendment_request_ids_are_numbered_per_original_request()
    {
        await using var db = TestDbContextFactory.Create();
        db.LodgingRequests.AddRange(
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0001" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0001-A1" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26C-Jones-01-A4", ClientId = 3 },
            new LodgingRequest { DisasterResponseId = 2, RequestId = "123-26-0001-A9" });
        await db.SaveChangesAsync();
        var generator = new RequestIdGenerator(db);

        // Another original's amendments, and another response's, do not move the number on.
        Assert.Equal("123-26-0001-A2", await generator.GenerateAmendmentRequestIdAsync(1, "123-26-0001", default));
        Assert.Equal("123-26-0001-A2", await generator.GenerateAmendmentRequestIdAsync(1, "123-26-0001-A1", default));
        Assert.Equal("123-26C-Jones-01-A5", await generator.GenerateAmendmentRequestIdAsync(1, "123-26C-Jones-01", default));
        Assert.Equal("123-26-0002-A1", await generator.GenerateAmendmentRequestIdAsync(1, "123-26-0002", default));
    }

    [Fact]
    public async Task A_request_id_ending_in_a_huge_A_number_is_ignored_instead_of_breaking_amendments()
    {
        await using var db = TestDbContextFactory.Create();
        // Request Ids are user-editable: this one must not overflow int.Parse and block every later amendment of the request.
        db.LodgingRequests.AddRange(
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0001" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0001-A99999999999999" },
            new LodgingRequest { DisasterResponseId = 1, RequestId = "123-26-0001-A2" });
        await db.SaveChangesAsync();

        Assert.Equal("123-26-0001-A3", await new RequestIdGenerator(db).GenerateAmendmentRequestIdAsync(1, "123-26-0001", default));
    }

    [Fact]
    public async Task Amendment_request_ids_start_at_A1_and_never_stack_suffixes()
    {
        await using var db = TestDbContextFactory.Create();
        var generator = new RequestIdGenerator(db);

        Assert.Equal("123-26-0001-A1", await generator.GenerateAmendmentRequestIdAsync(1, "123-26-0001", default));
        Assert.Equal("123-26-0001-A1", await generator.GenerateAmendmentRequestIdAsync(1, "123-26-0001-A7", default));
    }

    [Fact]
    public async Task Amendment_ids_start_at_one_and_increase_by_sequence()
    {
        await using var db = TestDbContextFactory.Create();
        db.ContractAmendments.AddRange(
            new ContractAmendment { ContractId = 42, Sequence = 1 },
            new ContractAmendment { ContractId = 42, Sequence = 3 },
            new ContractAmendment { ContractId = 41, Sequence = 9 });
        await db.SaveChangesAsync();

        var result = await new RequestIdGenerator(db).GenerateNextAmendmentIdAsync(42, 7, default);

        Assert.Equal(4, result.Sequence);
        Assert.Equal("7-A4", result.AmendmentId);
    }
}
