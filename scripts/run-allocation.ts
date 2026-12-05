import { config } from "dotenv";
import { runAllocation } from "../services/exam-operations/src/domain/allocation-service.js";

config();

const examId = "11111111-1111-4111-8111-111111111111";

async function main() {
  const first = await runAllocation(examId);

  console.log("First allocation:", first);

  const second = await runAllocation(examId);

  if (first.id !== second.id) {
    throw new Error("Allocation is not idempotent");
  }

  if (first.status !== "COMPLETED") {
    throw new Error("Allocation incomplete");
  }

  console.log("PASS: Allocation completed");
  console.log("PASS: Repeated allocation returned same run");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
