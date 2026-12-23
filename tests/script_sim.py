# A simulated robot for src/py/script_mode.py (the model's program): the script the page would send runs against a fake `thymio`
# module and a virtual clock; what it does to the motors, the angle controller, the lights and the sound is written to a result file.
# usage: python3 -I script_sim.py scenario.json result.json
#   scenario: { source: path of the built script, end: ms (the clock stops the script there), sounds: {name: ms}, prox: [[t, value]...]
#               (the front sensor, a step function), ground: [[t, left, right]...] (the two ground sensors, a step function,
#               default white table: 900 900), buttons: [{t, d}] (centre button), calib: ticks for 15 cm, ms_per_deg }
import json
import sys
import types

scenario = json.load(open(sys.argv[1]))
out = {"lines": [], "motor": [], "rot": [], "leds": [], "sounds": [], "behaviors": [], "ended": None}
now = [1000]


class StopSim(BaseException):
    pass


def tnow():
    return now[0] - 1000


def sleep_ms(ms):
    now[0] += ms
    snd.tick()
    if tnow() >= scenario["end"]:
        raise StopSim()


time_mod = types.ModuleType("time")
time_mod.ticks_ms = lambda: now[0]
time_mod.ticks_diff = lambda a, b: a - b
time_mod.ticks_add = lambda a, b: a + b
time_mod.sleep_ms = sleep_ms
time_mod.sleep = lambda s: sleep_ms(int(s * 1000))


class Behaviors:
    def disable_behaviors(self):
        out["behaviors"].append([tnow(), "off"])

    def enable_behaviors(self):
        out["behaviors"].append([tnow(), "on"])


class Motors:
    def __init__(self):
        self.speed = [0, 0]

    def set_speed(self, left, right):
        if [left, right] != self.speed:
            out["motor"].append([tnow(), left, right])
        self.speed = [left, right]

    def get_distance_calibration(self):
        c = scenario.get("calib", 7500000)
        return [c, scenario.get("calib_bw", c)]


class Imu:
    def __init__(self):
        self.until = None

    def rotate_deg(self, angle, speed):
        out["rot"].append([tnow(), angle, speed])
        self.until = None if (angle == 0 and speed == 0) else tnow() + abs(angle) * scenario.get("ms_per_deg", 10)

    def rotation_completed(self):
        return self.until is None or tnow() >= self.until


class Buttons:
    def get_status(self):
        pressed = any(b["t"] <= tnow() < b["t"] + b.get("d", 100) for b in scenario.get("buttons", []))
        return [0, 0, 1 if pressed else 0, 0, 0]


class Proximity:
    def value(self):
        v = 0
        for t, x in scenario.get("prox", []):
            if t <= tnow():
                v = x
        return v


class Ground:
    def __init__(self, i):
        self.i = i

    def value(self):
        v = 900
        for step in scenario.get("ground", []):
            if step[0] <= tnow():
                v = step[1 + self.i]
        return v


class Sound:
    def __init__(self):
        self.playing = None
        self.until = 0
        self.flag = False
        self.fired = set()

    def tick(self):
        for t in scenario.get("spuriousFlags", []):         # a "finished" signal that is not ours (the loading chime's, arriving late)
            if tnow() >= t and t not in self.fired:
                self.fired.add(t)
                self.flag = True
        if self.playing and tnow() >= self.until:
            self.playing = None
            self.flag = True
            out["sounds"].append([tnow(), "end"])

    def play_from_file(self, name):
        self.tick()
        if self.playing:
            raise RuntimeError("busy")
        if name not in scenario.get("sounds", {}):
            raise ValueError("no such file")
        self.playing = name
        self.until = tnow() + scenario["sounds"][name]
        out["sounds"].append([tnow(), "play", name])

    def play_tone(self, hz, tenths):
        self.tick()
        if self.playing:
            raise RuntimeError("Cannot play")
        self.playing = "tone"
        self.until = tnow() + tenths * 100
        out["sounds"].append([tnow(), "tone", hz, tenths])

    def play_completed(self):
        self.tick()
        f = self.flag
        self.flag = False
        return f


class Led:
    def __init__(self, i=None):
        self.v = [0, 0, 0]
        self.i = i

    def set_intensity(self, r, g, b):
        self.v = [r, g, b]
        if self.i is not None:
            out["leds"].append([tnow(), self.i, r, g, b])

    def off(self):
        self.v = [0, 0, 0]


class ColourSensor:
    def get_hsv(self):
        value = [0, 5, 55]                       # nothing in particular: none of the colours
        for t, h, s, v in scenario.get("floor", []):
            if t <= tnow():
                value = [h, s, v]
        return value


class Lamp:
    def on(self):
        out.setdefault("lamp", []).append(tnow())


behaviors = Behaviors()
motors = Motors()
imu = Imu()
snd = Sound()
rgbs = [Led(i) for i in range(4)]
prox = Proximity()
buttons = Buttons()

thymio = types.ModuleType("thymio")
thymio.BEHAVIORS = lambda: behaviors
thymio.MOTORS = lambda: motors
thymio.IMU = lambda: imu
thymio.BUTTONS = lambda: buttons
thymio.SOUND = lambda: snd
thymio.LEDS_RGB = lambda i: rgbs[i]
thymio.LEDS_CIRCLE = lambda i: Led()
thymio.LEDS_LEGO_FRONT = lambda i: Led()
thymio.LEDS_LEGO_BACK = lambda i: Led()
thymio.PROXIMITY = lambda i: prox
colour_sensor = ColourSensor()
thymio.COLOR_SENSOR = lambda: colour_sensor
thymio.LED_COLOR = lambda: Lamp()
grounds = [Ground(0), Ground(1)]
thymio.GROUND = lambda i: grounds[i]
sys.modules["thymio"] = thymio
sys.modules["time"] = time_mod


def fake_print(*parts, end="\n"):
    out["lines"].append([tnow(), " ".join(str(p) for p in parts)])


source = open(scenario["source"]).read()
ns = {"__name__": "script_sim", "print": fake_print}
try:
    exec(compile(source, "script_mode.py", "exec"), ns)
    out["ended"] = "returned"
except StopSim:
    out["ended"] = "time"
except BaseException as e:  # noqa
    out["ended"] = "error: %r" % (e,)
out["at"] = tnow()
json.dump(out, open(sys.argv[2], "w"))
