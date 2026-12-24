using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Application.Validation;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Api.Services.Outcomes;

namespace LodgingOps.Api.Services;

/// <summary>A stored document opened for download.</summary>
public sealed record ContractDocumentDownload(Stream Content, string ContentType, string FileName);

/// <summary>Uploading, downloading and deleting a Contract's documents: the size, extension and file-signature checks, and the storage.</summary>
public class ContractDocumentService
{
    public const long MaxDocumentSizeBytes = 20 * 1024 * 1024;
    private static readonly HashSet<string> AllowedDocumentExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".doc", ".docx", ".xlsx", ".png",
    };

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IDocumentStorageService _storage;
    private readonly ILogger<ContractDocumentService> _logger;

    public ContractDocumentService(IApplicationDbContext db, ICurrentUserService currentUser, IDocumentStorageService storage,
        ILogger<ContractDocumentService>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _storage = storage;
        _logger = logger ?? NullLogger<ContractDocumentService>.Instance;
    }

    // The client-supplied Content-Type is never trusted (it could be text/html for a ".pdf"); it is derived from the allowed extension.
    private static string ContentTypeFor(string extension) => extension.ToLowerInvariant() switch
    {
        ".pdf" => "application/pdf",
        ".doc" => "application/msword",
        ".docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".png" => "image/png",
        _ => "application/octet-stream",
    };

    /// <summary>True when the file starts with the magic bytes its extension promises (so a renamed script or HTML page is refused).</summary>
    public static bool HasExpectedSignature(string extension, ReadOnlySpan<byte> header) => extension.ToLowerInvariant() switch
    {
        ".pdf" => header.StartsWith("%PDF-"u8),
        ".png" => header.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47 }),
        ".docx" or ".xlsx" => header.StartsWith(new byte[] { 0x50, 0x4B, 0x03, 0x04 }),
        ".doc" => header.StartsWith(new byte[] { 0xD0, 0xCF, 0x11, 0xE0 }),
        _ => false,
    };

    public async Task<Outcome<ContractDocumentDto>> UploadAsync(int contractId, IFormFile file, bool adminOnly, CancellationToken ct, string? category = null)
    {
        if (adminOnly && !_currentUser.IsAdmin) return Forbidden();
        category = string.IsNullOrWhiteSpace(category) ? DocumentCategory.Contract : category.Trim();
        if (!DocumentCategory.All.Contains(category)) return BadRequest("Unknown document category.");

        var contractExists = await _db.Contracts.AnyAsync(c => c.Id == contractId, ct);
        if (!contractExists) return NotFound();

        if (file is null || file.Length == 0) return BadRequest("No file was uploaded.");
        if (file.Length > MaxDocumentSizeBytes) return BadRequest("File exceeds the 20 MB limit.");

        var extension = Path.GetExtension(file.FileName);
        if (!AllowedDocumentExtensions.Contains(extension))
            return BadRequest("Only PDF, DOC, DOCX, XLSX, and PNG files are allowed.");

        await using var stream = file.OpenReadStream();
        var header = new byte[8];
        var read = await stream.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, ct);
        if (!HasExpectedSignature(extension, header.AsSpan(0, read)))
            return BadRequest("The file's contents do not match its extension.");
        stream.Position = 0;
        var storagePath = await _storage.SaveAsync(contractId, file.FileName, stream, ct);

        var entity = new ContractDocument
        {
            ContractId = contractId,
            FileName = file.FileName,
            ContentType = ContentTypeFor(extension),
            SizeBytes = file.Length,
            StoragePath = storagePath,
            AdminOnly = adminOnly,
            Category = category,
        };
        _db.ContractDocuments.Add(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Document {DocumentId} ({SizeBytes} bytes) uploaded to contract {ContractPk} by {User}.",
            entity.Id, entity.SizeBytes, contractId, _currentUser.UserName);
        return entity.ToDto();
    }

    /// <summary>Hides a document from non-Admins, or shows it again. Admins only (enforced by the controller's policy).</summary>
    public async Task<Outcome<ContractDocumentDto>> SetAdminOnlyAsync(int contractId, int documentId, bool adminOnly, CancellationToken ct)
    {
        var entity = await _db.ContractDocuments.FirstOrDefaultAsync(d => d.Id == documentId && d.ContractId == contractId, ct);
        if (entity is null) return NotFound();

        entity.AdminOnly = adminOnly;
        await _db.SaveChangesAsync(ct);
        return entity.ToDto();
    }

    public async Task<Outcome<ContractDocumentDownload>> OpenAsync(int contractId, int documentId, CancellationToken ct)
    {
        var entity = await _db.ContractDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == documentId && d.ContractId == contractId && (_currentUser.IsAdmin || !d.AdminOnly), ct);
        if (entity is null) return NotFound();

        var stream = await _storage.OpenReadAsync(entity.StoragePath, ct);
        return new ContractDocumentDownload(stream, entity.ContentType, entity.FileName);
    }

    public async Task<Outcome<bool>> DeleteAsync(int contractId, int documentId, CancellationToken ct)
    {
        var entity = await _db.ContractDocuments.FirstOrDefaultAsync(d => d.Id == documentId && d.ContractId == contractId && (_currentUser.IsAdmin || !d.AdminOnly), ct);
        if (entity is null) return NotFound();

        await _storage.DeleteAsync(entity.StoragePath, ct);
        _db.ContractDocuments.Remove(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Document {DocumentId} deleted from contract {ContractPk} by {User}.", documentId, contractId, _currentUser.UserName);
        return true;
    }
}
