using FluentValidation;
using LodgingOps.Application.Dtos;

namespace LodgingOps.Application.Validation;

/// <summary>
/// Rules for saving a Client. Rules run in order and the first failure is the message returned, as the hand-written check did.
/// <paramref name="hasAssignedRooms"/> is whether a Lodging Request has already assigned this Client a room.
/// </summary>
public class UpsertClientValidator : AbstractValidator<UpsertClientDto>
{
    public UpsertClientValidator(bool hasAssignedRooms)
    {
        ClassLevelCascadeMode = CascadeMode.Stop;

        RuleFor(c => c).Must(c => !string.IsNullOrWhiteSpace(c.FirstName) && !string.IsNullOrWhiteSpace(c.LastName))
            .WithMessage("First name and last name are required.");
        RuleFor(c => c.DisasterResponseId).GreaterThan(0).WithMessage("A Disaster Response must be selected.");
        RuleFor(c => c.NumberOfPeople).GreaterThan(0).WithMessage("Number of people must be greater than zero.");
        RuleFor(c => c.NumberOfRooms).GreaterThan(0).WithMessage("Number of rooms must be greater than zero.");
        RuleFor(c => c).Must(c => !(c.NeedsAdaRoom && IsBlankNote(c.Notes)))
            .WithMessage("A note is required when the Client needs an ADA room.");
        RuleFor(c => c).Must(c => !(c.CheckOutDate is not null && c.CheckInDate is null))
            .WithMessage("Check-out date cannot be set without a check-in date.");
        RuleFor(c => c).Must(c => !(c.LockoutDate is not null && c.CheckInDate is null))
            .WithMessage("Lockout date cannot be set without a check-in date.");
        // Ports legacy ValidateClient: a check-in date requires at least one Lodging Request hotel room already assigned to this client.
        RuleFor(c => c).Must(c => !(c.CheckInDate is not null && !hasAssignedRooms))
            .WithMessage("Check-in date requires at least one room to be assigned via a Lodging Request first.");
    }

    /// <summary>Notes are stored as HTML from the rich-text editor, so strip tags/entities before checking for content.</summary>
    private static bool IsBlankNote(string? notes) =>
        string.IsNullOrWhiteSpace(System.Net.WebUtility.HtmlDecode(System.Text.RegularExpressions.Regex.Replace(notes ?? string.Empty, "<[^>]*>", string.Empty)).Replace(' ', ' '));
}
