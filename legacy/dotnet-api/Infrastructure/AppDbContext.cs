using Microsoft.EntityFrameworkCore;
using QuoteVoice.Api.Domain;

namespace QuoteVoice.Api.Infrastructure;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>(); public DbSet<RefreshSession> RefreshSessions => Set<RefreshSession>();
    public DbSet<CreatorProfile> Profiles => Set<CreatorProfile>(); public DbSet<Client> Clients => Set<Client>();
    public DbSet<Deliverable> Deliverables => Set<Deliverable>(); public DbSet<ServicePackage> Packages => Set<ServicePackage>();
    public DbSet<SocialPlatform> SocialPlatforms => Set<SocialPlatform>(); public DbSet<SocialProfile> SocialProfiles => Set<SocialProfile>();
    public DbSet<Quotation> Quotations => Set<Quotation>(); public DbSet<AuditEvent> AuditEvents => Set<AuditEvent>(); public DbSet<EmailDelivery> EmailDeliveries => Set<EmailDelivery>();
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>().Property(x => x.PasswordHash).IsConcurrencyToken();
        b.Entity<RefreshSession>().Property(x => x.RevokedAt).IsConcurrencyToken();
        b.Entity<User>().HasIndex(x => x.Email).IsUnique(); b.Entity<RefreshSession>().HasIndex(x => x.TokenHash).IsUnique();
        b.Entity<CreatorProfile>().HasIndex(x => x.UserId).IsUnique(); b.Entity<Client>().HasIndex(x => new { x.UserId, x.Name });
        b.Entity<Deliverable>().HasIndex(x => new { x.UserId, x.Platform, x.Active }); b.Entity<Quotation>().HasIndex(x => new { x.UserId, x.Number }).IsUnique();
        b.Entity<SocialPlatform>().HasIndex(x => new { x.UserId, x.Name }).IsUnique(); b.Entity<SocialProfile>().HasIndex(x => new { x.UserId, x.Platform });
        b.Entity<Quotation>().HasIndex(x => new { x.UserId, x.Status, x.CreatedAt }); b.Entity<EmailDelivery>().HasIndex(x => x.IdempotencyKey).IsUnique();
        // Draft quotations are saved as complete snapshots. Applying xmin concurrency to
        // them turns harmless delayed autosaves into user-visible conflicts, so their
        // server-authorized writes deliberately use last-save-wins semantics instead.
        foreach (var type in b.Model.GetEntityTypes().Where(t => typeof(OwnedEntity).IsAssignableFrom(t.ClrType) && t.ClrType != typeof(Quotation)))
        { b.Entity(type.ClrType).Property(nameof(OwnedEntity.Version)).IsRowVersion(); }
        b.Entity<Quotation>().Ignore(x => x.Version);
        b.Entity<Deliverable>().Property(x => x.DefaultRate).HasPrecision(18, 2); b.Entity<ServicePackage>().Property(x => x.CustomPrice).HasPrecision(18, 2); b.Entity<ServicePackage>().Property(x => x.DiscountAmount).HasPrecision(18, 2);
        b.Entity<PackageItem>().Property(x => x.UnitRate).HasPrecision(18, 2); b.Entity<Quotation>().Property(x => x.DiscountAmount).HasPrecision(18, 2); b.Entity<Quotation>().Property(x => x.TaxRate).HasPrecision(5, 2); b.Entity<Quotation>().Property(x => x.AdjustmentAmount).HasPrecision(18, 2);
        b.Entity<QuotationItem>().Property(x => x.UnitRate).HasPrecision(18, 2); b.Entity<QuotationPackage>().Property(x => x.IndividualValue).HasPrecision(18, 2); b.Entity<QuotationPackage>().Property(x => x.FinalPrice).HasPrecision(18, 2);
        b.Entity<ServicePackage>().HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ServicePackageId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<Quotation>().HasMany(x => x.Items).WithOne().HasForeignKey(x => x.QuotationId).OnDelete(DeleteBehavior.Cascade); b.Entity<Quotation>().HasMany(x => x.Packages).WithOne().HasForeignKey(x => x.QuotationId).OnDelete(DeleteBehavior.Cascade);
    }
    public override Task<int> SaveChangesAsync(CancellationToken ct = default)
    { foreach (var e in ChangeTracker.Entries<OwnedEntity>().Where(e => e.State == EntityState.Modified)) e.Entity.UpdatedAt = DateTimeOffset.UtcNow; return base.SaveChangesAsync(ct); }
}

