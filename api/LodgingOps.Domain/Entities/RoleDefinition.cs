using LodgingOps.Domain.Common;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// A role people can be given, with what it may do on each screen. The four built-in roles (Admin, FullAccess, Viewer, DrUser) are
/// seeded here; administrators can add more. Administrator is protected: it cannot be changed or deleted.
/// </summary>
public class RoleDefinition : AuditableEntity
{
    /// <summary>Unique, human-readable name. The built-in roles keep their names, which the code refers to.</summary>
    public string Name { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    /// <summary>True for the four roles the app ships with. Their names cannot change, and Administrator cannot be deleted.</summary>
    public bool IsBuiltIn { get; set; }

    public List<RoleScreenAccess> ScreenAccess { get; set; } = [];
}

/// <summary>What one role may do on one screen: <see cref="AccessLevels"/>.</summary>
public class RoleScreenAccess : AuditableEntity
{
    public int RoleDefinitionId { get; set; }
    public RoleDefinition? RoleDefinition { get; set; }

    /// <summary>A key from <see cref="Screens"/>.</summary>
    public string ScreenKey { get; set; } = string.Empty;

    /// <summary>One of <see cref="AccessLevels"/>.</summary>
    public string Access { get; set; } = AccessLevels.None;
}

/// <summary>What a role may do on a screen: nothing, look only, or look and change.</summary>
public static class AccessLevels
{
    public const string None = "None";
    public const string View = "View";
    public const string Edit = "Edit";

    public static readonly IReadOnlyList<string> All = [None, View, Edit];

    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}

/// <summary>The screens the app has, in menu order. A role's access is set for each of these.</summary>
public static class Screens
{
    public sealed record Screen(string Key, string Name);

    public static readonly IReadOnlyList<Screen> All =
    [
        new("home", "Home"),
        new("contracts", "Contracts"),
        new("hotels", "Hotels"),
        new("clients", "Clients"),
        new("lodging-requests", "Lodging Requests"),
        new("disaster-responses", "Disaster Responses"),
        new("reports", "Reports"),
        new("lookups", "Lookups"),
        new("import-log", "Import Logs"),
        new("logs", "Audit and Security Logs"),
        new("deleted-items", "Deleted Items"),
        new("settings", "Settings"),
        new("users-and-roles", "Users and Roles"),
        new("test-data", "Test and Training Data"),
        new("dr-requests", "DR Lodging Requests"),
    ];

    public static bool IsKnown(string key) => All.Any(s => s.Key == key);
}

/// <summary>The names of the built-in roles. Administrator is the protected one.</summary>
public static class BuiltInRoles
{
    public const string Admin = "Admin";
    public const string FullAccess = "FullAccess";
    public const string Viewer = "Viewer";
    public const string DrUser = "DrUser";

    public static readonly IReadOnlyList<string> All = [Admin, FullAccess, Viewer, DrUser];

    public static bool IsBuiltIn(string name) => All.Contains(name, StringComparer.OrdinalIgnoreCase);
}
