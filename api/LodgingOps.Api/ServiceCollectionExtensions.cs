using Azure.Identity;
using Azure.Storage.Blobs;
using LodgingOps.Application.Abstractions;
using LodgingOps.Infrastructure.Services;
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
    /// Document signing goes through <see cref="IDocumentSigningProvider"/>. To swap PandaDoc for another tool, add a library that
    /// implements it, add a case here under a new <c>DocumentSigning:Provider</c> value, and set that value in configuration.
    /// </summary>
    public static IServiceCollection AddLodgingOpsDocumentSigning(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<IDocumentSigningSettings, SettingsDocumentSigningSettings>();
        var provider = configuration["DocumentSigning:Provider"] ?? "PandaDoc";
        switch (provider)
        {
            case "PandaDoc":
                services.AddHttpClient<IDocumentSigningProvider, PandaDocSigningProvider>(client =>
                    client.BaseAddress = PandaDocSigningProvider.ApiBaseAddress);
                break;
            default:
                throw new InvalidOperationException($"Unknown DocumentSigning:Provider '{provider}'. Supported: PandaDoc.");
        }
        return services;
    }
}
