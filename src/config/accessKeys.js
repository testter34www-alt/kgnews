export const ACCESS_KEYS = [
  { key: "KG-ADMIN-2026", expires: "lifetime" },
  { key: "KG-VIP-001", expires: "lifetime" },
  { key: "KG-VIP-002", expires: "lifetime" },
  { key: "KG-TRIAL-30", expires: "2027-01-31" },
];

export function validateKey(input) {
  const v = (input || "").trim().toUpperCase();
  const now = new Date();
  for (const k of ACCESS_KEYS) {
    if (k.key.toUpperCase() === v) {
      if (k.expires === "lifetime") return true;
      const exp = new Date(k.expires + "T23:59:59");
      if (now <= exp) return true;
    }
  }
  return false;
}
