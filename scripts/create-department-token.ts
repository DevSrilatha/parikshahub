import { config } from "dotenv";
import { issueToken } from "@parikshahub/packages-contracts";

config();

const token = issueToken({
  sub: "55555555-5555-4555-8555-555555555551",
  role: "DEPARTMENT",
  departmentId: "55555555-5555-4555-8555-555555555551",
});

console.log(token);
