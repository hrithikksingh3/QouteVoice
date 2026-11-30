using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using QuoteVoice.Api.Domain;
using QuoteVoice.Api.Infrastructure;

namespace QuoteVoice.Api.Application;
public sealed record AuthTokens(string AccessToken, string RefreshToken, DateTimeOffset ExpiresAt);
public interface IAuthService { Task<AuthTokens> Register(string email, string password, string name, CancellationToken ct); Task<AuthTokens> Login(string email, string password, CancellationToken ct); Task<AuthTokens> Refresh(string token, CancellationToken ct); Task Revoke(string token, CancellationToken ct); }
public sealed class AuthService(AppDbContext db, IConfiguration config) : IAuthService
{
    public async Task<AuthTokens> Register(string email, string password, string name, CancellationToken ct)
    {
        email = email.Trim().ToLowerInvariant(); if (await db.Users.AnyAsync(x => x.Email == email, ct)) throw new ArgumentException("Registration could not be completed.");
        var user = new User { Email = email, DisplayName = name.Trim(), PasswordHash = PasswordSecurity.Hash(password) };
        db.Users.Add(user); db.Profiles.Add(new CreatorProfile { UserId = user.Id, Name = user.DisplayName }); db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "USER_REGISTERED" }); return await CreateTokens(user, ct);
    }
    public async Task<AuthTokens> Login(string email, string password, CancellationToken ct)
    {
        var user = await db.Users.SingleOrDefaultAsync(x => x.Email == email.Trim().ToLowerInvariant(), ct); if (user is null || user.LockedUntil > DateTimeOffset.UtcNow) throw new UnauthorizedAccessException("Invalid email or password.");
        if (!PasswordSecurity.Verify(password, user.PasswordHash)) { user.FailedLoginCount++; if (user.FailedLoginCount >= 8) user.LockedUntil = DateTimeOffset.UtcNow.AddMinutes(15); db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "LOGIN_FAILED" }); await db.SaveChangesAsync(ct); throw new UnauthorizedAccessException("Invalid email or password."); }
        user.FailedLoginCount = 0; user.LockedUntil = null; db.AuditEvents.Add(new AuditEvent { UserId = user.Id, Type = "LOGIN_SUCCESS" }); return await CreateTokens(user, ct);
    }
    public async Task<AuthTokens> Refresh(string token, CancellationToken ct)
    { var session = await db.RefreshSessions.SingleOrDefaultAsync(x => x.TokenHash == Hash(token), ct); if (session is null || session.RevokedAt != null || session.ExpiresAt <= DateTimeOffset.UtcNow) throw new UnauthorizedAccessException("Session expired."); session.RevokedAt = DateTimeOffset.UtcNow; var user = await db.Users.FindAsync([session.UserId], ct) ?? throw new UnauthorizedAccessException(); return await CreateTokens(user, ct); }
    public async Task Revoke(string token, CancellationToken ct) { var session = await db.RefreshSessions.SingleOrDefaultAsync(x => x.TokenHash == Hash(token), ct); if (session is not null) { session.RevokedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(ct); } }
    private async Task<AuthTokens> CreateTokens(User user, CancellationToken ct)
    { var sessionId = Guid.NewGuid(); var now = DateTimeOffset.UtcNow; var minutes = config.GetValue("Jwt:AccessTokenMinutes", 15); var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"] ?? throw new InvalidOperationException("JWT key missing."))); var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256); var access = new JwtSecurityToken(config["Jwt:Issuer"], config["Jwt:Audience"], [new(ClaimTypes.NameIdentifier, user.Id.ToString()), new(ClaimTypes.Email, user.Email), new("sid", sessionId.ToString())], now.UtcDateTime, now.AddMinutes(minutes).UtcDateTime, creds); var refresh = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)); db.RefreshSessions.Add(new RefreshSession { Id = sessionId, UserId = user.Id, TokenHash = Hash(refresh), ExpiresAt = now.AddDays(config.GetValue("Jwt:RefreshTokenDays", 14)) }); await db.SaveChangesAsync(ct); return new(new JwtSecurityTokenHandler().WriteToken(access), refresh, now.AddMinutes(minutes)); }
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
}

