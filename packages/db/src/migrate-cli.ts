import { runMigrations } from "./migrate.js";

runMigrations()
  .then(() => {
    console.log("[db] Migrations applied successfully.");
  })
  .catch((error: unknown) => {
    console.error(
      `[db] Migration failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
