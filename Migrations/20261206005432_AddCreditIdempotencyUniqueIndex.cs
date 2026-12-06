using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeScript.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddCreditIdempotencyUniqueIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_UserActivities_UserId_IdempotencyKey",
                table: "UserActivities",
                columns: new[] { "UserId", "ActionType" },
                unique: true,
                filter: "\"ActionType\" LIKE 'CREDIT_%' OR \"ActionType\" LIKE 'FREE_REGEN_USED:%'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UserActivities_UserId_IdempotencyKey",
                table: "UserActivities");
        }
    }
}
