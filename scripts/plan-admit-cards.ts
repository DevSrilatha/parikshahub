import { config } from "dotenv";
import { planAdmitCards } from "../services/exam-operations/src/domain/admit-card-service.js";

config();

planAdmitCards("11111111-1111-4111-8111-111111111111")
  .then((result) => {
    console.log(result);
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
