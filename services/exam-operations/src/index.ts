import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { app } from "./app.js";

config({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
});

const port = Number(process.env.EXAM_OPERATIONS_PORT ?? 3002);

app.listen(port, "0.0.0.0", () => {
  console.log("exam-operations service running on port " + port);
});
