using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using QuoteVoice.Api.Application;
using QuoteVoice.Api.Contracts;
using QuoteVoice.Api.Infrastructure;

namespace QuoteVoice.Api.Controllers;

[ApiController, Route("api/v1/auth")]
public sealed class AuthController(IAuthService auth, AppDbContext db, ICurrentUser user, IConfiguration configuration) : ControllerBase
{
    [HttpPost("register"), EnableRateLimiting("auth")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken ct)
    {
        var tokens = await auth.Register(request.Email, request.Password, request.DisplayName, ct);
        SetSession(tokens);
        return StatusCode(201, new { success = true });
    }

    [HttpPost("login"), EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        try {
            SetSession(await auth.Login(request.Email, request.Password, ct));
            return Ok(new { success = true });
        } catch (UnauthorizedAccessException) {
            return Unauthorized(ApiErrors.Body(HttpContext, "UNAUTHORIZED", "Email or password is incorrect."));
        }
    }

    [HttpPost("refresh"), EnableRateLimiting("auth")]
    public async Task<IActionResult> Refresh(CancellationToken ct)
    {
        if (!Request.Cookies.TryGetValue("qv_refresh", out var token)) return Unauthorized();
        SetSession(await auth.Refresh(token, ct));
        return Ok(new { success = true });
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        try {
            if (Request.Cookies.TryGetValue("qv_refresh", out var token)) await auth.Revoke(token, ct);
        } finally {
            Response.Cookies.Delete("qv_access", CookieOptions(DateTimeOffset.UnixEpoch));
            Response.Cookies.Delete("qv_refresh", CookieOptions(DateTimeOffset.UnixEpoch));
        }
        return NoContent();
    }

    [Authorize, HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var account = await db.Users.AsNoTracking().Where(x => x.Id == user.Id)
            .Select(x => new { x.Id, x.DisplayName, x.Email, x.EmailVerified }).SingleAsync(ct);
        return Ok(account);
    }

    private CookieOptions CookieOptions(DateTimeOffset expires) => new() {
        HttpOnly = true, Secure = configuration.GetValue("Auth:SecureCookies", !HttpContext.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment()),
        SameSite = SameSiteMode.Strict, Path = "/api", Expires = expires, IsEssential = true
    };

    private void SetSession(AuthTokens tokens)
    {
        Response.Cookies.Append("qv_access", tokens.AccessToken, CookieOptions(tokens.ExpiresAt));
        Response.Cookies.Append("qv_refresh", tokens.RefreshToken, CookieOptions(DateTimeOffset.UtcNow.AddDays(configuration.GetValue("Jwt:RefreshTokenDays", 14))));
    }
}

