using Azure.Identity;
using Azure.Storage.Blobs;
using LodgingOps.Application.Abstractions;
using LodgingOps.Infrastructure.Services;
using LodgingOps.Domain.Secrets;
using LodgingOps.Signing.DocuSign;
using LodgingOps.Signing.PandaDoc;
using Microsoft.AspNetCore.DataProtection;

namespace LodgingOps.Api;

/// <summary>Service registration grouped by concern, so <c>Program.cs</c> reads as a list of what the API is made of.</summary>
public static class ServiceCollectionExtensions
{
    private static bool UsesAzureBlob(IConfiguration configuration) => configuration["Storage:Provider"] == "AzureBlob";

    private static string BlobServiceUri(IConfiguration configuration) =>
        configuration["Storage:BlobServiceUri"]
        ?? throw new InvalidOperationException("Storage:BlobServiceUri is required when Storage:Provider is AzureBlob.");

    /// <summary>
    /// Data Protection encrypts any secret setting stored in the database. The key ring lives outside the database: a private blob
    /// next to the contract documents in Azure (managed identity), a local folder in development.
    /// </summary>
    public static IServiceCollection AddLodgingOpsDataProtection(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var dataProtection = services.AddDataProtection().SetApplicationName("LodgingOps");
        if (UsesAzureBlob(configuration))
            dataProtection.PersistKeysToAzureBlobStorage(new Uri($"{BlobServiceUri(configuration).TrimEnd('/')}/dataprotection/keys.xml"), new DefaultAzureCredential());
        else
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(environment.ContentRootPath, "App_Data", "keys")));
        return services;
    }

    /// <summary>Contract documents: Azure Blob Storage when <c>Storage:Provider=AzureBlob</c>, otherwise local disk (<c>App_Data</c>).</summary>
    public static IServiceCollection AddLodgingOpsDocumentStorage(this IServiceCollection services, IConfiguration configuration)
    {
        if (UsesAzureBlob(configuration))
        {
            services.AddSingleton<IDocumentStorageService>(_ =>
            {
                var containerName = configuration["Storage:ContainerName"] ?? "contract-documents";
                var client = new BlobServiceClient(new Uri(BlobServiceUri(configuration)), new DefaultAzureCredential());
                return new AzureBlobDocumentStorageService(client, containerName);
            });
        }
        else
        {
            services.AddSingleton<IDocumentStorageService, LocalDiskDocumentStorageService>();
        }
        return services;
    }

    /// <summary>
    /// Email is sent over SMTP in every environment, using the SMTP settings (Key Vault in Azure) read at send time. Inbound mail: a
    /// background worker polls the IMAP mailbox from Settings and hands each email to <see cref="IInboundEmailHandler"/>.
    /// </summary>
    public static IServiceCollection AddLodgingOpsEmail(this IServiceCollection services)
    {
        services.AddSingleton<SmtpEmailSender>();
        services.AddScoped<IEmailSender, SettingsEmailSender>();
        services.AddScoped<IMailboxImportSettings, SettingsMailboxImportSettings>();
        services.AddSingleton<IMailboxTokenProvider, AzureIdentityMailboxTokenProvider>();
        services.AddSingleton<IMailboxReader, ImapMailboxReader>();
        services.AddScoped<IInboundEmailHandler, StaffRequestEmailHandler>();
        services.AddScoped<MailboxImportRunner>();
        services.AddHostedService<MailboxImportWorker>();
        return services;
    }

    /// <summary>
    /// Document signing goes through <see cref="IDocumentSigningProvider"/>. Every tool is registered, and the Signing Provider
    /// setting picks the one new documents use (<see cref="IDocumentSigningProviders"/>). To add a tool: write a library that
    /// implements the interface, name it in <c>SigningProviders</c>, give it settings, and register it here.
    /// </summary>
    public static IServiceCollection AddLodgingOpsDocumentSigning(this IServiceCollection services)
    {
        services.AddScoped<IDocumentSigningSettings, SettingsDocumentSigningSettings>();
        services.AddScoped<IDocumentSigningProviders, SettingsDocumentSigningProviders>();

        services.AddHttpClient<PandaDocSigningProvider>(client => client.BaseAddress = PandaDocSigningProvider.ApiBaseAddress);
        services.AddTransient<IDocumentSigningProvider>(sp => sp.GetRequiredService<PandaDocSigningProvider>());

        services.AddScoped(sp => new SigningCredentials(sp.GetRequiredService<IApplicationDbContext>(), sp.GetRequiredService<IConfiguration>(), sp.GetService<ISecretProtector>()));
        services.AddSingleton(_ => new DocuSignAuthenticator(TimeProvider.System));
        services.AddHttpClient(nameof(DocuSignSigningProvider)).AddTypedClient((http, sp) => new DocuSignSigningProvider(
            http, sp.GetRequiredService<DocuSignAuthenticator>(), ct => DocuSignOptionsAsync(sp.GetRequiredService<SigningCredentials>(), ct), TimeProvider.System));
        services.AddTransient<IDocumentSigningProvider>(sp => sp.GetRequiredService<DocuSignSigningProvider>());
        return services;
    }

    private static async Task<DocuSignOptions> DocuSignOptionsAsync(SigningCredentials credentials, CancellationToken ct)
    {
        var values = await credentials.ReadAsync(ct, AppSecrets.DocuSignEnvironment, AppSecrets.DocuSignIntegrationKey, AppSecrets.DocuSignUserId,
            AppSecrets.DocuSignAccountId, AppSecrets.DocuSignPrivateKey);
        return new DocuSignOptions(values[AppSecrets.DocuSignEnvironment], values[AppSecrets.DocuSignIntegrationKey], values[AppSecrets.DocuSignUserId],
            values[AppSecrets.DocuSignAccountId], values[AppSecrets.DocuSignPrivateKey]);
    }
}
