using Microsoft.AspNetCore.Authorization; using Microsoft.AspNetCore.Mvc; using Microsoft.EntityFrameworkCore; using QuoteVoice.Api.Application; using QuoteVoice.Api.Contracts; using QuoteVoice.Api.Domain; using QuoteVoice.Api.Infrastructure;
namespace QuoteVoice.Api.Controllers;
[ApiController, Authorize, Route("api/v1/social-platforms")]
public sealed class SocialPlatformsController(AppDbContext db, ICurrentUser user) : ControllerBase
{
    private static readonly string[] Defaults = ["Instagram", "YouTube", "Facebook", "LinkedIn", "X", "TikTok", "Website", "Custom"];
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, SocialPlatformRequest r, CancellationToken ct)
    {
        var platform=await db.SocialPlatforms.SingleOrDefaultAsync(x=>x.Id==id&&x.UserId==user.Id&&x.DeletedAt==null,ct);
        if(platform is null)return NotFound();
        var name=r.Name.Trim();
        if(Defaults.Contains(name,StringComparer.OrdinalIgnoreCase)||await db.SocialPlatforms.AnyAsync(x=>x.UserId==user.Id&&x.Id!=id&&x.Name==name,ct))return Conflict();
        foreach(var d in await db.Deliverables.Where(x=>x.UserId==user.Id&&x.Platform==platform.Name).ToListAsync(ct))d.Platform=name;
        foreach(var p in await db.SocialProfiles.Where(x=>x.UserId==user.Id&&x.Platform==platform.Name).ToListAsync(ct))p.Platform=name;
        platform.Name=name;platform.Active=r.Active;platform.DisplayOrder=r.DisplayOrder;await db.SaveChangesAsync(ct);return Ok(platform);
    }
    [HttpGet] public async Task<IActionResult> List(CancellationToken ct) { var custom=await db.SocialPlatforms.AsNoTracking().Where(x=>x.UserId==user.Id&&x.DeletedAt==null).OrderBy(x=>x.DisplayOrder).ThenBy(x=>x.Name).ToListAsync(ct);return Ok(Defaults.Select((name,index)=>new {id=(Guid?)null,name,active=true,displayOrder=index,isDefault=true}).Concat(custom.Select(x=>new {id=(Guid?)x.Id,name=x.Name,active=x.Active,displayOrder=x.DisplayOrder,isDefault=false}))); }
    [HttpPost] public async Task<IActionResult> Create(SocialPlatformRequest r,CancellationToken ct) { var name=r.Name.Trim();if(Defaults.Contains(name,StringComparer.OrdinalIgnoreCase))return Conflict("This is already a built-in platform.");if(await db.SocialPlatforms.AnyAsync(x=>x.UserId==user.Id&&x.Name==name&&x.DeletedAt==null,ct))return Conflict("Platform already exists.");var platform=new SocialPlatform{UserId=user.Id,Name=name,Active=r.Active,DisplayOrder=r.DisplayOrder};db.SocialPlatforms.Add(platform);await db.SaveChangesAsync(ct);return Created($"api/v1/social-platforms/{platform.Id}",platform); }
    [HttpDelete("{id:guid}")] public async Task<IActionResult> Delete(Guid id,CancellationToken ct) { var platform=await db.SocialPlatforms.SingleOrDefaultAsync(x=>x.Id==id&&x.UserId==user.Id&&x.DeletedAt==null,ct);if(platform is null)return NotFound();platform.DeletedAt=DateTimeOffset.UtcNow;await db.SaveChangesAsync(ct);return NoContent(); }
}
[ApiController, Authorize, Route("api/v1/social-profiles")]
public sealed class SocialProfilesController(AppDbContext db, ICurrentUser user) : ControllerBase
{
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, SocialProfileRequest r, CancellationToken ct)
    {
        var profile=await db.SocialProfiles.SingleOrDefaultAsync(x=>x.UserId==user.Id&&x.Id==id&&x.DeletedAt==null,ct);
        if(profile is null)return NotFound();
        if(await db.SocialProfiles.AnyAsync(x=>x.UserId==user.Id&&x.Id!=id&&x.Platform==r.Platform&&x.DeletedAt==null,ct))return Conflict();
        profile.Platform=r.Platform.Trim();profile.Handle=r.Handle.Trim();profile.Url=r.Url;await db.SaveChangesAsync(ct);return Ok(profile);
    }
    [HttpGet] public Task<List<SocialProfile>> List(CancellationToken ct)=>db.SocialProfiles.AsNoTracking().Where(x=>x.UserId==user.Id&&x.DeletedAt==null).OrderBy(x=>x.Platform).ToListAsync(ct);
    [HttpPost] public async Task<IActionResult> Create(SocialProfileRequest r,CancellationToken ct) { var existing=await db.SocialProfiles.SingleOrDefaultAsync(x=>x.UserId==user.Id&&x.Platform==r.Platform.Trim()&&x.DeletedAt==null,ct);if(existing is null){existing=new SocialProfile{UserId=user.Id,Platform=r.Platform.Trim()};db.SocialProfiles.Add(existing);}existing.Handle=r.Handle.Trim();existing.Url=r.Url?.Trim();await db.SaveChangesAsync(ct);return Ok(existing); }
    [HttpDelete("{id:guid}")] public async Task<IActionResult> Delete(Guid id,CancellationToken ct) { var p=await db.SocialProfiles.SingleOrDefaultAsync(x=>x.Id==id&&x.UserId==user.Id&&x.DeletedAt==null,ct);if(p is null)return NotFound();p.DeletedAt=DateTimeOffset.UtcNow;await db.SaveChangesAsync(ct);return NoContent(); }
}
