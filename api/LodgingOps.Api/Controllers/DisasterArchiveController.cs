using LodgingOps.Api.Auth;
using LodgingOps.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace LodgingOps.Api.Controllers;

/// <summary>Archive, delete and import of a whole Disaster Response. Admins only; the rules are in <see cref="DisasterArchiveService"/>.</summary>
[ApiController]
[Route("api/disaster-responses")]
[Authorize(Policy = Policies.Admin)]
public class DisasterArchiveController(DisasterArchiveService archives) : ControllerBase
{
    [HttpGet("{id:int}/archive")]
    [EnableRateLimiting(LodgingOps.Api.Auth.RateLimiting.Heavy)]
    public async Task<IActionResult> Archive(int id, CancellationToken ct)
    {
        var outcome = await archives.ArchiveAsync(id, ct);
        return outcome.ToFailureResult() ?? File(outcome.Value!.Content, "application/json", outcome.Value.FileName);
    }

    /// <summary>Deletes the Disaster Response, given a current archive of it and its DR number typed to confirm.</summary>
    [HttpPost("{id:int}/archive-delete")]
    [EnableRateLimiting(LodgingOps.Api.Auth.RateLimiting.Heavy)]
    [RequestSizeLimit(DisasterArchiveService.MaxArchiveSizeBytes)]
    public async Task<ActionResult<DisasterArchiveCounts>> Delete(int id, IFormFile file, [FromForm] string confirmDroNumber, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        var outcome = await archives.DeleteAsync(id, stream, confirmDroNumber, ct);
        return outcome.ToActionResult();
    }

    [HttpPost("import")]
    [EnableRateLimiting(LodgingOps.Api.Auth.RateLimiting.Heavy)]
    [RequestSizeLimit(DisasterArchiveService.MaxArchiveSizeBytes)]
    public async Task<ActionResult<DisasterImportResultDto>> Import(IFormFile file, CancellationToken ct, [FromForm] int? targetDisasterResponseId = null)
    {
        await using var stream = file.OpenReadStream();
        var outcome = await archives.ImportAsync(stream, targetDisasterResponseId, ct);
        return outcome.ToActionResult();
    }
}
