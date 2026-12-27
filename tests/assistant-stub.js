// What the screens ask of the controller while they are drawn (render.test.js): no model, no microphone, no robot.
import { createTrace } from '../src/trace.js';

export const trace = createTrace();
export const missingBytes = () => 0;
export const modelName = (k, m) => m?.voice ?? m?.id ?? k;
