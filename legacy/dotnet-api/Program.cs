using System.Text;
using System.Threading.RateLimiting;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using QuestPDF.Infrastructure;
using QuoteVoice.Api.Application;
using QuoteVoice.Api.Configuration;
using QuoteVoice.Api.Infrastructure;

DotEnv.LoadFromWorkingDirectory();
var builder = WebApplication.CreateBuilder(args);
// Windows Event Log can be unavailable for a normal developer process. A logging
// provider must never be able to turn an otherwise handled API error into a dropped
// request, so use the portable console provider explicitly.
builder.Logging.ClearProviders();
builder.Logging.AddSimpleConsole(options => options.SingleLine = true);
QuestPDF.Settings.License = LicenseType.Community;
var databaseConnection = DatabaseConnection.Require(builder.Configuration);
builder.Services.AddControllers(options => options.Filters.Add<SafeErrorResultFilter>())
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.Configure<ApiBehaviorOptions>(options =>
    options.InvalidModelStateResponseFactory = context => new BadRequestObjectResult(
        ApiErrors.Body(context.HttpContext, "VALIDATION_ERROR", "Please check the information you entered.")));
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddProblemDetails();
builder.Services.AddHttpContextAccessor();
builder.Services.AddDataProtection();
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(databaseConnection));
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddSingleton<IPricingService, PricingService>();
builder.Services.AddScoped<IQuotationDocumentService, AgencyQuotationDocumentService>();
builder.Services.AddHttpClient("object-storage", client => client.Timeout = TimeSpan.FromSeconds(8));
builder.Services.AddHttpClient<IEmailService, ResendEmailService>(client => {
    client.BaseAddress = new Uri("https://api.resend.com/");
    client.Timeout = TimeSpan.FromSeconds(30);
});
builder.Services.AddScoped<IFileStorage, NeonObjectStorage>();
var key = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(key) || Encoding.UTF8.GetByteCount(key) < 32)
    throw new InvalidOperationException("Configure a JWT signing key of at least 32 bytes.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options => {
    options.TokenValidationParameters = new() {
        ValidateIssuer = true, ValidateAudience = true, ValidateLifetime = true, ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"], ValidAudience = builder.Configuration["Jwt:Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), ClockSkew = TimeSpan.FromSeconds(15)
    };
    options.Events = new JwtBearerEvents {
        OnMessageReceived = context => {
            context.Token = context.Request.Cookies["qv_access"];
            return Task.CompletedTask;
        },
        OnTokenValidated = async context => {
            if (!Guid.TryParse(context.Principal?.FindFirst("sid")?.Value, out var sessionId)) {
                context.Fail("Invalid session."); return;
            }
            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            if (!await db.RefreshSessions.AnyAsync(s => s.Id == sessionId && s.RevokedAt == null
                && s.ExpiresAt > DateTimeOffset.UtcNow, context.HttpContext.RequestAborted))
                context.Fail("Invalid session.");
        },
        OnChallenge = async context => {
            context.HandleResponse();
            context.Response.StatusCode = 401;
            await context.Response.WriteAsJsonAsync(ApiErrors.Body(context.HttpContext, "UNAUTHORIZED", "Please sign in to continue."));
        }
    };
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options => {
    options.RejectionStatusCode = 429;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.Identity?.IsAuthenticated == true ? context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? "user" : context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.OnRejected = async (context, ct) => await context.HttpContext.Response.WriteAsJsonAsync(
        ApiErrors.Body(context.HttpContext, "RATE_LIMITED", "Too many attempts. Please wait a minute and try again."), ct);
});
var origins = (builder.Configuration["Cors:AllowedOrigins"] ?? "http://localhost:3000").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
builder.Services.AddCors(options => options.AddPolicy("web", policy => policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddHealthChecks().AddDbContextCheck<AppDbContext>("database", tags: ["ready"]);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 2 * 1024 * 1024);
var app = builder.Build();
app.UseExceptionHandler();
app.Use(async (context, next) => {
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Cache-Control"] = "no-store";
    // Cookie-authenticated writes must originate from an explicitly allowed web origin.
    if (context.Request.Method is not ("GET" or "HEAD" or "OPTIONS") &&
        context.Request.Headers.TryGetValue("Origin", out var origin) && !origins.Contains(origin.ToString())) {
        context.Response.StatusCode = 403;
        await context.Response.WriteAsJsonAsync(ApiErrors.Body(context, "FORBIDDEN", "This request could not be verified."));
        return;
    }
    await next();
});
app.UseStatusCodePages(async context => {
    var http = context.HttpContext;
    await http.Response.WriteAsJsonAsync(ApiErrors.Body(http, "REQUEST_ERROR", "We couldn't complete this request."));
});
app.UseCors("web");
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });
app.Run();

public partial class Program { }
