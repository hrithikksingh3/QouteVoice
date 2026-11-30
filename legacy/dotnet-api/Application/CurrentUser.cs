using System.Security.Claims;
namespace QuoteVoice.Api.Application;
public interface ICurrentUser { Guid Id { get; } }
public sealed class CurrentUser(IHttpContextAccessor http) : ICurrentUser
{
    public Guid Id => Guid.TryParse(http.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : throw new UnauthorizedAccessException();
}

