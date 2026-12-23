using LodgingOps.Application.Import;

namespace LodgingOps.Tests;

public class StaffRequestSubjectTests
{
    [Theory]
    [InlineData("570-2027 Request 570-0335 - Wilshire", StaffRequestEmailType.Request, "570-0335")]
    [InlineData("570-2027 Modification 570-0336 - Wilshire", StaffRequestEmailType.Modification, "570-0336")]
    [InlineData("570-2027 Cancellation 570-0347 - Wilshire", StaffRequestEmailType.Cancellation, "570-0347")]
    public void Parses_the_three_subject_types(string subject, StaffRequestEmailType type, string number)
    {
        Assert.True(StaffRequestSubject.TryParse(subject, out var parsed));

        Assert.Equal(570, parsed!.DrNumber);
        Assert.Equal(2027, parsed.FiscalYear);
        Assert.Equal(type, parsed.Type);
        Assert.Equal(number, parsed.RequestNumber);
        Assert.Equal("Wilshire", parsed.LastName);
    }

    [Theory]
    [InlineData("RE: 570-2027 Request 570-0335 - Wilshire")]
    [InlineData("FW: Re: 570-2027 request 570-0335 - Wilshire")]
    [InlineData("  570-2027   REQUEST   570-0335   -   Wilshire  ")]
    public void Ignores_reply_prefixes_case_and_extra_spacing(string subject)
    {
        Assert.True(StaffRequestSubject.TryParse(subject, out var parsed));
        Assert.Equal(StaffRequestEmailType.Request, parsed!.Type);
        Assert.Equal("Wilshire", parsed.LastName);
    }

    [Fact]
    public void Keeps_a_multi_word_or_hyphenated_last_name()
    {
        Assert.True(StaffRequestSubject.TryParse("570-2027 Request 570-0335 - Van Der Berg-Smith", out var parsed));
        Assert.Equal("Van Der Berg-Smith", parsed!.LastName);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Lunch on Friday?")]
    [InlineData("570-2027 Extension 570-0335 - Wilshire")]   // unknown type
    [InlineData("570-27 Request 570-0335 - Wilshire")]       // two-digit year
    [InlineData("570-2027 Request 570-0335 -")]              // no last name
    [InlineData("570-2027 Request 570-0335 Wilshire")]       // missing separator
    public void Returns_false_for_anything_else(string? subject)
    {
        Assert.False(StaffRequestSubject.TryParse(subject, out var parsed));
        Assert.Null(parsed);
    }

    [Theory]
    [InlineData("99999999999999-2027 Request 570-0335 - Wilshire")]   // DR number too big for an int
    [InlineData("570-2027 Request 99999999999-0335 - Wilshire")]      // request number too big for an int
    [InlineData("570-2027 Request 570-99999999999 - Wilshire")]
    public void Numbers_too_long_for_an_int_are_not_a_staff_request_and_never_throw(string subject)
    {
        Assert.False(StaffRequestSubject.TryParse(subject, out var parsed));
        Assert.Null(parsed);
    }

    [Fact]
    public void A_subject_far_longer_than_any_real_one_is_not_looked_at()
    {
        var subject = "570-2027 Request 570-0335 - " + new string('x', 5000);

        Assert.False(StaffRequestSubject.TryParse(subject, out _));
    }
}
