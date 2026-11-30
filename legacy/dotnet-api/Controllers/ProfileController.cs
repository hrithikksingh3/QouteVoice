using Microsoft.AspNetCore.Authorization; using Microsoft.AspNetCore.Mvc; using Microsoft.EntityFrameworkCore; using QuoteVoice.Api.Application; using QuoteVoice.Api.Contracts; using QuoteVoice.Api.Domain; using QuoteVoice.Api.Infrastructure;
namespace QuoteVoice.Api.Controllers;
[ApiController, Authorize, Route("api/v1/profile")]
public sealed class ProfileController(AppDbContext db, ICurrentUser user, IFileStorage files) : ControllerBase
{
    [HttpGet] public async Task<ActionResult<CreatorProfile>> Get(CancellationToken ct) => Ok(await db.Profiles.SingleAsync(x => x.UserId == user.Id, ct));
    [HttpPut] public async Task<ActionResult<CreatorProfile>> Update(ProfileRequest r, CancellationToken ct)
    {
        var p = await db.Profiles.SingleAsync(x => x.UserId == user.Id, ct); p.Name=r.Name.Trim();p.BusinessName=r.BusinessName?.Trim();p.Phone=r.Phone?.Trim();p.Website=r.Website?.Trim();p.Address=r.Address?.Trim();p.TaxIdentifier=r.TaxIdentifier?.Trim();p.Currency=r.Currency.ToUpperInvariant();p.Timezone=r.Timezone.Trim();p.QuotationPrefix=r.QuotationPrefix.Trim().ToUpperInvariant();p.DefaultTerms=r.DefaultTerms?.Trim();p.DefaultPaymentTerms=r.DefaultPaymentTerms?.Trim();p.BrandColor=r.BrandColor;db.AuditEvents.Add(new AuditEvent{UserId=user.Id,Type="PROFILE_UPDATED",EntityType=nameof(CreatorProfile),EntityId=p.Id});await db.SaveChangesAsync(ct);return Ok(p);
    }
    [HttpPost("logo"), RequestSizeLimit(2 * 1024 * 1024)]
    public async Task<ActionResult<CreatorProfile>> UploadLogo(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0) return BadRequest(ApiErrors.Body(HttpContext, "VALIDATION_ERROR", "Choose an image to upload."));
        var stored = await files.StoreImageAsync(file.OpenReadStream(), file.FileName, file.ContentType, $"profiles/{user.Id:N}", ct);
        var profile = await db.Profiles.SingleAsync(x => x.UserId == user.Id, ct);
        profile.LogoUrl = stored.Url;
        db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "PROFILE_LOGO_UPDATED", EntityType = nameof(CreatorProfile), EntityId = profile.Id });
        await db.SaveChangesAsync(ct);
        return Ok(profile);
    }
}
