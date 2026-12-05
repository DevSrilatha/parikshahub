import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { app } from "./app.js";

config({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
});

const port = Number(process.env.EVALUATION_PORT ?? 3003);

app.listen(port, "0.0.0.0", () => {
  console.log("evaluation service running on port " + port);
});
