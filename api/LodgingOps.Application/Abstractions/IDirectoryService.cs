namespace LodgingOps.Application.Abstractions;

/// <summary>A person in the Entra ID tenant who can be chosen as the Requestor of a lodging request.</summary>
public record DirectoryUser(string DisplayName, string Email);

/// <summary>Reads people from the Entra ID tenant (Microsoft Graph).</summary>
public interface IDirectoryService
{
    /// <summary>Tenant users, limited to the members of <paramref name="groupIds"/> when any are given. Sorted by name, one per email.</summary>
    Task<IReadOnlyList<DirectoryUser>> GetUsersAsync(IReadOnlyList<string> groupIds, CancellationToken ct = default);
}
