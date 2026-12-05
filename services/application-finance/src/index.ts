import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { app } from "./app.js";

config({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
});

const port = Number(process.env.APPLICATION_FINANCE_PORT ?? 3001);

app.listen(port, "0.0.0.0", () => {
  console.log("application-finance service running on port " + port);
});
