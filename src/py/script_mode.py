# Thymio 3 - runs the program that the language model wrote for the child's request (2026-12-21).
#
# The page checks the model's text first (src/pyscript.js: only the names below and a short list of firmware calls are accepted), then
# sends THIS file with the text put in place of CODE (and the name of a stored sound in place of SOUND_FILE). The program is run by
# exec() inside main(), in a namespace of its own, so whatever it does - a mistake, a name that does not exist, an endless loop - ends here: the motors are
# stopped, the lights given back, the robot's own behaviours switched on again.
#
# Safety, in this order:
#   - every helper below calls alive() first: after MAX_S seconds, or when the centre button is touched, the program is over;
#   - a loop in the program must call a helper (the page refuses it otherwise), so it cannot run without being watched by alive();
#   - the page itself stops the robot if this script has not ended 8 s after MAX_S (its "Stop the robot" button does it at any time);
#   - speeds and distances are limited inside the helpers, whatever the program asks for.
# The robot's own calibration gives the distances (forward and backward), the firmware angle controller the turns, as in the cards and
# voice modes of this project (tried on real robots); this file as a whole has NOT been tried on a robot (the tests run it against a
# simulated robot, tests/script_sim.py).
import thymio
import time

SOUND_FILE = ""      # the stored answer played first (voice first, then the action); "" = none
SOUND_MS = 0         # how long that sound lasts (0 = not known): a "finished" signal that comes much sooner than this is not believed
CODE = ""            # the model's program

MAX_S = 30
MOVE_SPEED = 300
TURN_SPEED = 300
MAX_MOVE_MS = 12000
TURN_TIMEOUT_MS = 9000
OBSTACLE = 3990      # front middle sensor: the value the cards mode uses to stop in front of an obstacle (tried on a robot)
# the two ground sensors (bottom front; value() = the firmware's ground_delta, 0..1023, the lower the darker), with the firmware's own limits:
GROUND_EDGE = 180    # common.h GROUND_EDGE_THRESHOLD: below it a sensor sees no table under it (the behaviours stop the robot there)
LINE_BLACK = 300     # line_tracker.c: below it, black
LINE_WHITE = 700     # line_tracker.c: above it, white (in between a sensor keeps what it saw last)
LINE_SPEED = 300     # line_tracker.c SPEED_LINE
HOLD_LIGHTS_MS = 5000

beh = thymio.BEHAVIORS()
beh.disable_behaviors()
mot = thymio.MOTORS()
imu = thymio.IMU()
btn = thymio.BUTTONS()
snd = thymio.SOUND()
rgb = [thymio.LEDS_RGB(i) for i in range(4)]
prox_front = thymio.PROXIMITY(2)
ground = [thymio.GROUND(0), thymio.GROUND(1)]   # left, right
dark = [False, False]                           # what each ground sensor saw last: black (True) or white
cal = mot.get_distance_calibration()          # [forward, backward]: timer ticks (5000 per ms) for 15 cm
dur_fw = int(cal[0])
dur_bw = int(cal[1]) or dur_fw

t_end = time.ticks_add(time.ticks_ms(), MAX_S * 1000)
lit = False


class Over(Exception):
    pass


def alive():
    if time.ticks_diff(time.ticks_ms(), t_end) > 0:
        raise Over("time")
    if btn.get_status()[2]:
        raise Over("button")


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def wait(s=1):
    alive()
    ms = int(clamp(float(s), 0, 10) * 1000)
    t = time.ticks_ms()
    while time.ticks_diff(time.ticks_ms(), t) < ms:
        alive()
        time.sleep_ms(10)


def drive(cm, sign):
    alive()
    cm = int(clamp(int(cm), 1, 100))
    ms = (dur_fw if sign > 0 else dur_bw) * cm // 15 // 5000
    ms = clamp(ms, 50, MAX_MOVE_MS)
    t = time.ticks_ms()
    while time.ticks_diff(time.ticks_ms(), t) < ms:
        alive()
        mot.set_speed(sign * MOVE_SPEED, sign * MOVE_SPEED)     # (written again every tick: the firmware may overwrite it)
        time.sleep_ms(10)
    mot.set_speed(0, 0)


def forward(cm=10):
    drive(cm, 1)


def backward(cm=10):
    drive(cm, -1)


def turn(deg=90):
    alive()
    deg = int(clamp(int(deg), -360, 360))
    if deg == 0:
        return
    imu.rotate_deg(deg, TURN_SPEED)
    time.sleep_ms(100)
    t = time.ticks_ms()
    while (not imu.rotation_completed()) and time.ticks_diff(time.ticks_ms(), t) < TURN_TIMEOUT_MS:
        alive()
        time.sleep_ms(10)


def go(left=200, right=200):
    alive()
    mot.set_speed(int(clamp(int(left), -500, 500)), int(clamp(int(right), -500, 500)))
    time.sleep_ms(5)


def stop():
    alive()
    mot.set_speed(0, 0)
    imu.rotate_deg(0, 0)


def leds(r=16, g=16, b=16):
    global lit
    alive()
    if not lit:
        # the other lights of the robot (its mode colours) are switched off, so that the colour asked for is the only one
        for i in range(8):
            thymio.LEDS_CIRCLE(i).off()
            thymio.LEDS_LEGO_FRONT(i).off()
            thymio.LEDS_LEGO_BACK(i).off()
    lit = True
    for l in rgb:
        l.set_intensity(int(clamp(int(r), 0, 16)), int(clamp(int(g), 0, 16)), int(clamp(int(b), 0, 16)))


def leds_off():
    alive()
    for l in rgb:
        l.set_intensity(0, 0, 0)


def colour_of(h, s, v):
    # the classes of the firmware (main/color_sensor.c), except that a floor that is dark and grey is black; "" = none of these
    if s < 12:
        return "white" if v > 65 else ("black" if v <= 20 else "")
    if v <= 20:
        return "black"
    if h <= 10 or h > 350:
        return "red"
    if h <= 30:
        return "orange"
    if h <= 210:
        return "green"                          # (light and dark green: a child says "green")
    if h <= 260:
        return "blue"
    if h <= 350:
        return "purple"
    return ""


colour_eye = None                               # the colour sensor, under the robot: made at the first question


def floor_colour():
    global colour_eye
    if colour_eye is None:
        try:
            thymio.LED_COLOR().on()             # the sensor needs its white lamp
        except Exception:
            pass
        colour_eye = thymio.COLOR_SENSOR()
        time.sleep_ms(150)
    h, s, v = colour_eye.get_hsv()
    return colour_of(h, s, v)


def sees(colour):
    alive()
    first = floor_colour()
    time.sleep_ms(70)                           # the firmware reads it 16 times a second: the next one is a new reading
    alive()
    return first == colour and floor_colour() == colour


told = []                                       # what the program wants said: numbers of its sentences, or a colour


def say(n):
    alive()
    if len(told) < 12:
        told.append(str(int(n)))


def say_colour():
    alive()
    first = floor_colour()
    time.sleep_ms(70)
    second = floor_colour()
    if len(told) < 12:
        told.append((first == second and second) or "none")


def beep(hz=440, s=0.5):
    alive()
    tenths = int(clamp(int(float(s) * 10), 1, 50))
    try:
        snd.play_tone(int(clamp(int(hz), 100, 3000)), tenths)
    except RuntimeError:
        pass                                   # another sound still plays
    wait(tenths / 10)


def obstacle():
    alive()
    time.sleep_ms(10)
    return prox_front.value() > OBSTACLE


def sees_black(i):
    # the firmware's line tracker rule: black under LINE_BLACK, white over LINE_WHITE, in between the last answer stays
    v = ground[i].value()
    if v < LINE_BLACK:
        dark[i] = True
    elif v > LINE_WHITE:
        dark[i] = False
    return dark[i]


def line_left():
    alive()
    time.sleep_ms(10)
    return sees_black(0)


def line_right():
    alive()
    time.sleep_ms(10)
    return sees_black(1)


def on_line():
    # a black line under the robot (a ground sensor: they look at the floor just in front of the wheels)
    alive()
    time.sleep_ms(10)
    left = sees_black(0)
    right = sees_black(1)
    return left or right


def edge_left():
    alive()
    time.sleep_ms(10)
    return ground[0].value() < GROUND_EDGE


def edge_right():
    alive()
    time.sleep_ms(10)
    return ground[1].value() < GROUND_EDGE


def edge():
    # the table ends under a front sensor (the firmware's rule for its own table-edge stop). A black line is just as dark: it counts too.
    alive()
    time.sleep_ms(10)
    return ground[0].value() < GROUND_EDGE or ground[1].value() < GROUND_EDGE


def follow_line(s=10):
    # the firmware's line tracker (line_tracker.c), as it is: both sensors black = straight, corrected by (left - right) / 8; one black =
    # turn towards it; none = go on turning the way it was last turning (at the start: to the right) until the line is found again
    alive()
    ms = int(clamp(float(s), 1, 30) * 1000)
    t = time.ticks_ms()
    black = [False, False]
    way = 10                                     # 0 front, 1 right, -1 left, 2 / -2 lost the line on that side, 10 lost
    while time.ticks_diff(time.ticks_ms(), t) < ms:
        alive()
        l = ground[0].value()
        r = ground[1].value()
        if l < LINE_BLACK:
            black[0] = True
        elif l > LINE_WHITE:
            black[0] = False
        if r < LINE_BLACK:
            black[1] = True
        elif r > LINE_WHITE:
            black[1] = False
        if black[0] and black[1]:
            way = 0
        elif black[1]:
            way = 1
        elif black[0]:
            way = -1
        elif way > 0:
            way = 2
        elif way < 0:
            way = -2
        else:
            way = 10
        if way == 0:
            d = (l - r) >> 3
            mot.set_speed(LINE_SPEED + d, LINE_SPEED - d)
        elif way == 1:
            mot.set_speed(LINE_SPEED, 0)
        elif way == -1:
            mot.set_speed(0, LINE_SPEED)
        elif way == -2:
            mot.set_speed(-LINE_SPEED, LINE_SPEED)
        else:
            mot.set_speed(LINE_SPEED, -LINE_SPEED)
        time.sleep_ms(10)
    mot.set_speed(0, 0)


def speak(name):
    # the stored answer: play it and wait for its end (the robot cuts every sound when a script ends)
    t = time.ticks_ms()
    while True:
        try:
            snd.play_from_file(name)
            break
        except RuntimeError:                   # another sound still plays (the loading chime): try again for 1.5 s
            alive()
            if time.ticks_diff(time.ticks_ms(), t) > 1500:
                raise
            time.sleep_ms(20)
    snd.play_completed()                       # clears the "finished" flag the chime left
    t = time.ticks_ms()
    least = SOUND_MS * 7 // 10                 # a sound cannot end before it has played: an early "finished" is the chime's, not ours
    done = False
    while time.ticks_diff(time.ticks_ms(), t) < 4000:
        if snd.play_completed():
            done = True
        if done and time.ticks_diff(time.ticks_ms(), t) >= least:
            break
        alive()
        time.sleep_ms(20)
    print("vc:sound", time.ticks_diff(time.ticks_ms(), t), done)      # what really happened, for the page


def main():
    try:
        if SOUND_FILE:
            try:
                speak(SOUND_FILE)
            except Over:
                raise
            except Exception as e:
                print("vc:sound-failed", repr(e))
        print("vc:go")
        # the program gets its own names (the helpers and the firmware module): whatever it defines stays in there, so it cannot
        # replace alive() or the other helpers' own variables
        names = {"thymio": thymio, "print": print, "forward": forward, "backward": backward, "turn": turn, "wait": wait, "stop": stop,
                 "go": go, "leds": leds, "leds_off": leds_off, "beep": beep, "obstacle": obstacle, "on_line": on_line, "line_left": line_left,
                 "line_right": line_right, "sees": sees, "say": say, "say_colour": say_colour, "edge": edge, "edge_left": edge_left, "edge_right": edge_right, "follow_line": follow_line}
        exec(CODE, names)
        if lit:
            t = time.ticks_ms()
            while time.ticks_diff(time.ticks_ms(), t) < HOLD_LIGHTS_MS:     # the lights stay on a while after the program
                alive()
                time.sleep_ms(20)
        print("vc:end")
    except Over as e:
        print("vc:over", e)
    except Exception as e:
        print("vc:error", repr(e))
    finally:
        mot.set_speed(0, 0)
        imu.rotate_deg(0, 0)
        for l in rgb:
            l.set_intensity(0, 0, 0)
        beh.enable_behaviors()
        # the last line: what is to be said, then "vc:fin". The firmware sends printed text at once only when 100 bytes are waiting
        # (else a second later, when the page may have stopped listening): so the line is made long. Twice, in case one gets lost.
        last = ("vc:told " + ",".join(told) + " " if told else "") + "vc:fin"
        last += " " * max(0, 101 - len(last))
        for _ in range(2):
            time.sleep_ms(150)
            print(last)


main()
