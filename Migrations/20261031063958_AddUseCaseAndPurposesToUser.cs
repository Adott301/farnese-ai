using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeScript.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddUseCaseAndPurposesToUser : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Purposes",
                table: "Users",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UseCase",
                table: "Users",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Purposes",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "UseCase",
                table: "Users");
        }
    }
}
