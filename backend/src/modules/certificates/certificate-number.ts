import { randomUUID } from "node:crypto";

export function createCertificateNumber(year = new Date().getFullYear()): string {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  return `SP-${year}-${suffix}`;
}