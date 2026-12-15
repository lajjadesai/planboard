import { createApp } from "./app";
import { config } from "./config";
import { migrate } from "./migrate";

migrate()
  .then(() => createApp().listen(config.port, () => console.log(`API ready on http://localhost:${config.port}`)))
  .catch((e) => {
    console.error(`Could not reach Postgres (${e.message}). Start it with "npm run db:up" or set DATABASE_URL.`);
    process.exit(1);
  });
