using Microsoft.AspNetCore.Authorization; using Microsoft.AspNetCore.Mvc; using Microsoft.EntityFrameworkCore; using QuoteVoice.Api.Application; using QuoteVoice.Api.Domain; using QuoteVoice.Api.Infrastructure;
namespace QuoteVoice.Api.Controllers;
[ApiController, Authorize, Route("api/v1/dashboard")]
public sealed class DashboardController(AppDbContext db, ICurrentUser user, IPricingService pricing) : ControllerBase
{
    [HttpGet] public async Task<IActionResult> Get(CancellationToken ct)
    {
        var quotes=await db.Quotations.AsNoTracking().Include(x=>x.Client).Include(x=>x.Items).Include(x=>x.Packages).Where(x=>x.UserId==user.Id&&x.DeletedAt==null).OrderByDescending(x=>x.CreatedAt).ToListAsync(ct);var clients=await db.Clients.AsNoTracking().Where(x=>x.UserId==user.Id&&x.DeletedAt==null).OrderByDescending(x=>x.CreatedAt).Take(5).Select(x=>new{x.Id,x.Name,x.Company,x.Email}).ToListAsync(ct);var packages=await db.Packages.AsNoTracking().Where(x=>x.UserId==user.Id&&x.DeletedAt==null&&x.Active).OrderBy(x=>x.Name).Take(5).Select(x=>new{x.Id,x.Name,x.Description,x.CustomPrice,x.DiscountAmount}).ToListAsync(ct);return Ok(new {metrics=new {totalQuotations=quotes.Count,drafts=quotes.Count(x=>x.Status==QuotationStatus.Draft),sent=quotes.Count(x=>x.Status==QuotationStatus.Sent),accepted=quotes.Count(x=>x.Status==QuotationStatus.Accepted),quotedValue=quotes.Sum(x=>pricing.Calculate(x.Items,x.Packages,x.DiscountAmount,x.TaxRate,x.AdjustmentAmount).Total)},recentQuotations=quotes.Take(8).Select(x=>new{x.Id,x.Number,x.CampaignName,x.Status,x.IssueDate,x.ExpiryDate,x.Currency,client=x.Client?.Company??x.Client?.Name,total=pricing.Calculate(x.Items,x.Packages,x.DiscountAmount,x.TaxRate,x.AdjustmentAmount).Total}),recentClients=clients,packages});
    }
}
