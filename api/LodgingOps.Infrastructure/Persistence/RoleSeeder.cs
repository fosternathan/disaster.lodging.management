using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Persistence;

/// <summary>
/// Creates the four built-in roles with the access they had before roles were editable. Idempotent: a role that already exists is
/// left exactly as it is, so anything an administrator changed is kept.
/// </summary>
public static class RoleSeeder
{
    private const string FullAccessDescription = "View everything, and create, edit and delete Clients, Hotels, Contracts and Lodging Requests.";

    /// <summary>The built-in roles: name, description and the access each screen gets (screens not listed get None).</summary>
    public static IReadOnlyList<(string Name, string Description, IReadOnlyDictionary<string, string> Access)> BuiltInDefinitions()
    {
        var admin = Screens.All.ToDictionary(s => s.Key, _ => AccessLevels.Edit);
        var fullAccess = new Dictionary<string, string>
        {
            ["home"] = AccessLevels.View,
            ["contracts"] = AccessLevels.Edit,
            ["hotels"] = AccessLevels.Edit,
            ["clients"] = AccessLevels.Edit,
            ["lodging-requests"] = AccessLevels.Edit,
            ["reports"] = AccessLevels.View,
            ["lookups"] = AccessLevels.View,
            ["import-log"] = AccessLevels.View,
        };
        var viewer = new Dictionary<string, string>
        {
            ["home"] = AccessLevels.View,
            ["contracts"] = AccessLevels.View,
            ["hotels"] = AccessLevels.View,
            ["clients"] = AccessLevels.View,
            ["lodging-requests"] = AccessLevels.View,
            ["reports"] = AccessLevels.View,
            ["lookups"] = AccessLevels.View,
            ["import-log"] = AccessLevels.View,
        };
        var drUser = new Dictionary<string, string>
        {
            ["dr-requests"] = AccessLevels.Edit,
            ["import-log"] = AccessLevels.View,
        };

        return
        [
            (BuiltInRoles.Admin, "Everything, including managing Users and Roles, Settings and the Logs. Cannot be changed or deleted.", admin),
            (BuiltInRoles.FullAccess, FullAccessDescription, fullAccess),
            (BuiltInRoles.Viewer, "View operational data (Clients, Hotels, Contracts, Lodging Requests, Reports, Lookups and the Import Logs). No create, edit or delete.", viewer),
            (BuiltInRoles.DrUser, "Submit lodging requests and see their status for the Disaster Responses they are assigned to. Nothing else.", drUser),
        ];
    }

    /// <summary>Adds any built-in role that is missing. Returns how many were added.</summary>
    public static async Task<int> EnsureBuiltInAsync(ApplicationDbContext db, CancellationToken ct = default)
    {
        var existing = await db.RoleDefinitions.Select(r => r.Name).ToListAsync(ct);
        var added = 0;
        foreach (var (name, description, access) in BuiltInDefinitions().Where(d => !existing.Contains(d.Name)))
        {
            var role = new RoleDefinition { Name = name, Description = description, IsBuiltIn = true };
            foreach (var screen in Screens.All)
                role.ScreenAccess.Add(new RoleScreenAccess
                {
                    ScreenKey = screen.Key,
                    Access = access.TryGetValue(screen.Key, out var level) ? level : AccessLevels.None,
                });
            db.RoleDefinitions.Add(role);
            added++;
        }

        if (added > 0) await db.SaveChangesAsync(ct);
        return added;
    }
}
