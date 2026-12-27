// The robot's battery as its sensor stream gives it (millivolts), and as a share of a full one (the scale of the other Thymio 3 apps:
// 3.3 V is empty, 4.2 V is full).
export const volts = (raw) => (Number.isFinite(raw) && raw > 0 ? (raw > 100 ? raw / 1000 : raw) : null);
export const charge = (v) => (v == null ? null : Math.round(100 * Math.max(0, Math.min(1, (v - 3.3) / 0.9))));
