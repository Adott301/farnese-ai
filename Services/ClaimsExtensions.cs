using System.Security.Claims;

namespace VibeScript.Api.Services;

public static class ClaimsExtensions
{
    public static Guid? GetUserId(this ClaimsPrincipal? principal)
    {
        if (principal == null) return null;

        var subClaim = principal.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? principal.FindFirstValue("sub")
                    ?? principal.FindFirstValue("id")
                    ?? principal.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub);

        return Guid.TryParse(subClaim, out var userId) ? userId : null;
    }
}

