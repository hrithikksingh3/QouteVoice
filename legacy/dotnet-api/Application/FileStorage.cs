using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;

namespace QuoteVoice.Api.Application;

public sealed record StoredFile(string Url, string PublicId);

public sealed class LogoStorageNotConfiguredException : Exception;

public interface IFileStorage
{
    Task<StoredFile> StoreImageAsync(Stream content, string fileName, string contentType, string ownerScope, CancellationToken ct);
    Task<byte[]?> ReadImageAsync(string? url, CancellationToken ct);
}

/// <summary>
/// Stores public brand assets in Neon Object Storage through its S3-compatible API.
/// Storage credentials are read only on the server; browser clients receive a delivery URL.
/// </summary>
public sealed class NeonObjectStorage(IConfiguration config, IHttpClientFactory httpClients) : IFileStorage
{
    private const int MaxBytes = 2 * 1024 * 1024;
    private const long MaxReadBytes = 1_500_000;

    public async Task<StoredFile> StoreImageAsync(Stream content, string fileName, string contentType, string ownerScope, CancellationToken ct)
    {
        if (!AllowedContentTypes.Contains(contentType, StringComparer.OrdinalIgnoreCase))
            throw new ArgumentException("Upload a PNG, JPEG, or WebP image.");

        await using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        if (bytes.Length is 0 or > MaxBytes || !HasImageSignature(bytes, contentType))
            throw new ArgumentException("Upload a valid PNG, JPEG, or WebP image smaller than 2 MB.");

        var settings = ReadSettings();
        var extension = ExtensionFor(contentType, fileName);
        var key = $"quotevoice/{SanitizeScope(ownerScope)}/{Guid.NewGuid():N}{extension}";
        await using var upload = new MemoryStream(bytes, writable: false);
        using var s3 = CreateClient(settings);
        await s3.PutObjectAsync(new PutObjectRequest
        {
            BucketName = settings.Bucket,
            Key = key,
            InputStream = upload,
            ContentType = contentType
        }, ct);

        return new StoredFile(PublicUrl(settings, key), key);
    }

    public async Task<byte[]?> ReadImageAsync(string? url, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;

        StorageSettings settings;
        try { settings = ReadSettings(); }
        catch (LogoStorageNotConfiguredException) { return null; }

        if (!IsPublicObjectUrl(url, settings)) return null;
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        using var response = await httpClients.CreateClient("object-storage").SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength is > MaxReadBytes ||
            response.Content.Headers.ContentType?.MediaType?.StartsWith("image/", StringComparison.OrdinalIgnoreCase) != true)
            return null;

        var bytes = await response.Content.ReadAsByteArrayAsync(ct);
        return bytes.Length > 8 && bytes.Length <= MaxReadBytes && IsSupportedImage(bytes) ? bytes : null;
    }

    private StorageSettings ReadSettings()
    {
        var endpoint = config["AWS_ENDPOINT_URL_S3"];
        var accessKey = config["AWS_ACCESS_KEY_ID"];
        var secret = config["AWS_SECRET_ACCESS_KEY"];
        var bucket = config["NeonStorage:Bucket"];
        var region = config["AWS_REGION"] ?? "us-east-2";
        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var endpointUri) || endpointUri.Scheme != Uri.UriSchemeHttps ||
            string.IsNullOrWhiteSpace(accessKey) || string.IsNullOrWhiteSpace(secret) || string.IsNullOrWhiteSpace(bucket))
            throw new LogoStorageNotConfiguredException();

        return new StorageSettings(endpointUri, bucket.Trim(), accessKey, secret, region);
    }

    private static IAmazonS3 CreateClient(StorageSettings settings) => new AmazonS3Client(
        new BasicAWSCredentials(settings.AccessKey, settings.Secret),
        new AmazonS3Config { ServiceURL = settings.Endpoint.AbsoluteUri, ForcePathStyle = true, AuthenticationRegion = settings.Region });

    private static string PublicUrl(StorageSettings settings, string key)
    {
        var baseUri = settings.Endpoint.AbsoluteUri.TrimEnd('/') + "/";
        var path = Uri.EscapeDataString(settings.Bucket) + "/" + string.Join('/', key.Split('/').Select(Uri.EscapeDataString));
        return new Uri(new Uri(baseUri), path).AbsoluteUri;
    }

    private static bool IsPublicObjectUrl(string value, StorageSettings settings)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(uri.Query)) return false;
        if (!uri.Scheme.Equals(settings.Endpoint.Scheme, StringComparison.OrdinalIgnoreCase) ||
            !uri.Host.Equals(settings.Endpoint.Host, StringComparison.OrdinalIgnoreCase) || uri.Port != settings.Endpoint.Port)
            return false;

        var basePath = settings.Endpoint.AbsolutePath.TrimEnd('/');
        var expectedPrefix = $"{basePath}/{Uri.EscapeDataString(settings.Bucket)}/".Replace("//", "/", StringComparison.Ordinal);
        return uri.AbsolutePath.StartsWith(expectedPrefix, StringComparison.Ordinal);
    }

    private static string ExtensionFor(string contentType, string fileName) => contentType.ToLowerInvariant() switch
    {
        "image/png" => ".png", "image/jpeg" => ".jpg", "image/webp" => ".webp", _ => Path.GetExtension(fileName).ToLowerInvariant()
    };
    private static string SanitizeScope(string ownerScope) => string.Concat(ownerScope.Where(char.IsLetterOrDigit));
    private static bool HasImageSignature(ReadOnlySpan<byte> bytes, string type) => type.ToLowerInvariant() switch
    {
        "image/png" => bytes.Length > 8 && bytes[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
        "image/jpeg" => bytes.Length > 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff,
        "image/webp" => bytes.Length > 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8),
        _ => false
    };
    private static bool IsSupportedImage(ReadOnlySpan<byte> bytes) =>
        (bytes.Length >= 8 && bytes[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) ||
        (bytes.Length >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) ||
        (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8));

    private static readonly string[] AllowedContentTypes = ["image/png", "image/jpeg", "image/webp"];
    private sealed record StorageSettings(Uri Endpoint, string Bucket, string AccessKey, string Secret, string Region);
}
