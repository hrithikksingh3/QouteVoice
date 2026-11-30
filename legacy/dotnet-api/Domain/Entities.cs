namespace QuoteVoice.Api.Domain;

public abstract class OwnedEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DeletedAt { get; set; }
    public uint Version { get; set; }
}

public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public bool EmailVerified { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RefreshSession
{
    public Guid Id { get; set; } = Guid.NewGuid(); public Guid UserId { get; set; }
    public string TokenHash { get; set; } = string.Empty; public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}

public sealed class CreatorProfile : OwnedEntity
{
    public string Name { get; set; } = string.Empty; public string? BusinessName { get; set; }
    public string? Phone { get; set; } public string? Website { get; set; } public string? Address { get; set; }
    public string? TaxIdentifier { get; set; } public string Currency { get; set; } = "INR";
    public string Timezone { get; set; } = "Asia/Kolkata"; public string QuotationPrefix { get; set; } = "QV-Q";
    public string? DefaultTerms { get; set; } public string? DefaultPaymentTerms { get; set; }
    public string BrandColor { get; set; } = "#4F46E5"; public string? LogoUrl { get; set; }
}

public sealed class Client : OwnedEntity
{
    public string Name { get; set; } = string.Empty; public string? Company { get; set; }
    public string? Email { get; set; } public string? Phone { get; set; } public string? Address { get; set; }
    public string? TaxInformation { get; set; } public string? Notes { get; set; } public string? LogoUrl { get; set; }
}

public sealed class Deliverable : OwnedEntity
{
    public string Platform { get; set; } = string.Empty; public string Name { get; set; } = string.Empty;
    public string? Description { get; set; } public decimal DefaultRate { get; set; }
    public string Currency { get; set; } = "INR"; public bool Active { get; set; } = true; public int DisplayOrder { get; set; }
    public int? DurationMinutes { get; set; } public int? RevisionCount { get; set; } public string? Notes { get; set; }
}

public sealed class SocialPlatform : OwnedEntity
{
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int DisplayOrder { get; set; }
}
public sealed class SocialProfile : OwnedEntity
{
    public string Platform { get; set; } = string.Empty;
    public string Handle { get; set; } = string.Empty;
    public string? Url { get; set; }
}

public sealed class ServicePackage : OwnedEntity
{
    public string Name { get; set; } = string.Empty; public string? Description { get; set; }
    public decimal? CustomPrice { get; set; } public decimal DiscountAmount { get; set; } public bool Active { get; set; } = true;
    public List<PackageItem> Items { get; set; } = [];
}
public sealed class PackageItem { public Guid Id { get; set; } = Guid.NewGuid(); public Guid ServicePackageId { get; set; } public Guid DeliverableId { get; set; } public int Quantity { get; set; } = 1; public decimal UnitRate { get; set; } public Deliverable? Deliverable { get; set; } }

public enum QuotationStatus { Draft, Generated, Sent, Viewed, Accepted, Rejected, Expired, Cancelled }
public sealed class Quotation : OwnedEntity
{
    public string Number { get; set; } = string.Empty; public Guid ClientId { get; set; } public Client? Client { get; set; }
    public string CampaignName { get; set; } = string.Empty; public DateOnly IssueDate { get; set; } = DateOnly.FromDateTime(DateTime.UtcNow);
    public DateOnly ExpiryDate { get; set; } public string Currency { get; set; } = "INR"; public QuotationStatus Status { get; set; } = QuotationStatus.Draft;
    public decimal DiscountAmount { get; set; } public decimal TaxRate { get; set; } public decimal AdjustmentAmount { get; set; }
    public string? PaymentTerms { get; set; } public string? Terms { get; set; } public string? Notes { get; set; }
    public List<QuotationItem> Items { get; set; } = []; public List<QuotationPackage> Packages { get; set; } = [];
}
public sealed class QuotationItem { public Guid Id { get; set; } = Guid.NewGuid(); public Guid QuotationId { get; set; } public string Platform { get; set; } = string.Empty; public string Name { get; set; } = string.Empty; public string? Description { get; set; } public int Quantity { get; set; } public decimal UnitRate { get; set; } }
public sealed class QuotationPackage { public Guid Id { get; set; } = Guid.NewGuid(); public Guid QuotationId { get; set; } public string Name { get; set; } = string.Empty; public string? Description { get; set; } public decimal IndividualValue { get; set; } public decimal FinalPrice { get; set; } }
public sealed class AuditEvent { public Guid Id { get; set; } = Guid.NewGuid(); public Guid? UserId { get; set; } public string Type { get; set; } = string.Empty; public string? EntityType { get; set; } public Guid? EntityId { get; set; } public string? Metadata { get; set; } public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow; }
public sealed class EmailDelivery { public Guid Id { get; set; } = Guid.NewGuid(); public Guid QuotationId { get; set; } public string IdempotencyKey { get; set; } = string.Empty; public string Recipient { get; set; } = string.Empty; public string Status { get; set; } = "pending"; public string? ProviderMessageId { get; set; } public string? FailureReason { get; set; } public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow; }
