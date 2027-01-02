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
            migrationBuilder.Sql("""
                CREATE TABLE IF NOT EXISTS "UserActivities_Archive" (
                    "Id" uuid NOT NULL,
                    "UserId" uuid NOT NULL,
                    "ActionType" text NOT NULL,
                    "Details" text NOT NULL,
                    "CreatedAt" timestamp with time zone NOT NULL,
                    "ArchivedAt" timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                WITH dupes AS (
                    SELECT a."Id"
                    FROM "UserActivities" a
                    JOIN "UserActivities" b
                      ON a."Id" <> b."Id"
                     AND a."UserId" = b."UserId"
                     AND a."ActionType" = b."ActionType"
                     AND (a."ActionType" LIKE 'CREDIT_%' OR a."ActionType" LIKE 'FREE_REGEN_USED:%')
                     AND (a."CreatedAt" > b."CreatedAt" OR (a."CreatedAt" = b."CreatedAt" AND a."Id" > b."Id"))
                )
                INSERT INTO "UserActivities_Archive" ("Id", "UserId", "ActionType", "Details", "CreatedAt")
                SELECT u."Id", u."UserId", u."ActionType", u."Details", u."CreatedAt"
                FROM "UserActivities" u
                WHERE u."Id" IN (SELECT "Id" FROM dupes);

                DELETE FROM "UserActivities" a
                USING "UserActivities" b
                WHERE a."Id" <> b."Id"
                  AND a."UserId" = b."UserId"
                  AND a."ActionType" = b."ActionType"
                  AND (a."ActionType" LIKE 'CREDIT_%' OR a."ActionType" LIKE 'FREE_REGEN_USED:%')
                  AND (a."CreatedAt" > b."CreatedAt" OR (a."CreatedAt" = b."CreatedAt" AND a."Id" > b."Id"));
                """);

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
