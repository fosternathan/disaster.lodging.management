using FluentValidation;
using LodgingOps.Application.Dtos;

namespace LodgingOps.Application.Validation;

/// <summary>Rules for saving a Contract that need only the DTO (lookups and taxes are checked against the database by the controller).</summary>
public class UpsertContractValidator : AbstractValidator<UpsertContractDto>
{
    public UpsertContractValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;

        RuleFor(c => c.DisasterResponseId).GreaterThan(0).WithMessage("A Disaster Response must be selected.");
        RuleFor(c => c).Must(c => c.EndDate >= c.StartDate).WithMessage("End date cannot be before start date.");
        RuleFor(c => c.DonatedRoomsCount).GreaterThanOrEqualTo(0).WithMessage("Donated Rooms Count cannot be negative.");
        RuleFor(c => c).Must(c => !(c.ConfirmationNumber?.Trim().Length > 255)).WithMessage("Confirmation Number cannot be longer than 255 characters.");
        RuleFor(c => c).Must(c => !(c.DirectBillPoNumber?.Trim().Length > 255)).WithMessage("PO # / Details cannot be longer than 255 characters.");
        RuleFor(c => c).Must(c => c.SingleRoomCount > 0 || c.DoubleRoomCount > 0 || c.AdaRoomCount > 0 || c.ConferenceRoomCount > 0)
            .WithMessage("At least one room type must have a count greater than zero.");

        // Ports legacy ValidateContractHotel: a room type with a count needs a real rate.
        RuleFor(c => c).Must(c => !(c.SingleRoomCount > 0 && c.SingleRoomRate <= 0)).WithMessage("Single Room Rate is required when Single Room Count is greater than zero.");
        RuleFor(c => c).Must(c => !(c.DoubleRoomCount > 0 && c.DoubleRoomRate <= 0)).WithMessage("Double Room Rate is required when Double Room Count is greater than zero.");
        RuleFor(c => c).Must(c => !(c.AdaRoomCount > 0 && c.AdaRoomRate <= 0)).WithMessage("ADA Room Rate is required when ADA Room Count is greater than zero.");
        RuleFor(c => c).Must(c => !(c.ConferenceRoomCount > 0 && c.ConferenceRoomRate <= 0)).WithMessage("Conference Room Rate is required when Conference Room Count is greater than zero.");
    }
}
