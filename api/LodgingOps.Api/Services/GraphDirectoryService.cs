using System.Net.Http.Headers;
using System.Text.Json;
using Azure.Core;
using Azure.Identity;
using LodgingOps.Application.Abstractions;

namespace LodgingOps.Api.Services;

/// <summary>
/// Lists tenant users through Microsoft Graph, signing in as the API's own Azure identity (the same way the mailbox import does).
/// That identity needs the User.Read.All and GroupMember.Read.All application permissions.
/// </summary>
public class GraphDirectoryService(HttpClient http, TokenCredential? credential = null) : IDirectoryService
{
    private const string Select = "$select=displayName,mail,userPrincipalName,accountEnabled&$top=999";
    // Shared so its token cache outlives the per-request instances of this typed client.
    private static readonly Lazy<TokenCredential> DefaultCredential = new(() => new DefaultAzureCredential());
    private readonly TokenCredential _credential = credential ?? DefaultCredential.Value;

    public async Task<IReadOnlyList<DirectoryUser>> GetUsersAsync(IReadOnlyList<string> groupIds, CancellationToken ct = default)
    {
        var token = await _credential.GetTokenAsync(new TokenRequestContext(["https://graph.microsoft.com/.default"]), ct);
        var urls = groupIds.Count == 0
            ? new[] { $"https://graph.microsoft.com/v1.0/users?{Select}&$filter=accountEnabled eq true" }
            : groupIds.Select(id => $"https://graph.microsoft.com/v1.0/groups/{Uri.EscapeDataString(id)}/transitiveMembers/microsoft.graph.user?{Select}").ToArray();

        var pages = new List<string>();
        foreach (var start in urls)
        {
            for (string? url = start; url is not null;)
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, url);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
                using var response = await http.SendAsync(request, ct);
                response.EnsureSuccessStatusCode();
                var json = await response.Content.ReadAsStringAsync(ct);
                pages.Add(json);
                url = NextLink(json);
            }
        }
        return Parse(pages);
    }

    private static string? NextLink(string json)
    {
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.TryGetProperty("@odata.nextLink", out var n) ? n.GetString() : null;
    }

    /// <summary>Turns Graph "value" pages into one list: disabled accounts and users without an email are skipped, duplicates removed, sorted by name.</summary>
    public static IReadOnlyList<DirectoryUser> Parse(IEnumerable<string> pages)
    {
        var byEmail = new Dictionary<string, DirectoryUser>(StringComparer.OrdinalIgnoreCase);
        foreach (var page in pages)
        {
            using var doc = JsonDocument.Parse(page);
            if (!doc.RootElement.TryGetProperty("value", out var values)) continue;
            foreach (var u in values.EnumerateArray())
            {
                string? Get(string name) => u.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
                // Group membership queries cannot filter on this server-side, so it is checked here for both kinds of query.
                if (u.TryGetProperty("accountEnabled", out var enabled) && enabled.ValueKind == JsonValueKind.False) continue;
                var email = Get("mail") ?? Get("userPrincipalName");
                if (string.IsNullOrWhiteSpace(email)) continue;
                var name = Get("displayName");
                byEmail.TryAdd(email.Trim(), new DirectoryUser(string.IsNullOrWhiteSpace(name) ? email.Trim() : name.Trim(), email.Trim()));
            }
        }
        return byEmail.Values.OrderBy(u => u.DisplayName, StringComparer.OrdinalIgnoreCase).ToList();
    }
}

/// <summary>Used when Entra sign-in is not configured: there is no tenant to read, so Requestors are typed in.</summary>
public class NoDirectoryService : IDirectoryService
{
    public Task<IReadOnlyList<DirectoryUser>> GetUsersAsync(IReadOnlyList<string> groupIds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<DirectoryUser>>([]);
}
