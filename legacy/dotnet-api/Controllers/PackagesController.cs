using Microsoft.AspNetCore.Authorization; using Microsoft.AspNetCore.Mvc; using Microsoft.EntityFrameworkCore; using QuoteVoice.Api.Application; using QuoteVoice.Api.Contracts; using QuoteVoice.Api.Domain; using QuoteVoice.Api.Infrastructure;
namespace QuoteVoice.Api.Controllers;
[ApiController, Authorize, Route("api/v1/packages")]
public sealed class PackagesController(AppDbContext db, ICurrentUser user) : ControllerBase
{
    [HttpGet] public async Task<IActionResult> List(CancellationToken ct) => Ok(await db.Packages.AsNoTracking().Include(x=>x.Items).ThenInclude(x=>x.Deliverable).Where(x=>x.UserId==user.Id&&x.DeletedAt==null).OrderBy(x=>x.Name).Select(x=>new {x.Id,x.Name,x.Description,x.Active,x.CustomPrice,x.DiscountAmount,currency=x.Items.Select(i=>i.Deliverable!.Currency).FirstOrDefault(),individualValue=x.Items.Sum(i=>i.UnitRate*i.Quantity),finalPrice=x.CustomPrice??(x.Items.Sum(i=>i.UnitRate*i.Quantity)-x.DiscountAmount),items=x.Items.Select(i=>new {i.DeliverableId,i.Quantity,i.UnitRate,name=i.Deliverable!.Name,platform=i.Deliverable.Platform})}).ToListAsync(ct));
    [HttpGet("{id:guid}")] public async Task<IActionResult> Get(Guid id,CancellationToken ct) => await Owned(id,ct) is { } p ? Ok(p) : NotFound();
    [HttpPost] public async Task<IActionResult> Create(PackageRequest r,CancellationToken ct) { var p=await Build(r,null,ct);db.Packages.Add(p);db.AuditEvents.Add(new AuditEvent{UserId=user.Id,Type="PACKAGE_CREATED",EntityType=nameof(ServicePackage),EntityId=p.Id});await db.SaveChangesAsync(ct);return CreatedAtAction(nameof(Get),new{id=p.Id},p); }
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, PackageRequest r, CancellationToken ct)
    {
        var package = await Owned(id, ct);
        if (package is null) return NotFound();
        var replacement = await Build(r, package, ct);

        // Replace child rows explicitly. Reassigning an EF collection together with a PostgreSQL
        // xmin concurrency token can make an otherwise valid edit look like a stale update.
        var previousItems = package.Items.ToList();
        if (previousItems.Count > 0)
        {
            db.RemoveRange(previousItems);
            await db.SaveChangesAsync(ct);
        }

        package.Name = replacement.Name;
        package.Description = replacement.Description;
        package.CustomPrice = replacement.CustomPrice;
        package.DiscountAmount = replacement.DiscountAmount;
        package.Active = replacement.Active;
        package.Items.Clear();
        foreach (var item in replacement.Items)
        {
            item.ServicePackageId = package.Id;
            db.Add(item);
        }

        await db.SaveChangesAsync(ct);
        return Ok(await Owned(id, ct));
    }
    [HttpDelete("{id:guid}")] public async Task<IActionResult> Delete(Guid id,CancellationToken ct) { var p=await Owned(id,ct);if(p is null)return NotFound();p.DeletedAt=DateTimeOffset.UtcNow;await db.SaveChangesAsync(ct);return NoContent(); }
    private Task<ServicePackage?> Owned(Guid id,CancellationToken ct)=>db.Packages.Include(x=>x.Items).ThenInclude(x=>x.Deliverable).SingleOrDefaultAsync(x=>x.Id==id&&x.UserId==user.Id&&x.DeletedAt==null,ct);
    private async Task<ServicePackage> Build(PackageRequest r,ServicePackage? original,CancellationToken ct)
    { if(r.CustomPrice is < 0||r.DiscountAmount<0)throw new ArgumentException("Package prices cannot be negative.");var ids=r.Items.Select(x=>x.DeliverableId).Distinct().ToList();if(ids.Count!=r.Items.Count)throw new ArgumentException("A deliverable can only appear once in a package.");var deliverables=await db.Deliverables.Where(x=>ids.Contains(x.Id)&&x.UserId==user.Id&&x.DeletedAt==null&&x.Active).ToDictionaryAsync(x=>x.Id,ct);if(deliverables.Count!=ids.Count)throw new KeyNotFoundException("One or more deliverables are unavailable.");if(deliverables.Values.Select(x=>x.Currency).Distinct().Count()>1)throw new ArgumentException("Package currencies must match.");if(r.Items.Any(x=>x.UnitRate is <0 or >10000000m))throw new ArgumentException("Invalid rate.");var items=r.Items.Select(x=>new PackageItem{DeliverableId=x.DeliverableId,Quantity=x.Quantity,UnitRate=x.UnitRate??deliverables[x.DeliverableId].DefaultRate}).ToList();var value=items.Sum(x=>x.UnitRate*x.Quantity);if(r.CustomPrice is null&&r.DiscountAmount>value)throw new ArgumentException("Package discount cannot exceed individual value.");return new ServicePackage{Id=original?.Id??Guid.NewGuid(),UserId=user.Id,Name=r.Name.Trim(),Description=r.Description?.Trim(),CustomPrice=r.CustomPrice,DiscountAmount=r.DiscountAmount,Active=r.Active,Items=items}; }
}
