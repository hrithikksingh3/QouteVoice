namespace QuoteVoice.Api.Application;
public static class PasswordSecurity
{
    private const string Prefix = "sha384:";
    public static string Hash(string password) => Prefix + BCrypt.Net.BCrypt.EnhancedHashPassword(password, 12);
    public static bool Verify(string password, string hash) => hash.StartsWith(Prefix, StringComparison.Ordinal)
        ? BCrypt.Net.BCrypt.EnhancedVerify(password, hash[Prefix.Length..])
        : BCrypt.Net.BCrypt.Verify(password, hash);
}
