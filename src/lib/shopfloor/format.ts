export const fmt = (value: number, digits = 3) => (value || 0).toLocaleString("en-IN", { maximumFractionDigits: digits });
export const fmtKg = (value: number) => `${fmt(value, 2)} kg`;
export const fmtRs = (value: number) => `${value < 0 ? "−" : ""}₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const fmtDay = (date: Date | string) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
