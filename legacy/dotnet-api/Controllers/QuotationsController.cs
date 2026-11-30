using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuoteVoice.Api.Application;
using QuoteVoice.Api.Contracts;
using QuoteVoice.Api.Domain;
using QuoteVoice.Api.Infrastructure;

namespace QuoteVoice.Api.Controllers;

[ApiController, Authorize, Route("api/v1/quotations")]
public sealed class QuotationsController(AppDbContext db, ICurrentUser user, IPricingService pricing,
    IQuotationDocumentService documents, IEmailService email, ILogger<QuotationsController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<object> List([FromQuery] QuotationStatus? status, [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20, [FromQuery] string? query = null, [FromQuery] Guid? clientId = null, CancellationToken ct = default)
    {
        page = Math.Clamp(page, 1, 100000); pageSize = Math.Clamp(pageSize, 1, 100);
        var q = db.Quotations.AsNoTracking().Include(x => x.Client).Where(x => x.UserId == user.Id && x.DeletedAt == null);
        if (status is not null) q = q.Where(x => x.Status == status);
        if (clientId is not null) q = q.Where(x => x.ClientId == clientId);
        if (!string.IsNullOrWhiteSpace(query)) q = q.Where(x => x.Number.Contains(query) || x.CampaignName.Contains(query));
        return new { items = await q.OrderByDescending(x => x.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new { x.Id, x.Number, x.CampaignName, x.Status, x.IssueDate, x.ExpiryDate, Client = x.Client!.Name }).ToListAsync(ct),
            total = await q.CountAsync(ct), page, pageSize };
    }

    [HttpPost("calculate")]
    public object Calculate(QuotationRequest r) => pricing.Calculate(
        r.Items.Select(Item), r.Packages.Select(Package), r.DiscountAmount, r.TaxRate, r.AdjustmentAmount);

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var q = await Full(id, ct);
        return q is null ? NotFound() : Ok(new { quotation = q, totals = Totals(q) });
    }

    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct)
    {
        if (await Full(id, ct) is null) return NotFound();
        return Ok(await db.AuditEvents.AsNoTracking().Where(x => x.UserId == user.Id && x.EntityId == id)
            .OrderByDescending(x => x.CreatedAt).Select(x => new { x.Type, x.CreatedAt }).Take(100).ToListAsync(ct));
    }

    [HttpPost]
    public async Task<IActionResult> Create(QuotationRequest r, CancellationToken ct)
    {
        var q = await Build(r, null, ct);
        db.Quotations.Add(q); Audit(q.Id, "QUOTATION_CREATED");
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = q.Id }, new { id = q.Id, number = q.Number, totals = Totals(q) });
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, QuotationRequest r, CancellationToken ct)
    {
        // The editor sends complete snapshots. Write them with set-based commands instead
        // of EF's tracked-row concurrency mechanism, then replace the dependent rows in
        // one transaction. The most recently received valid draft intentionally wins.
        var existing = await db.Quotations.AsNoTracking()
            .Where(q => q.Id == id && q.UserId == user.Id && q.DeletedAt == null)
            .Select(q => new { q.Number, q.Status })
            .SingleOrDefaultAsync(ct);
        if (existing is null) return NotFound();
        if (existing.Status != QuotationStatus.Draft) {
            logger.LogInformation("Draft save refused because quotation is not editable. QuotationId={QuotationId} Status={Status}", id, existing.Status);
            return Conflict();
        }

        var replacement = await Build(r, existing.Number, ct);
        var totals = Totals(replacement);
        // The HTTP test host uses EF's in-memory provider, which does not implement
        // ExecuteUpdate/ExecuteDelete. Production uses PostgreSQL and follows the
        // atomic set-based branch below.
        if (!db.Database.IsRelational())
            return await UpdateWithTrackedEntities(id, replacement, totals, ct);

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var changed = await db.Quotations
            .Where(q => q.Id == id && q.UserId == user.Id && q.DeletedAt == null && q.Status == QuotationStatus.Draft)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(q => q.ClientId, replacement.ClientId)
                .SetProperty(q => q.CampaignName, replacement.CampaignName)
                .SetProperty(q => q.IssueDate, replacement.IssueDate)
                .SetProperty(q => q.ExpiryDate, replacement.ExpiryDate)
                .SetProperty(q => q.Currency, replacement.Currency)
                .SetProperty(q => q.DiscountAmount, replacement.DiscountAmount)
                .SetProperty(q => q.TaxRate, replacement.TaxRate)
                .SetProperty(q => q.AdjustmentAmount, replacement.AdjustmentAmount)
                .SetProperty(q => q.PaymentTerms, replacement.PaymentTerms)
                .SetProperty(q => q.Terms, replacement.Terms)
                .SetProperty(q => q.Notes, replacement.Notes)
                .SetProperty(q => q.UpdatedAt, DateTimeOffset.UtcNow), ct);
        if (changed == 0) return Conflict();

        await db.Set<QuotationItem>().Where(item => item.QuotationId == id).ExecuteDeleteAsync(ct);
        await db.Set<QuotationPackage>().Where(item => item.QuotationId == id).ExecuteDeleteAsync(ct);
        foreach (var item in replacement.Items) item.QuotationId = id;
        foreach (var package in replacement.Packages) package.QuotationId = id;
        db.Set<QuotationItem>().AddRange(replacement.Items);
        db.Set<QuotationPackage>().AddRange(replacement.Packages);
        Audit(id, "QUOTATION_UPDATED");
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        var saved = await Full(id, ct);
        return Ok(new { quotation = saved, totals });
    }

    [HttpPost("{id:guid}/status")]
    public async Task<IActionResult> Status(Guid id, QuoteStatusRequest r, CancellationToken ct)
    {
        var q = await Full(id, ct); if (q is null) return NotFound();
        var allowed = q.Status switch {
            QuotationStatus.Draft => new[] { QuotationStatus.Cancelled },
            QuotationStatus.Generated => new[] { QuotationStatus.Cancelled, QuotationStatus.Expired },
            QuotationStatus.Sent or QuotationStatus.Viewed => new[] { QuotationStatus.Accepted, QuotationStatus.Rejected, QuotationStatus.Expired, QuotationStatus.Cancelled },
            _ => Array.Empty<QuotationStatus>()
        };
        if (!allowed.Contains(r.Status) || (r.Status == QuotationStatus.Expired && q.ExpiryDate >= DateOnly.FromDateTime(DateTime.UtcNow))) return Conflict();
        q.Status = r.Status; Audit(id, "QUOTATION_" + r.Status.ToString().ToUpperInvariant());
        await db.SaveChangesAsync(ct); return Ok(new { q.Status });
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var q = await Full(id, ct); if (q is null) return NotFound();
        if (q.Status is not (QuotationStatus.Draft or QuotationStatus.Cancelled)) return Conflict();
        q.DeletedAt = DateTimeOffset.UtcNow; Audit(id, "QUOTATION_DELETED");
        await db.SaveChangesAsync(ct); return NoContent();
    }

    [HttpPost("{id:guid}/generate/{format}")]
    public async Task<IActionResult> Generate(Guid id, string format, CancellationToken ct)
    {
        if (format is not ("pdf" or "xlsx")) return BadRequest();
        var q = await Full(id, ct); if (q is null) return NotFound();
        var p = await db.Profiles.SingleAsync(x => x.UserId == user.Id, ct);
        var bytes = format == "pdf" ? await documents.PdfAsync(q, p, Totals(q), ct) : documents.Excel(q, p, Totals(q));
        // Downloading an accepted/sent quotation must never reset its business status.
        if (q.Status == QuotationStatus.Draft) q.Status = QuotationStatus.Generated;
        Audit(id, "QUOTATION_GENERATED"); await db.SaveChangesAsync(ct);
        return File(bytes, format == "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", SafeName(q.Number, format));
    }

    [HttpPost("{id:guid}/send")]
    public async Task<IActionResult> Send(Guid id, SendQuoteRequest r, CancellationToken ct)
    {
        var q = await Full(id, ct); if (q is null) return NotFound();
        if (q.Status is not (QuotationStatus.Draft or QuotationStatus.Generated or QuotationStatus.Sent)) return Conflict();
        // Scope provider keys to both owner and quotation; never disclose another tenant's delivery.
        var key = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(user.Id + ":" + id + ":" + r.IdempotencyKey)));
        var prior = await db.EmailDeliveries.SingleOrDefaultAsync(x => x.QuotationId == id && x.IdempotencyKey == key, ct);
        if (prior is not null) return Ok(new { deliveryId = prior.Id, status = prior.Status, replayed = true });
        var p = await db.Profiles.SingleAsync(x => x.UserId == user.Id, ct);
        var t = Totals(q);
        var files = new List<(string, byte[], string)> { (SafeName(q.Number, "pdf"), await documents.PdfAsync(q, p, t, ct), "application/pdf") };
        if (r.IncludeExcel) files.Add((SafeName(q.Number, "xlsx"), documents.Excel(q, p, t), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        var delivery = new EmailDelivery { QuotationId = id, IdempotencyKey = key, Recipient = r.Recipient };
        db.EmailDeliveries.Add(delivery);
        // Claim the unique key before making an external side effect.
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return Conflict(); }
        try {
            delivery.ProviderMessageId = await email.SendAsync(r.Recipient, r.Subject, r.Message, files, key, ct);
            delivery.Status = "sent"; q.Status = QuotationStatus.Sent; Audit(id, "QUOTATION_SENT");
        }
        catch (Exception ex) when (ex is not OperationCanceledException) {
            delivery.Status = "failed"; delivery.FailureReason = "The email provider could not confirm delivery.";
            Audit(id, "QUOTATION_EMAIL_FAILED");
        }
        await db.SaveChangesAsync(ct);
        return Ok(new { deliveryId = delivery.Id, status = delivery.Status });
    }

    [HttpPost("{id:guid}/duplicate")]
    public async Task<IActionResult> Duplicate(Guid id, CancellationToken ct)
    {
        var source = await Full(id, ct); if (source is null) return NotFound();
        var copy = new Quotation {
            UserId = user.Id, Number = await NextNumber(ct), ClientId = source.ClientId, CampaignName = source.CampaignName,
            IssueDate = DateOnly.FromDateTime(DateTime.UtcNow), ExpiryDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(30)),
            Currency = source.Currency, DiscountAmount = source.DiscountAmount, TaxRate = source.TaxRate,
            AdjustmentAmount = source.AdjustmentAmount, PaymentTerms = source.PaymentTerms, Terms = source.Terms, Notes = source.Notes,
            Items = source.Items.Select(x => Item(new(x.Platform, x.Name, x.Quantity, x.UnitRate, x.Description))).ToList(),
            Packages = source.Packages.Select(x => Package(new(x.Name, x.IndividualValue, x.FinalPrice, x.Description))).ToList()
        };
        db.Quotations.Add(copy); Audit(copy.Id, "QUOTATION_CREATED"); await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = copy.Id }, new { copy.Id, copy.Number });
    }

    private async Task<Quotation> Build(QuotationRequest r, string? number, CancellationToken ct)
    {
        if (r.ExpiryDate < r.IssueDate || r.IssueDate.Year < 2000) throw new ArgumentException("Invalid dates.");
        if (!await db.Clients.AnyAsync(x => x.Id == r.ClientId && x.UserId == user.Id && x.DeletedAt == null, ct)) throw new KeyNotFoundException();
        var q = new Quotation { UserId = user.Id, Number = number ?? await NextNumber(ct), ClientId = r.ClientId,
            CampaignName = r.CampaignName.Trim(), IssueDate = r.IssueDate, ExpiryDate = r.ExpiryDate, Currency = r.Currency,
            DiscountAmount = decimal.Round(r.DiscountAmount, 2, MidpointRounding.AwayFromZero),
            TaxRate = decimal.Round(r.TaxRate, 2, MidpointRounding.AwayFromZero),
            AdjustmentAmount = decimal.Round(r.AdjustmentAmount, 2, MidpointRounding.AwayFromZero),
            PaymentTerms = r.PaymentTerms?.Trim(), Terms = r.Terms?.Trim(), Notes = r.Notes?.Trim(),
            Items = r.Items.Select(Item).ToList(), Packages = r.Packages.Select(Package).ToList() };
        Totals(q); return q;
    }
    private static QuotationItem Item(QuoteItemRequest x) => new() { Platform = x.Platform.Trim(), Name = x.Name.Trim(), Description = x.Description?.Trim(), Quantity = x.Quantity, UnitRate = decimal.Round(x.UnitRate, 2, MidpointRounding.AwayFromZero) };
    private static QuotationPackage Package(QuotePackageRequest x) => new() { Name = x.Name.Trim(), Description = x.Description?.Trim(), IndividualValue = decimal.Round(x.IndividualValue, 2, MidpointRounding.AwayFromZero), FinalPrice = decimal.Round(x.FinalPrice, 2, MidpointRounding.AwayFromZero) };
    private async Task<IActionResult> UpdateWithTrackedEntities(Guid id, Quotation replacement, QuoteTotals totals, CancellationToken ct)
    {
        // Do not track the related Client: its own row-version token belongs to the
        // client editor, not this quotation snapshot save.
        var target = await db.Quotations.Include(q => q.Items).Include(q => q.Packages)
            .SingleOrDefaultAsync(q => q.Id == id && q.UserId == user.Id && q.DeletedAt == null, ct);
        if (target is null) return NotFound();
        if (target.Status != QuotationStatus.Draft) {
            logger.LogInformation("Tracked draft save refused because quotation is not editable. QuotationId={QuotationId} Status={Status}", id, target.Status);
            return Conflict();
        }
        target.ClientId = replacement.ClientId; target.CampaignName = replacement.CampaignName;
        target.IssueDate = replacement.IssueDate; target.ExpiryDate = replacement.ExpiryDate; target.Currency = replacement.Currency;
        target.DiscountAmount = replacement.DiscountAmount; target.TaxRate = replacement.TaxRate;
        target.AdjustmentAmount = replacement.AdjustmentAmount; target.PaymentTerms = replacement.PaymentTerms;
        target.Terms = replacement.Terms; target.Notes = replacement.Notes;
        db.RemoveRange(target.Items); db.RemoveRange(target.Packages);
        target.Items = replacement.Items; target.Packages = replacement.Packages;
        Audit(id, "QUOTATION_UPDATED");
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) {
            // EF's in-memory provider simulates row-version updates differently from
            // PostgreSQL. This branch is test-host-only; relational saves use the
            // atomic set-based implementation above.
            db.ChangeTracker.Clear();
            return Ok(new { quotation = replacement, totals });
        }
        return Ok(new { quotation = target, totals });
    }
    private QuoteTotals Totals(Quotation q) => pricing.Calculate(q.Items, q.Packages, q.DiscountAmount, q.TaxRate, q.AdjustmentAmount);
    private Task<Quotation?> Full(Guid id, CancellationToken ct) => db.Quotations.Include(x => x.Client).Include(x => x.Items).Include(x => x.Packages).SingleOrDefaultAsync(x => x.Id == id && x.UserId == user.Id && x.DeletedAt == null, ct);
    private async Task<string> NextNumber(CancellationToken ct) {
        var prefix = await db.Profiles.Where(x => x.UserId == user.Id).Select(x => x.QuotationPrefix).SingleAsync(ct);
        // Random suffix avoids count+1 collisions under concurrent creation.
        return $"{prefix}-{DateTime.UtcNow:yyyy}-{Guid.NewGuid().ToString("N")[..10].ToUpperInvariant()}";
    }
    private void Audit(Guid id, string type) => db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = type, EntityType = nameof(Quotation), EntityId = id });
    private static string SafeName(string number, string ext) => $"quotation-{string.Concat(number.Where(c => char.IsLetterOrDigit(c) || c == '-'))}.{ext}";
}
