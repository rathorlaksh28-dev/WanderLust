const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DEFAULT_CHECK_IN = "12:00";
const DEFAULT_CHECK_OUT = "11:00";

const atIst = (utcMidnightDate, hhmm) => {
  const [h, m] = String(hhmm || "12:00").split(":").map(Number);
  return new Date(new Date(utcMidnightDate).getTime() + (h * 60 + m) * 60 * 1000 - IST_OFFSET_MS);
};

// Aaj ki date India ke hisaab se (UTC midnight Date ke roop me)
const todayIst = () => {
  const d = new Date(Date.now() + IST_OFFSET_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

module.exports = { atIst, todayIst, DEFAULT_CHECK_IN, DEFAULT_CHECK_OUT };