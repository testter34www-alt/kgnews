const ADMIN_SECRET = "KG_MASTER_992026";
const MASTER_KEY = "KG-ADMIN-2026";

function syncHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, "0").slice(0, 6);
}

export function hashSignature(expiry) {
  return syncHash(expiry + ADMIN_SECRET).slice(0, 6);
}

export function generateKey(durationDays) {
  let expiry;
  if (durationDays === "lifetime") {
    expiry = "LIFE";
  } else {
    const d = new Date();
    d.setDate(d.getDate() + durationDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    expiry = `${y}${m}${day}`;
  }
  const sig = hashSignature(expiry);
  return `KG-${expiry}-${sig}`;
}

export function validateKey(input) {
  const v = (input || "").trim().toUpperCase();
  if (v === MASTER_KEY) return { valid: true, expiry: "lifetime" };
  const parts = v.split("-");
  if (parts.length !== 3 || parts[0] !== "KG") return { valid: false };
  const expiry = parts[1];
  const sig = parts[2];
  if (sig !== hashSignature(expiry)) return { valid: false };
  if (expiry === "LIFE") return { valid: true, expiry: "lifetime" };
  if (!/^\d{8}$/.test(expiry)) return { valid: false };
  const today = new Date();
  const todayStr = today.getFullYear() + String(today.getMonth() + 1).padStart(2, "0") + String(today.getDate()).padStart(2, "0");
  if (expiry < todayStr) return { valid: false };
  return { valid: true, expiry };
}

export { MASTER_KEY, ADMIN_SECRET };
