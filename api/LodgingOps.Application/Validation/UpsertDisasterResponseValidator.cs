using FluentValidation;
using LodgingOps.Application.Dtos;

namespace LodgingOps.Application.Validation;

public class UpsertDisasterResponseValidator : AbstractValidator<UpsertDisasterResponseDto>
{
    public UpsertDisasterResponseValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;

        RuleFor(d => d.Name).Must(name => !string.IsNullOrWhiteSpace(name)).WithMessage("Name is required.");
        RuleFor(d => d.DrNumber).GreaterThan(0).WithMessage("DR Number is required.");
        RuleFor(d => d.FiscalYear).GreaterThan(0).WithMessage("Fiscal Year is required.");
    }
}
