namespace LodgingOps.Application.Dtos;

/// <summary>The signed-in user's welcome message as HTML; empty when there is none. The browser sanitizes it before display.</summary>
public record WelcomeMessageDto(string Message);
