using LodgingOps.Application.Dtos;
using LodgingOps.Application.Validation;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;

namespace LodgingOps.Tests;

public class ValidatorAndLookupConstantTests
{
    // The status and type "enums" are string constants on purpose: admins can add lookup values the code has never heard of. What must hold
    // is that every constant the code refers to is a seeded lookup, or a new record could carry a value no list offers.
    [Theory]
    [InlineData(typeof(LodgingRequestStatus), LookupCategory.LodgingRequestStatus)]
    [InlineData(typeof(LodgingRequestActionType), LookupCategory.RequestType)]
    [InlineData(typeof(CancellationPolicy), LookupCategory.CancellationPolicy)]
    [InlineData(typeof(PaymentMethod), LookupCategory.PaymentMethod)]
    [InlineData(typeof(ReservationType), LookupCategory.ReservationType)]
    public void Every_built_in_constant_is_a_seeded_lookup_value(Type constants, LookupCategory category)
    {
        var seeded = LookupDefaults.All.Where(d => d.Category == category).Select(d => d.Code).ToHashSet();
        var named = constants.GetFields().Where(f => f.IsLiteral && f.FieldType == typeof(string)).Select(f => (string)f.GetRawConstantValue()!);

        Assert.All(named, code => Assert.Contains(code, seeded));
    }

    [Fact]
    public void The_client_rules_report_the_first_problem_only_and_honour_the_room_assignment()
    {
        var valid = new UpsertClientDto(1, "Alex", "Smith", null, null, null, null, null, null, 1, 0, 0, null, null, null, null, false, 1, 1);

        Assert.True(new UpsertClientValidator(false).Validate(valid).IsValid);
        var blank = new UpsertClientValidator(false).Validate(valid with { FirstName = " ", NumberOfPeople = 0 });
        Assert.Equal(["First name and last name are required."], blank.Errors.Select(e => e.ErrorMessage));
        Assert.False(new UpsertClientValidator(false).Validate(valid with { CheckInDate = new DateOnly(2026, 1, 1) }).IsValid);
        Assert.True(new UpsertClientValidator(true).Validate(valid with { CheckInDate = new DateOnly(2026, 1, 1) }).IsValid);
        Assert.False(new UpsertClientValidator(false).Validate(valid with { NeedsAdaRoom = true, Notes = "<p>&nbsp;</p>" }).IsValid);
    }

    [Fact]
    public void The_disaster_response_rules_name_the_missing_field()
    {
        var validator = new UpsertDisasterResponseValidator();

        Assert.True(validator.Validate(new UpsertDisasterResponseDto("Hurricane", 123, 2026, DisasterResponseStatus.Open)).IsValid);
        Assert.Equal("DR Number is required.", validator.Validate(new UpsertDisasterResponseDto("Hurricane", 0, 2026, DisasterResponseStatus.Open)).Errors[0].ErrorMessage);
    }
}
