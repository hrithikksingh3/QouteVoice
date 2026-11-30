using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using QuoteVoice.Api.Application;
using QuoteVoice.Api.Domain;
using QuoteVoice.Api.Infrastructure;
using Xunit;

namespace QuoteVoice.Api.Tests;

public sealed class RecordingEmail : IEmailService
{
    public List<(string Message, int Attachments, string Key)> Sent { get; } = [];
    public Task<string> SendAsync(string recipient, string subject, string message,
        IReadOnlyList<(string Name, byte[] Bytes, string ContentType)> attachments, string idempotencyKey, CancellationToken ct)
    {
        Sent.Add((message, attachments.Count, idempotencyKey));
        return Task.FromResult("test-message-" + Sent.Count);
    }
}

public sealed class WorkflowHttpTests
{
    private static HttpClient Client(ApiFactory factory) => factory.CreateClient(new WebApplicationFactoryClientOptions {
        BaseAddress = new Uri("https://localhost"), HandleCookies = true, AllowAutoRedirect = false
    });
    private static async Task<JsonElement> Post(HttpClient c, string path, object data)
    {
        var response = await c.PostAsJsonAsync("/api/v1/" + path, data);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>());
    }
    private static Task<JsonElement> Register(HttpClient c, string email) => Post(c,"auth/register",new {
        email, password="a-strong-test-passphrase",displayName="Creator test"
    });

    [Fact]
    public void Draft_quotations_do_not_use_xmin_as_a_concurrency_token()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase("quotation-model-" + Guid.NewGuid())
            .Options;
        using var db = new AppDbContext(options);

        // Autosave is snapshot-based: an older save must not turn into a 409 solely
        // because PostgreSQL updated xmin after a prior save from the same browser.
        var version = db.Model.FindEntityType(typeof(Quotation))!
            .FindProperty(nameof(OwnedEntity.Version));

        Assert.Null(version);
    }

    [Fact]
    public async Task Full_workflow_generates_real_documents_sends_attachments_and_isolates_users()
    {
        await using var factory = new ApiFactory(); using var a = Client(factory); using var b = Client(factory);
        await Register(a,"a@example.test"); await Register(b,"b@example.test");
        var profile = await a.PutAsJsonAsync("/api/v1/profile", new {
            name="Creator",businessName="Studio",currency="INR",timezone="Asia/Kolkata",quotationPrefix="STUDIO",
            brandColor="#6854D9",defaultTerms="Approval before publication",defaultPaymentTerms="50% advance"
        });
        profile.EnsureSuccessStatusCode();
        var client=await Post(a,"clients",new {name="Client",company="=Untrusted text",email="client@example.test"});
        var clientId=client.GetProperty("id").GetGuid();
        var deliverable=await Post(a,"deliverables",new {platform="YouTube",name="Short",defaultRate=125.50m,currency="INR",active=true});
        var d=deliverable.GetProperty("id").GetGuid();
        var package=await Post(a,"packages",new {name="Launch",active=true,discountAmount=1m,items=new[]{new {deliverableId=d,quantity=2}}});
        var p=package.GetProperty("id").GetGuid();
        var quoteRequest=new {clientId,campaignName="Launch campaign",issueDate="2026-10-08",expiryDate="2026-11-08",currency="INR",
            discountAmount=10m,taxRate=18m,adjustmentAmount=5m,paymentTerms="50% advance",terms="Approval required",notes="Test",
            items=new[]{new {platform="YouTube",name="=not a formula",quantity=2,unitRate=125.50m}},
            packages=new[]{new {name="Launch",individualValue=251m,finalPrice=250m}}};
        var quote=await Post(a,"quotations",quoteRequest); var id=quote.GetProperty("id").GetGuid();
        Assert.StartsWith("STUDIO-",quote.GetProperty("number").GetString());
        Assert.Equal(585.28m,quote.GetProperty("totals").GetProperty("total").GetDecimal());
        Assert.Equal(HttpStatusCode.NotFound,(await b.GetAsync($"/api/v1/quotations/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await b.GetAsync($"/api/v1/clients/{clientId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await b.DeleteAsync($"/api/v1/packages/{p}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await b.PutAsJsonAsync($"/api/v1/quotations/{id}",quoteRequest)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await b.PostAsync($"/api/v1/quotations/{id}/generate/pdf",null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await a.PostAsync($"/api/v1/quotations/{id}/generate/exe",null)).StatusCode);
        // Autosave can send the same full draft more than once. Both writes must be accepted.
        Assert.Equal(HttpStatusCode.OK,(await a.PutAsJsonAsync($"/api/v1/quotations/{id}",quoteRequest)).StatusCode);
        Assert.Equal(HttpStatusCode.OK,(await a.PutAsJsonAsync($"/api/v1/quotations/{id}",quoteRequest)).StatusCode);
        var before=await a.GetFromJsonAsync<JsonElement>($"/api/v1/quotations/{id}");
        Assert.Equal("Draft",before.GetProperty("quotation").GetProperty("status").GetString());
        var pdf=await a.PostAsync($"/api/v1/quotations/{id}/generate/pdf",null);pdf.EnsureSuccessStatusCode();
        Assert.Equal("application/pdf",pdf.Content.Headers.ContentType?.MediaType);
        var pdfBytes=await pdf.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF",System.Text.Encoding.ASCII.GetString(pdfBytes[..4]));
        var visualQaOutput=Environment.GetEnvironmentVariable("QUOTEVOICE_PDF_QA_OUTPUT");
        if (!string.IsNullOrWhiteSpace(visualQaOutput)) { Directory.CreateDirectory(Path.GetDirectoryName(visualQaOutput)!); await File.WriteAllBytesAsync(visualQaOutput,pdfBytes); }
        var excel=await a.PostAsync($"/api/v1/quotations/{id}/generate/xlsx",null);excel.EnsureSuccessStatusCode();
        using var stream=new MemoryStream(await excel.Content.ReadAsByteArrayAsync());using var workbook=new XLWorkbook(stream);
        Assert.Equal(4,workbook.Worksheets.Count);
        Assert.False(workbook.Worksheet("Deliverables").Cell("B2").HasFormula);
        Assert.Contains("not a formula",workbook.Worksheet("Deliverables").Cell("B2").GetString());
        Assert.Equal(585.28m,workbook.Worksheet("Quotation Summary").Cell("B15").GetValue<decimal>());
        var send=new {recipient="client@example.test",subject="Your quotation",message="Please review",includeExcel=true,idempotencyKey="stable-key"};
        var sent=await Post(a,$"quotations/{id}/send",send);Assert.Equal("sent",sent.GetProperty("status").GetString());
        await Post(a,$"quotations/{id}/send",send);
        var fake=factory.Services.GetRequiredService<RecordingEmail>();Assert.Single(fake.Sent);Assert.Equal(2,fake.Sent[0].Attachments);
        await Post(a,$"quotations/{id}/status",new {status="Accepted"});
        (await a.PostAsync($"/api/v1/quotations/{id}/generate/pdf",null)).EnsureSuccessStatusCode();
        var final=await a.GetFromJsonAsync<JsonElement>($"/api/v1/quotations/{id}");
        Assert.Equal("Accepted",final.GetProperty("quotation").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict,(await a.PutAsJsonAsync($"/api/v1/quotations/{id}",quoteRequest)).StatusCode);
        var history=await a.GetFromJsonAsync<JsonElement>($"/api/v1/quotations/{id}/history");Assert.True(history.GetArrayLength()>=4);
        var duplicate=await a.PostAsync($"/api/v1/quotations/{id}/duplicate",null);Assert.Equal(HttpStatusCode.Created,duplicate.StatusCode);
    }

    [Fact]
    public async Task Password_reset_is_single_use_and_invalidates_sessions()
    {
        await using var factory=new ApiFactory();using var client=Client(factory);
        await Register(client,"reset@example.test");
        await Post(client,"auth/forgot-password",new {email="reset@example.test"});
        var message=factory.Services.GetRequiredService<RecordingEmail>().Sent.Single().Message;
        var token=Uri.UnescapeDataString(message.Split("#token=")[1].Split('\n')[0]);
        await Post(client,"auth/reset-password",new {token,password="new-strong-passphrase"});
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/v1/auth/reset-password",new {token,password="another-passphrase"})).StatusCode);
        await Post(client,"auth/login",new {email="reset@example.test",password="new-strong-passphrase"});
        (await client.PostAsync("/api/v1/auth/request-verification",null)).EnsureSuccessStatusCode();
        var verification=factory.Services.GetRequiredService<RecordingEmail>().Sent.Last().Message;
        var verifyToken=Uri.UnescapeDataString(verification.Split("#token=")[1].Split('\n')[0]);
        await Post(client,"auth/verify-email",new {token=verifyToken});
        var me=await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/me");Assert.True(me.GetProperty("emailVerified").GetBoolean());
    }

    [Fact]
    public async Task Anonymous_requests_and_excess_auth_attempts_are_rejected()
    {
        await using var factory=new ApiFactory();using var c=Client(factory);
        Assert.Equal(HttpStatusCode.Unauthorized,(await c.GetAsync("/api/v1/clients")).StatusCode);
        HttpStatusCode last=0;
        for(var i=0;i<21;i++)last=(await c.PostAsJsonAsync("/api/v1/auth/login",new {email="bad",password="short"})).StatusCode;
        Assert.Equal(HttpStatusCode.TooManyRequests,last);
    }

    [Fact]
    public async Task Catalog_resources_support_edit_archive_and_client_history()
    {
        await using var factory=new ApiFactory();using var client=Client(factory);using var other=Client(factory);
        await Register(client,"crud@example.test");await Register(other,"other@example.test");
        var c=await Post(client,"clients",new {name="Old client",email="client@example.test"});var id=c.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/v1/clients/{id}",new {name="Updated client",email="updated@example.test",address="Business address",notes="New notes"})).EnsureSuccessStatusCode();
        var updated=await client.GetFromJsonAsync<JsonElement>($"/api/v1/clients/{id}");Assert.Equal("Updated client",updated.GetProperty("name").GetString());
        Assert.Equal(HttpStatusCode.NotFound,(await other.DeleteAsync($"/api/v1/clients/{id}")).StatusCode);
        var d=await Post(client,"deliverables",new {platform="YouTube",name="Short",defaultRate=100,currency="INR",active=true});var did=d.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/v1/deliverables/{did}",new {platform="YouTube",name="Updated short",defaultRate=200,currency="INR",active=true})).EnsureSuccessStatusCode();
        var p=await Post(client,"packages",new {name="Package",active=true,discountAmount=0,items=new[]{new{deliverableId=did,quantity=1}}});var pid=p.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/v1/packages/{pid}",new {name="Updated package",active=false,discountAmount=20,items=new[]{new{deliverableId=did,quantity=2,unitRate=150}}})).EnsureSuccessStatusCode();
        var pack=await client.GetFromJsonAsync<JsonElement>($"/api/v1/packages/{pid}");Assert.Equal("Updated package",pack.GetProperty("name").GetString());Assert.False(pack.GetProperty("active").GetBoolean());
        (await client.DeleteAsync($"/api/v1/packages/{pid}")).EnsureSuccessStatusCode();Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync($"/api/v1/packages/{pid}")).StatusCode);
        (await client.DeleteAsync($"/api/v1/deliverables/{did}")).EnsureSuccessStatusCode();
        var catalog=await client.GetFromJsonAsync<JsonElement>("/api/v1/deliverables");Assert.Empty(catalog.EnumerateArray());
        (await client.DeleteAsync($"/api/v1/clients/{id}")).EnsureSuccessStatusCode();Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync($"/api/v1/clients/{id}")).StatusCode);
        var platform=await Post(client,"social-platforms",new {name="Podcast",active=true});var platformId=platform.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/v1/social-platforms/{platformId}",new {name="Newsletter",active=true})).EnsureSuccessStatusCode();
        var social=await Post(client,"social-profiles",new {platform="Newsletter",handle="old-handle"});var sid=social.GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/v1/social-profiles/{sid}",new {platform="Newsletter",handle="new-handle"})).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/v1/social-profiles/{sid}")).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/v1/social-platforms/{platformId}")).EnsureSuccessStatusCode();
    }

    [Fact]
    public void Pricing_rejects_negative_rates_packages_empty_quotes_and_negative_totals()
    {
        var pricing=new PricingService();
        Assert.Throws<ArgumentException>(()=>pricing.Calculate([new(){Quantity=1,UnitRate=-1}],[],0,0,0));
        Assert.Throws<ArgumentException>(()=>pricing.Calculate([],[new(){FinalPrice=-1}],0,0,0));
        Assert.Throws<ArgumentException>(()=>pricing.Calculate([],[],0,0,0));
        Assert.Throws<ArgumentException>(()=>pricing.Calculate([new(){Quantity=1,UnitRate=10}],[],0,0,-11));
    }
}
