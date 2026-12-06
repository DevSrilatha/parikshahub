import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { issueToken } from "@parikshahub/packages-contracts";

config();

const token = issueToken({
  sub: randomUUID(),
  role: "ADMIN",
});

console.log(token);
