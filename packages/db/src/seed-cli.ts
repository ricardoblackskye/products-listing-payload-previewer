import { createDbClient } from "./client.js";
import { seedDatabase } from "./seed.js";

async function main() {
  const client = createDbClient();
  try {
    const result = await seedDatabase(client.db);
    console.log(
      `[db] Seed complete: ${result.listingsUpserted} listings upserted, ${result.syncEventsInserted} new sync events inserted.`,
    );
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(`[db] Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
