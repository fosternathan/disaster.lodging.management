using LodgingOps.Application.Abstractions;

namespace LodgingOps.Tests;

/// <summary>Stands in for the Signing Provider setting: the first tool is active, and a document's tool is found by name (a lone fake answers for every name).</summary>
internal sealed class SigningTools(params IDocumentSigningProvider[] tools) : IDocumentSigningProviders
{
    [return: System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(tool))]
    public static SigningTools? Of(IDocumentSigningProvider? tool) => tool is null ? null : new SigningTools(tool);

    public Task<IDocumentSigningProvider> GetActiveAsync(CancellationToken ct) => Task.FromResult(tools[0]);

    public IDocumentSigningProvider? Find(string? name) => tools.Length == 1 ? tools[0] : tools.FirstOrDefault(t => t.Name == name);
}
