export function createTestStudent(index: number) {
  const id = String(index).padStart(6, "0");

  return {
    studentId: `STU-${id}`,
    name: `Test Student ${index}`,
    email: `student${index}@example.test`,
    applicationId: `APP-${id}`,
  };
}

export function generateStudents(count: number) {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("Invalid student count");
  }

  return Array.from({ length: count }, (_, index) => createTestStudent(index + 1));
}
