import { config } from "dotenv";
import { issueToken } from "@parikshahub/packages-contracts";

config();

const token = issueToken({
  sub: "44444444-4444-4444-8444-444444444441",
  role: "SCANNING_HUB",
  hubId: "44444444-4444-4444-8444-444444444441",
});

console.log(token);
