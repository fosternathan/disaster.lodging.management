using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Common;
using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Api.Services.Outcomes;

namespace LodgingOps.Api.Services;

/// <summary>A Disaster Response as a downloadable archive file.</summary>
public sealed record DisasterArchiveFile(byte[] Content, string FileName);

/// <summary>
/// Archives a Disaster Response to a JSON file, deletes it once that file is proven current, and imports a file back into
/// the same or another Disaster Response. Delete and import each save once, so they happen completely or not at all.
/// </summary>
public class DisasterArchiveService
{
    public const long MaxArchiveSizeBytes = 50 * 1024 * 1024;

    // Documents are stored by contract id; the copies of deleted Disaster Responses sit under an id no contract has.
    private const int ArchiveStorageFolder = 0;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IDocumentStorageService _storage;
    private readonly ILogger<DisasterArchiveService> _logger;

    public DisasterArchiveService(IApplicationDbContext db, ICurrentUserService currentUser, IDocumentStorageService storage,
        ILogger<DisasterArchiveService>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _storage = storage;
        _logger = logger ?? NullLogger<DisasterArchiveService>.Instance;
    }

    public async Task<Outcome<DisasterArchiveFile>> ArchiveAsync(int disasterResponseId, CancellationToken ct)
    {
        var archive = await ReadAsync(disasterResponseId, ct);
        if (archive is null) return NotFound();

        var name = $"DR-{archive.DisasterResponse.DroNumber}_{archive.ArchivedAtUtc:yyyy-MM-dd-HHmmss}.json";
        return new DisasterArchiveFile(JsonSerializer.SerializeToUtf8Bytes(archive, Json), name);
    }

    /// <summary>
    /// Permanently deletes a Disaster Response and everything in it (hotels stay), but only when <paramref name="file"/> is an
    /// archive of exactly what is stored now and <paramref name="confirmDroNumber"/> names it. A copy of the file is kept in
    /// document storage, and the contracts' documents are left there so an import can bring them back.
    /// </summary>
    public async Task<Outcome<DisasterArchiveCounts>> DeleteAsync(int disasterResponseId, Stream file, string? confirmDroNumber, CancellationToken ct)
    {
        var (archive, error) = await ParseAsync(file, ct);
        if (archive is null) return BadRequest(error!);

        var current = await ReadAsync(disasterResponseId, ct);
        if (current is null) return NotFound();
        if (!string.Equals(confirmDroNumber?.Trim(), current.DisasterResponse.DroNumber, StringComparison.Ordinal))
            return BadRequest($"Type the DR number ({current.DisasterResponse.DroNumber}) to confirm the delete.");
        if (!Fingerprint(archive).SetEquals(Fingerprint(current)))
            return Conflict("The archive does not match what is stored now. Nothing was deleted: archive the Disaster Response again.");

        using (var copy = new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(current, Json)))
            await _storage.SaveAsync(ArchiveStorageFolder, $"DR-{current.DisasterResponse.DroNumber}.json", copy, ct);

        var contractIds = current.Contracts.Select(c => c.Id).ToList();
        var requestIds = current.LodgingRequests.Select(l => l.Id).ToList();

        // Requests of other Disaster Responses that point at these contracts keep existing, just without them.
        var outside = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId != disasterResponseId && l.ContractId != null && contractIds.Contains(l.ContractId.Value)).ToListAsync(ct);
        foreach (var request in outside) request.ContractId = null;

        _db.ContractLodgingRequests.RemoveRange(await _db.ContractLodgingRequests.Where(a => contractIds.Contains(a.ContractId) || requestIds.Contains(a.LodgingRequestId)).ToListAsync(ct));
        _db.ContractAmendments.RemoveRange(await _db.ContractAmendments.Where(a => contractIds.Contains(a.ContractId)).ToListAsync(ct));
        _db.ContractTaxes.RemoveRange(await _db.ContractTaxes.Where(t => contractIds.Contains(t.ContractId)).ToListAsync(ct));
        _db.ContractLinks.RemoveRange(await _db.ContractLinks.Where(l => contractIds.Contains(l.ContractId)).ToListAsync(ct));
        _db.ContractDocuments.RemoveRange(await _db.ContractDocuments.Where(d => contractIds.Contains(d.ContractId)).ToListAsync(ct));
        _db.LodgingRequestIntakes.RemoveRange(await _db.LodgingRequestIntakes.Where(i => requestIds.Contains(i.LodgingRequestId)).ToListAsync(ct));
        _db.LodgingRequests.RemoveRange(await _db.LodgingRequests.Where(l => l.DisasterResponseId == disasterResponseId).ToListAsync(ct));
        _db.Contracts.RemoveRange(await _db.Contracts.Where(c => c.DisasterResponseId == disasterResponseId).ToListAsync(ct));
        _db.Clients.RemoveRange(await _db.Clients.Where(c => c.DisasterResponseId == disasterResponseId).ToListAsync(ct));
        _db.DisasterResponseUsers.RemoveRange(await _db.DisasterResponseUsers.Where(u => u.DisasterResponseId == disasterResponseId).ToListAsync(ct));
        _db.DisasterResponseFeatureFlags.RemoveRange(await _db.DisasterResponseFeatureFlags.Where(f => f.DisasterResponseId == disasterResponseId).ToListAsync(ct));
        _db.DisasterResponses.Remove(await _db.DisasterResponses.FirstAsync(d => d.Id == disasterResponseId, ct));
        await _db.SaveChangesAsync(ct);

        _logger.LogWarning("Disaster Response {DroNumber} archived and deleted by {User}: {Requests} requests, {Contracts} contracts.",
            current.DisasterResponse.DroNumber, _currentUser.UserName, current.LodgingRequests.Count, current.Contracts.Count);
        return Counts(current);
    }

    /// <summary>
    /// Adds an archive's rows to a Disaster Response. With no target it goes back to the one in the file (matched by number and
    /// fiscal year, created if missing) with the Request IDs unchanged. Another target gets the IDs renumbered to its DR number.
    /// Nothing already stored is overwritten: clashing contract numbers move up, and hotels are reused by name and address.
    /// </summary>
    public async Task<Outcome<DisasterImportResultDto>> ImportAsync(Stream file, int? targetDisasterResponseId, CancellationToken ct)
    {
        var (archive, error) = await ParseAsync(file, ct);
        if (archive is null) return BadRequest(error!);

        var source = archive.DisasterResponse;
        DisasterResponse? target;
        if (targetDisasterResponseId is int targetId)
        {
            target = await _db.DisasterResponses.FirstOrDefaultAsync(d => d.Id == targetId, ct);
            if (target is null) return NotFound();
        }
        else
        {
            target = await _db.DisasterResponses.FirstOrDefaultAsync(d => d.DrNumber == source.DrNumber && d.FiscalYear == source.FiscalYear, ct);
        }
        var isNew = target is null;
        target ??= new DisasterResponse
        {
            Name = source.Name,
            DrNumber = source.DrNumber,
            FiscalYear = source.FiscalYear,
            Status = source.Status,
            AllowClientRequests = source.AllowClientRequests,
            AllowStaffRequests = source.AllowStaffRequests,
        };

        var takenIds = (await _db.LodgingRequests.Select(l => l.RequestId).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        Dictionary<int, string> requestIds;
        if (target.DrNumber == source.DrNumber && target.FiscalYear == source.FiscalYear)
        {
            var clashes = archive.LodgingRequests.Count(l => takenIds.Contains(l.RequestId));
            if (clashes > 0)
                return Conflict($"{clashes} of the archive's Request IDs already exist. Import into a different Disaster Response, or delete those requests first. Nothing was imported.");
            requestIds = archive.LodgingRequests.ToDictionary(l => l.Id, l => l.RequestId);
        }
        else
        {
            requestIds = Renumber(archive.LodgingRequests, source.DroNumber, target.DroNumber, takenIds);
        }

        var taxTypes = await _db.LookupValues.Where(l => l.Category == LookupCategory.TaxType).ToListAsync(ct);
        var taxTypeMap = new Dictionary<int, LookupValue>();
        foreach (var archived in archive.TaxTypes)
        {
            var match = taxTypes.FirstOrDefault(t => string.Equals(t.Code, archived.Code, StringComparison.OrdinalIgnoreCase))
                ?? taxTypes.FirstOrDefault(t => string.Equals(t.Name, archived.Name, StringComparison.OrdinalIgnoreCase));
            if (match is null) return BadRequest($"Add the Tax Type \"{archived.Name}\" on the Lookups page, then import again.");
            taxTypeMap[archived.Id] = match;
        }

        // Everything below is one object graph, saved once.
        if (isNew) _db.DisasterResponses.Add(target);
        foreach (var flag in archive.FeatureFlags)
            if (isNew || !await _db.DisasterResponseFeatureFlags.AnyAsync(f => f.DisasterResponseId == target.Id && f.FeatureKey == flag.FeatureKey, ct))
                _db.DisasterResponseFeatureFlags.Add(new DisasterResponseFeatureFlag { DisasterResponse = target, FeatureKey = flag.FeatureKey, IsEnabled = flag.IsEnabled });
        foreach (var user in archive.Users)
            if (isNew || !await _db.DisasterResponseUsers.AnyAsync(u => u.DisasterResponseId == target.Id && u.UserEmail == user.UserEmail, ct))
                _db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponse = target, UserEmail = user.UserEmail });

        var storedHotels = await _db.Hotels.ToListAsync(ct);
        var hotels = new Dictionary<int, Hotel>();
        var hotelsCreated = 0;
        foreach (var archived in archive.Hotels)
        {
            var oldId = archived.Id;
            var match = storedHotels.OrderBy(h => h.IsHidden).FirstOrDefault(h => SameHotel(h, archived));
            if (match is null)
            {
                match = Fresh(archived);
                match.RowVersion = [];
                _db.Hotels.Add(match);
                storedHotels.Add(match);
                hotelsCreated++;
            }
            hotels[oldId] = match;
        }

        var clients = new Dictionary<int, Client>();
        foreach (var client in archive.Clients)
        {
            clients[client.Id] = client;
            Fresh(client).RowVersion = [];
            client.DisasterResponse = target;
            _db.Clients.Add(client);
        }

        var storedNumbers = (await _db.Contracts.Select(c => c.ContractId).Distinct().ToListAsync(ct)).ToHashSet();
        var offset = archive.Contracts.Any(c => storedNumbers.Contains(c.ContractId))
            ? storedNumbers.Max() + 1 - archive.Contracts.Min(c => c.ContractId)
            : 0;
        var contracts = new Dictionary<int, Contract>();
        var contractNumbers = new Dictionary<int, (int Old, int New)>();
        foreach (var contract in archive.Contracts)
        {
            var oldId = contract.Id;
            contracts[oldId] = contract;
            contractNumbers[oldId] = (contract.ContractId, contract.ContractId + offset);
            Fresh(contract).RowVersion = [];
            contract.ContractId += offset;
            contract.DisasterResponse = target;
            contract.Hotel = hotels[contract.HotelId];
            contract.HotelId = 0;
            _db.Contracts.Add(contract);
        }

        var requests = new Dictionary<int, LodgingRequest>();
        foreach (var request in archive.LodgingRequests)
        {
            var oldId = request.Id;
            requests[oldId] = request;
            Fresh(request).RowVersion = [];
            request.RequestId = requestIds[oldId];
            if (request.StaffRequestNumber?.StartsWith($"{source.DrNumber}-", StringComparison.Ordinal) == true)
                request.StaffRequestNumber = $"{target.DrNumber}-{request.StaffRequestNumber[$"{source.DrNumber}-".Length..]}";
            request.DisasterResponse = target;
            request.Client = request.ClientId is int clientId ? clients.GetValueOrDefault(clientId) : null;
            request.Hotel = request.HotelId is int hotelId ? hotels.GetValueOrDefault(hotelId) : null;
            request.Contract = request.ContractId is int contractPk ? contracts.GetValueOrDefault(contractPk) : null;
            request.ClientId = request.HotelId = request.ContractId = null;
            _db.LodgingRequests.Add(request);
        }

        foreach (var intake in archive.Intakes.Where(i => requests.ContainsKey(i.LodgingRequestId)))
        {
            intake.LodgingRequest = requests[intake.LodgingRequestId];
            intake.Id = intake.LodgingRequestId = 0;
            _db.LodgingRequestIntakes.Add(intake);
        }
        foreach (var tax in archive.ContractTaxes)
        {
            tax.Contract = contracts[tax.ContractId];
            tax.TaxType = taxTypeMap[tax.TaxTypeId];
            Fresh(tax).ContractId = 0;
            tax.TaxTypeId = 0;
            _db.ContractTaxes.Add(tax);
        }
        foreach (var link in archive.ContractLodgingRequests)
        {
            link.Contract = contracts[link.ContractId];
            link.LodgingRequest = requests[link.LodgingRequestId];
            Fresh(link).ContractId = 0;
            link.LodgingRequestId = 0;
            _db.ContractLodgingRequests.Add(link);
        }
        foreach (var amendment in archive.Amendments)
        {
            var (oldNumber, newNumber) = contractNumbers[amendment.ContractId];
            if (amendment.AmendmentId.StartsWith($"{oldNumber}-", StringComparison.Ordinal))
                amendment.AmendmentId = $"{newNumber}-{amendment.AmendmentId[$"{oldNumber}-".Length..]}";
            amendment.Contract = contracts[amendment.ContractId];
            amendment.LodgingRequest = requests[amendment.LodgingRequestId];
            Fresh(amendment).ContractId = 0;
            amendment.LodgingRequestId = 0;
            _db.ContractAmendments.Add(amendment);
        }
        // The file is untrusted: only ordinary web addresses may become clickable links.
        var links = archive.Links.Where(l => Uri.TryCreate(l.Url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)).ToList();
        foreach (var link in links)
        {
            link.Contract = contracts[link.ContractId];
            Fresh(link).ContractId = 0;
            _db.ContractLinks.Add(link);
        }
        var documents = 0;
        var skippedDocuments = 0;
        foreach (var document in archive.Documents)
        {
            if (!await HasStoredFileAsync(document.StoragePath, ct))
            {
                skippedDocuments++;
                continue;
            }
            document.Contract = contracts[document.ContractId];
            Fresh(document).ContractId = 0;
            _db.ContractDocuments.Add(document);
            documents++;
        }

        await _db.SaveChangesAsync(ct);

        _logger.LogInformation("Archive of {Source} imported into {Target} by {User}: {Requests} requests, {Contracts} contracts.",
            source.DroNumber, target.DroNumber, _currentUser.UserName, requests.Count, contracts.Count);
        var imported = new DisasterArchiveCounts(clients.Count, requests.Count, contracts.Count, hotels.Count, links.Count, documents);
        return new DisasterImportResultDto(target.Id, target.DroNumber, imported, hotelsCreated, skippedDocuments);
    }

    /// <summary>
    /// New Request IDs for an archive moved to another DR number. Numbering continues after what the target already has, and
    /// an amendment ("-A1") follows its original request.
    /// </summary>
    public static Dictionary<int, string> Renumber(IEnumerable<LodgingRequest> requests, string oldDro, string newDro, ISet<string> takenIds)
    {
        var taken = new HashSet<string>(takenIds, StringComparer.OrdinalIgnoreCase);
        var result = new Dictionary<int, string>();
        var moved = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var amendment = new Regex("^(.+?)(-A\\d+)$", RegexOptions.IgnoreCase);
        var staff = new Regex($"^{Regex.Escape(oldDro)}-\\d+$", RegexOptions.IgnoreCase);
        var client = new Regex($"^{Regex.Escape(oldDro)}C-(.+)-\\d+$", RegexOptions.IgnoreCase);

        string Next(string prefix, string format)
        {
            var used = new Regex($"^{Regex.Escape(prefix)}(\\d+)(-A\\d+)?$", RegexOptions.IgnoreCase);
            var highest = taken.Select(id => used.Match(id)).Where(m => m.Success)
                .Select(m => int.TryParse(m.Groups[1].Value, out var n) ? n : 0).DefaultIfEmpty(0).Max();
            return prefix + (highest + 1).ToString(format);
        }

        // Originals first (in their old order), so each amendment finds its new base.
        foreach (var request in requests.OrderBy(r => amendment.IsMatch(r.RequestId)).ThenBy(r => r.RequestId.Length).ThenBy(r => r.RequestId, StringComparer.OrdinalIgnoreCase))
        {
            var old = request.RequestId;
            var suffix = amendment.Match(old);
            string id;
            if (suffix.Success && moved.TryGetValue(suffix.Groups[1].Value, out var newBase)) id = newBase + suffix.Groups[2].Value;
            else if (staff.IsMatch(old)) id = Next($"{newDro}-", "D4");
            else if (client.Match(old) is { Success: true } c) id = Next($"{newDro}C-{c.Groups[1].Value}-", "D2");
            else id = old.StartsWith(oldDro, StringComparison.OrdinalIgnoreCase) ? newDro + old[oldDro.Length..] : old;

            for (var n = 2; !taken.Add(id); n++) id = $"{id}-{n}";
            moved[old] = id;
            result[request.Id] = id;
        }
        return result;
    }

    private async Task<DisasterArchive?> ReadAsync(int id, CancellationToken ct)
    {
        var dr = await _db.DisasterResponses.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);
        if (dr is null) return null;

        var contracts = await _db.Contracts.AsNoTracking().Where(c => c.DisasterResponseId == id).OrderBy(c => c.Id).ToListAsync(ct);
        var requests = await _db.LodgingRequests.AsNoTracking().Where(l => l.DisasterResponseId == id).OrderBy(l => l.Id).ToListAsync(ct);
        var contractIds = contracts.Select(c => c.Id).ToList();
        var requestIds = requests.Select(l => l.Id).ToList();
        var hotelIds = contracts.Select(c => c.HotelId).Concat(requests.Where(l => l.HotelId != null).Select(l => l.HotelId!.Value)).Distinct().ToList();
        var taxes = await _db.ContractTaxes.AsNoTracking().Where(t => contractIds.Contains(t.ContractId)).ToListAsync(ct);
        var taxTypeIds = taxes.Select(t => t.TaxTypeId).Distinct().ToList();
        // A request of another Disaster Response can't be in the file.
        foreach (var request in requests.Where(r => r.ContractId != null && !contractIds.Contains(r.ContractId.Value))) request.ContractId = null;

        return new DisasterArchive
        {
            ArchivedAtUtc = DateTime.UtcNow,
            ArchivedBy = _currentUser.UserName,
            DisasterResponse = dr,
            FeatureFlags = await _db.DisasterResponseFeatureFlags.AsNoTracking().Where(f => f.DisasterResponseId == id).ToListAsync(ct),
            Users = await _db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == id).ToListAsync(ct),
            Hotels = await _db.Hotels.AsNoTracking().Where(h => hotelIds.Contains(h.Id)).ToListAsync(ct),
            TaxTypes = await _db.LookupValues.AsNoTracking().Where(l => taxTypeIds.Contains(l.Id)).ToListAsync(ct),
            Clients = await _db.Clients.AsNoTracking().Where(c => c.DisasterResponseId == id).ToListAsync(ct),
            LodgingRequests = requests,
            Intakes = await _db.LodgingRequestIntakes.AsNoTracking().Where(i => requestIds.Contains(i.LodgingRequestId)).ToListAsync(ct),
            Contracts = contracts,
            ContractTaxes = taxes,
            ContractLodgingRequests = await _db.ContractLodgingRequests.AsNoTracking()
                .Where(a => contractIds.Contains(a.ContractId) && requestIds.Contains(a.LodgingRequestId)).ToListAsync(ct),
            Amendments = await _db.ContractAmendments.AsNoTracking()
                .Where(a => contractIds.Contains(a.ContractId) && requestIds.Contains(a.LodgingRequestId)).ToListAsync(ct),
            Links = await _db.ContractLinks.AsNoTracking().Where(l => contractIds.Contains(l.ContractId)).ToListAsync(ct),
            Documents = await _db.ContractDocuments.AsNoTracking().Where(d => contractIds.Contains(d.ContractId)).ToListAsync(ct),
        };
    }

    private static async Task<(DisasterArchive? Archive, string? Error)> ParseAsync(Stream file, CancellationToken ct)
    {
        const string notAnArchive = "That file is not a Disaster Response archive.";
        DisasterArchive? archive;
        try
        {
            archive = await JsonSerializer.DeserializeAsync<DisasterArchive>(file, Json, ct);
        }
        catch (JsonException)
        {
            return (null, notAnArchive);
        }
        if (archive?.DisasterResponse is not { DrNumber: > 0, FiscalYear: > 0 }) return (null, notAnArchive);
        if (archive.FormatVersion != DisasterArchive.CurrentVersion) return (null, "This archive was made by a different version of the app.");

        // Every row must point at rows the file holds, so a damaged or edited file can't attach anything to stored data.
        var contracts = archive.Contracts.Select(c => c.Id).ToHashSet();
        var requests = archive.LodgingRequests.Select(l => l.Id).ToHashSet();
        var hotels = archive.Hotels.Select(h => h.Id).ToHashSet();
        var taxTypes = archive.TaxTypes.Select(t => t.Id).ToHashSet();
        var complete = contracts.Count == archive.Contracts.Count && requests.Count == archive.LodgingRequests.Count
            && archive.Clients.Select(c => c.Id).Distinct().Count() == archive.Clients.Count && hotels.Count == archive.Hotels.Count
            && archive.Contracts.All(c => hotels.Contains(c.HotelId))
            && archive.ContractTaxes.All(t => contracts.Contains(t.ContractId) && taxTypes.Contains(t.TaxTypeId))
            && archive.ContractLodgingRequests.All(a => contracts.Contains(a.ContractId) && requests.Contains(a.LodgingRequestId))
            && archive.Amendments.All(a => contracts.Contains(a.ContractId) && requests.Contains(a.LodgingRequestId))
            && archive.Links.All(l => contracts.Contains(l.ContractId))
            && archive.Documents.All(d => contracts.Contains(d.ContractId));
        return complete ? (archive, null) : (null, "The archive is incomplete or has been edited.");
    }

    /// <summary>Which rows, and which state of each, so a delete is refused when anything changed after the archive was made.</summary>
    private static HashSet<string> Fingerprint(DisasterArchive a)
    {
        static IEnumerable<string> Stamp(string kind, IEnumerable<AuditableEntity> rows) => rows.Select(r => $"{kind}:{r.Id}:{r.ModifiedAtUtc.Ticks}");
        return
        [
            $"dr:{a.DisasterResponse.Id}:{a.DisasterResponse.DroNumber}",
            .. Stamp("client", a.Clients), .. Stamp("request", a.LodgingRequests), .. Stamp("contract", a.Contracts),
            .. Stamp("tax", a.ContractTaxes), .. Stamp("attached", a.ContractLodgingRequests), .. Stamp("amendment", a.Amendments),
            .. Stamp("link", a.Links), .. Stamp("document", a.Documents),
            .. a.Users.Select(u => $"user:{u.Id}"),
        ];
    }

    private static DisasterArchiveCounts Counts(DisasterArchive a) =>
        new(a.Clients.Count, a.LodgingRequests.Count, a.Contracts.Count, a.Hotels.Count, a.Links.Count, a.Documents.Count);

    private static bool SameHotel(Hotel a, Hotel b)
    {
        static bool Same(string? x, string? y) => string.Equals(x?.Trim() ?? "", y?.Trim() ?? "", StringComparison.OrdinalIgnoreCase);
        return Same(a.Name, b.Name) && Same(a.AddressLine1, b.AddressLine1) && Same(a.City, b.City) && Same(a.StateCode, b.StateCode);
    }

    private static T Fresh<T>(T row) where T : AuditableEntity
    {
        row.Id = 0;
        return row;
    }

    private async Task<bool> HasStoredFileAsync(string path, CancellationToken ct)
    {
        try
        {
            await using var stream = await _storage.OpenReadAsync(path, ct);
            return true;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "A document in the archive has no stored file here.");
            return false;
        }
    }
}
