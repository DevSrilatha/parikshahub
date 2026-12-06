import { config } from "dotenv";
import { issueToken } from "@parikshahub/packages-contracts";

config();

const roles = [
  {
    sub: "66666666-6666-4666-8666-666666666661",
    role: "ADMIN" as const,
  },
  {
    sub: "44444444-4444-4444-8444-444444444441",
    role: "SCANNING_HUB" as const,
    hubId: "44444444-4444-4444-8444-444444444441",
  },
  {
    sub: "55555555-5555-4555-8555-555555555551",
    role: "DEPARTMENT" as const,
    departmentId: "55555555-5555-4555-8555-555555555551",
  },
  {
    sub: "66666666-6666-4666-8666-666666666662",
    role: "REVIEWER" as const,
  },
  {
    sub: "66666666-6666-4666-8666-666666666663",
    role: "CENTRE_OPERATOR" as const,
    centreId: "22222222-2222-4222-8222-222222222221",
  },
];

for (const claims of roles) {
  console.log(`\n${claims.role}`);
  console.log(issueToken(claims));
}
