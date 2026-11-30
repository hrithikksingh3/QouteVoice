using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using QuoteVoice.Api.Infrastructure;
using Xunit;

namespace QuoteVoice.Api.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string databaseName = "auth-tests-" + Guid.NewGuid();
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:DefaultConnection", "Host=localhost;Database=test;Username=test;Password=test");
        builder.UseSetting("Jwt:Key", "test-only-signing-key-with-at-least-sixty-four-characters-00000000000");
        builder.UseSetting("Jwt:Issuer", "QuoteVoice");
        builder.UseSetting("Jwt:Audience", "QuoteVoice.Web");
        builder.UseSetting("Auth:SecureCookies", "true");
        builder.ConfigureServices(services => {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.RemoveAll<AppDbContext>();
            services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(databaseName));
            services.RemoveAll<QuoteVoice.Api.Application.IEmailService>();
            services.AddSingleton<RecordingEmail>();
            services.AddSingleton<QuoteVoice.Api.Application.IEmailService>(provider => provider.GetRequiredService<RecordingEmail>());
            services.AddControllers().AddApplicationPart(typeof(FaultProbeController).Assembly);
        });
    }
}

// Only discovered in the test host. Never compiled into the API application.
[ApiController, Route("test/fault")]
public sealed class FaultProbeController : ControllerBase
{
    [HttpGet] public IActionResult Get() =>
        throw new InvalidOperationException("Secret diagnostic: Host=private-db;Password=do-not-expose;QuoteVoice.Api.Contracts.RegisterRequest");
}

public sealed class AuthHttpTests
{
    private static HttpClient Client(ApiFactory factory) => factory.CreateClient(new WebApplicationFactoryClientOptions {
        BaseAddress = new Uri("https://localhost"), HandleCookies = true, AllowAutoRedirect = false
    });

    [Fact]
    public async Task Registration_login_refresh_and_logout_work_over_http_without_exposing_tokens()
    {
        await using var factory = new ApiFactory();
        using var client = Client(factory);
        var registration = await client.PostAsJsonAsync("/api/v1/auth/register", new {
            email = "creator@example.test", password = "My-test-passphrase-123", displayName = "Test Creator"
        });
        Assert.Equal(HttpStatusCode.Created, registration.StatusCode);
        var body = await registration.Content.ReadAsStringAsync();
        Assert.DoesNotContain("accessToken", body);
        Assert.DoesNotContain("refreshToken", body);
        var cookies = registration.Headers.GetValues("Set-Cookie").ToArray();
        Assert.All(cookies, c => { Assert.Contains("httponly", c.ToLowerInvariant()); Assert.Contains("secure", c.ToLowerInvariant()); Assert.Contains("samesite=strict", c.ToLowerInvariant()); });
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/auth/refresh", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/v1/auth/logout", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        var bad = await client.PostAsJsonAsync("/api/v1/auth/login", new { email="creator@example.test",password="wrong-password" });
        Assert.Equal(HttpStatusCode.Unauthorized, bad.StatusCode);
        Assert.DoesNotContain("Exception", await bad.Content.ReadAsStringAsync());
        var login = await client.PostAsJsonAsync("/api/v1/auth/login", new { email="creator@example.test",password="My-test-passphrase-123" });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Invalid_input_returns_safe_validation_error_and_never_record_metadata()
    {
        await using var factory = new ApiFactory();
        using var client = Client(factory);
        foreach (var input in new object[] {
            new { email="bad",password="short",displayName="" },
            new { email="creator@example.test",password="short",displayName="Creator" }
        }) {
            var result = await client.PostAsJsonAsync("/api/v1/auth/register", input);
            Assert.Equal(HttpStatusCode.BadRequest, result.StatusCode);
            var text = await result.Content.ReadAsStringAsync();
            Assert.Contains("VALIDATION_ERROR", text);
            Assert.DoesNotContain("QuoteVoice.Api", text);
            Assert.DoesNotContain("metadata", text);
        }
        var malformed = await client.PostAsync("/api/v1/auth/register", new StringContent("{broken", Encoding.UTF8,"application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
        Assert.DoesNotContain("BytePosition", await malformed.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Internal_exception_details_are_never_in_the_http_response()
    {
        await using var factory = new ApiFactory();
        using var client = Client(factory);
        var result = await client.GetAsync("/test/fault");
        Assert.Equal(HttpStatusCode.InternalServerError, result.StatusCode);
        var body = await result.Content.ReadAsStringAsync();
        Assert.Contains("INTERNAL_ERROR", body);
        Assert.DoesNotContain("Secret", body);
        Assert.DoesNotContain("Password", body);
        Assert.DoesNotContain("InvalidOperationException", body);
        Assert.DoesNotContain("QuoteVoice.Api", body);
    }

    [Fact]
    public async Task Cross_origin_writes_are_rejected()
    {
        await using var factory = new ApiFactory();
        using var client = Client(factory);
        client.DefaultRequestHeaders.Add("Origin", "https://attacker.example");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/v1/auth/login", new { email="a@example.test",password="some-password" })).StatusCode);
    }

    [Fact]
    public async Task Logo_upload_reports_missing_storage_configuration_without_exposing_provider_details()
    {
        await using var factory = new ApiFactory();
        using var client = Client(factory);
        await client.PostAsJsonAsync("/api/v1/auth/register", new { email = "logo@example.test", password = "My-test-passphrase-123", displayName = "Creator" });
        using var form = new MultipartFormDataContent();
        var image = new ByteArrayContent([137, 80, 78, 71, 13, 10, 26, 10, 0]);
        image.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/png");
        form.Add(image, "file", "logo.png");
        var response = await client.PostAsync("/api/v1/profile/logo", form);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("LOGO_STORAGE_UNAVAILABLE", body);
        Assert.DoesNotContain("Cloudinary", body);
        Assert.DoesNotContain("Exception", body);
    }
}
