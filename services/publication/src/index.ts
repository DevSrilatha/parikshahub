import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { app } from "./app.js";

config({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
});

const port = Number(process.env.PUBLICATION_PORT ?? 3004);

app.listen(port, "0.0.0.0", () => {
  console.log("publication service running on port " + port);
});
