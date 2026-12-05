/* global __ENV: readonly */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 10 },
    { duration: "20s", target: 25 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    checks: ["rate>0.99"],
  },
};

const baseUrl = __ENV.BASE_URL || "http://host.docker.internal:3000";

export default function () {
  const response = http.get(`${baseUrl}/health`);

  check(response, {
    "status is 200": (r) => r.status === 200,
    "service is healthy": (r) => {
      try {
        return r.json("status") === "ok";
      } catch {
        return false;
      }
    },
  });

  sleep(1);
}
