using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using QuoteVoice.Api.Application;
using QuoteVoice.Api.Domain;
using QuoteVoice.Api.Infrastructure;

namespace QuoteVoice.Api.Controllers;

public sealed record RecoveryRequest([Required, EmailAddress, StringLength(254)] string Email);
public sealed record ResetRequest([Required, StringLength(4000)] string Token, [Required, MinLength(12), MaxLength(128)] string Password);
public sealed record VerifyRequest([Required, StringLength(4000)] string Token);

[ApiController, Route("api/v1/auth"), EnableRateLimiting("auth")]
public sealed class AccountRecoveryController(AppDbContext db, IDataProtectionProvider protection,
    IEmailService email, ICurrentUser current, IConfiguration config, ILogger<AccountRecoveryController> log) : ControllerBase
{
    private sealed record Ticket(Guid UserId, string Fingerprint);
    private static string Fingerprint(User user) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(user.PasswordHash)));

    [HttpPost("forgot-password")]
    public async Task<IActionResult> Forgot(RecoveryRequest request, CancellationToken ct)
    {
        var user = await db.Users.SingleOrDefaultAsync(x => x.Email == request.Email.Trim().ToLowerInvariant(), ct);
        if (user is not null) await SendLink(user, "password-reset", "reset-password", "Reset your QuoteVoice password", ct);
        // Same response whether the account exists or delivery is temporarily unavailable.
        return Ok(new { success = true });
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> Reset(ResetRequest request, CancellationToken ct)
    {
        var user = await ReadTicket(request.Token, "password-reset", ct);
        if (user is null) return BadRequest();
        user.PasswordHash = PasswordSecurity.Hash(request.Password);
        user.FailedLoginCount = 0; user.LockedUntil = null;
        foreach (var session in await db.RefreshSessions.Where(x => x.UserId == user.Id && x.RevokedAt == null).ToListAsync(ct))
            session.RevokedAt = DateTimeOffset.UtcNow;
        db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "PASSWORD_RESET" });
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true });
    }

    [Authorize, HttpPost("request-verification")]
    public async Task<IActionResult> RequestVerification(CancellationToken ct)
    {
        var user = await db.Users.SingleAsync(x => x.Id == current.Id, ct);
        if (!user.EmailVerified) await SendLink(user, "email-verification", "verify-email", "Verify your QuoteVoice email", ct);
        return Ok(new { success = true });
    }

    [HttpPost("verify-email")]
    public async Task<IActionResult> Verify(VerifyRequest request, CancellationToken ct)
    {
        var user = await ReadTicket(request.Token, "email-verification", ct);
        if (user is null) return BadRequest();
        user.EmailVerified = true;
        db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "EMAIL_VERIFIED" });
        await db.SaveChangesAsync(ct); return Ok(new { success = true });
    }

    private async Task<User?> ReadTicket(string token, string purpose, CancellationToken ct)
    {
        Ticket? ticket;
        try { ticket = JsonSerializer.Deserialize<Ticket>(protection.CreateProtector("QuoteVoice", purpose).ToTimeLimitedDataProtector().Unprotect(token)); }
        catch (Exception ex) when (ex is CryptographicException or JsonException or FormatException) { return null; }
        if (ticket is null) return null;
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == ticket.UserId, ct);
        return user is not null && Fingerprint(user) == ticket.Fingerprint ? user : null;
    }

    private async Task SendLink(User user, string purpose, string page, string subject, CancellationToken ct)
    {
        var token = protection.CreateProtector("QuoteVoice", purpose).ToTimeLimitedDataProtector()
            .Protect(JsonSerializer.Serialize(new Ticket(user.Id, Fingerprint(user))), TimeSpan.FromMinutes(30));
        var origin = config["Web:Origin"] ?? "http://localhost:3000";
        // Fragment keeps the token out of request URLs, proxy access logs and Referer headers.
        var link = origin.TrimEnd('/') + "/" + page + "#token=" + Uri.EscapeDataString(token);
        try { await email.SendAsync(user.Email, subject, $"Use this link within 30 minutes:\n{link}\n\nIf you did not request this, ignore this message.", [], Guid.NewGuid().ToString("N"), ct); }
        catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning("Account email delivery failed. Type={Type}", ex.GetType().Name); }
    }
}
