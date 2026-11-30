using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace QuoteVoice.Api.Infrastructure;

public static class ApiErrors
{
    public static object Body(HttpContext context, string code, string message) =>
        new { success = false, error = new { code, message }, requestId = context.TraceIdentifier };

    public static (int Status, string Code, string Message) Classify(Exception? error) => error switch
    {
        UnauthorizedAccessException => (401, "UNAUTHORIZED", "Please sign in to continue."),
        KeyNotFoundException => (404, "NOT_FOUND", "The requested item could not be found."),
        ArgumentException => (400, "VALIDATION_ERROR", "Please check the information you entered."),
        QuoteVoice.Api.Application.LogoStorageNotConfiguredException => (503, "LOGO_STORAGE_UNAVAILABLE", "Logo uploads are not configured yet."),
        Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException => (409, "CONFLICT", "This item changed. Refresh the page and try again."),
        _ => (500, "INTERNAL_ERROR", "Something went wrong. Please try again shortly.")
    };
}

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        var (status, code, message) = ApiErrors.Classify(exception);
        // Do not log exception messages: providers can include credentials, SQL or submitted values.
        // The exception types are enough to diagnose a broken local dependency without
        // disclosing implementation data to the client or log stream.
        logger.LogWarning("Request failed. RequestId={RequestId} ExceptionType={ExceptionType} RootExceptionType={RootExceptionType} Status={Status}",
            context.TraceIdentifier, exception.GetType().Name, exception.GetBaseException().GetType().Name, status);
        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(ApiErrors.Body(context, code, message), cancellationToken);
        return true;
    }
}

// Normalize string/ProblemDetails errors from older controllers too.
public sealed class SafeErrorResultFilter : Microsoft.AspNetCore.Mvc.Filters.IResultFilter
{
    public void OnResultExecuting(Microsoft.AspNetCore.Mvc.Filters.ResultExecutingContext context)
    {
        if (context.Result is ObjectResult { StatusCode: >= 400 } result)
        {
            var status = result.StatusCode!.Value;
            var code = status switch { 400 => "VALIDATION_ERROR", 401 => "UNAUTHORIZED", 404 => "NOT_FOUND", 409 => "CONFLICT", _ => "REQUEST_ERROR" };
            var message = status switch { 400 => "Please check the information you entered.", 401 => "Email or password is incorrect.", 404 => "The requested item could not be found.", 409 => "We couldn't save this change. Refresh and try again.", _ => "We couldn't complete this request. Please try again." };
            result.Value = ApiErrors.Body(context.HttpContext, code, message);
        }
    }
    public void OnResultExecuted(Microsoft.AspNetCore.Mvc.Filters.ResultExecutedContext context) { }
}
