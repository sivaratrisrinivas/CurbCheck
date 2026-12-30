// What owners of a car report most, counted by code. No model reads anything here.
//
// Every name below is ours, so a complaint can raise a count but never put a word in front of the planner.
// The count only picks what to search for. Whether an owner really says it is still for the matcher and its quotes.
import base from "./fault-rates.json" with { type: "json" };

const BROKE = "fail|broke|break|quit|stop|went out|gone|gave out|inop|not work|n't work|malfunction|defect|bad\\b|faulty|replace|crack|leak|seiz|shear|snap|separat|loose|worn";
const DEAD = "fail|quit|stop|went (out|black|blank|dark)|go(es|ing)? (out|black|blank|dark)|black|blank|dark|not work|n't work|inop|malfunction|flicker|shut|glitch|freez|froze";
/** Both words in one sentence, a few words apart, in either order. */
const near = (part: string, bad: string, gap = 45) => `(${part})[^.!?]{0,${gap}}(${bad})|(${bad})[^.!?]{0,${gap}}(${part})`;

export const FAULTS: Record<string, string> = {
  "engine failed": near("engine|motor", "seized|blown|blew up|failed|fail(ure)?\\b|locked up|needs? (to be )?replaced|replacement|knock", 30),
  "engine stalls": "stall|(engine|car|vehicle|truck|it) (just |suddenly |randomly )?(shuts?|shut|cuts?|turned|dies|died|quits?) ?(itself )?(off|down|out)?\\b[^.]{0,30}(driv|road|highway|traffic|light|stop|mph)",
  "engine loses power": "(lost|loses?|losing|loss of|reduced|reduces|no) (all |engine |motive |drive |propulsion )?(power|acceleration|propulsion)(?! steering)|limp mode|power reduced",
  "engine burns oil": "(oil (consum|burn))|((burn|consum|us|eat)(s|ing|es|ed)? (a lot of |too much |excessive |excess )?(engine )?oil)|low on oil|excessive oil",
  "engine leaks oil": near("oil", "leak", 25),
  "oil pump failed": near("oil pump|oil pressure", "fail|low|lost|loss|drop|replace|defect", 30),
  "timing chain failed": near("timing (chain|belt)|chain tensioner|chain guide", BROKE + "|stretch|slack|jump|rattle"),
  "variable valve timing failed": near("vanos|cam ?phasers?|vvt|variable valve", BROKE + "|bolt|recall|noise|rattle"),
  "engine overheats": "overheat|over heat|ran hot|running hot",
  "coolant leaks": near("coolant|antifreeze|radiator", "leak|intrusion|loss|losing|low|crack", 30),
  "water pump failed": near("water pump|coolant pump", BROKE),
  "head gasket failed": near("head gasket", BROKE + "|blow|blew"),
  "cylinder head cracked": near("cylinder head|engine block", "crack|porous|defect", 30),
  "lifters failed": near("lifter|camshaft|cam shaft|rocker arm", BROKE + "|collapse|tick"),
  "turbo failed": near("turbo(charger)?s?\\b|turbo charger", BROKE),
  "spark plugs failed": near("spark ?plug|ignition coil|coil pack", BROKE + "|misfire|shot|eject|blew"),
  "fuel pump failed": near("fuel pump|fuel injection pump|hpfp|cp4", BROKE),
  "fuel injectors failed": near("injectors?\\b", BROKE + "|clog"),
  "fuel leaks": near("fuel|gas|gasoline", "leak|smell|odor|fumes|spill|drip", 25),
  "fuel gauge reads wrong": near("fuel gauge|gas gauge|fuel level|fuel sender", "wrong|inaccura|incorrect|erratic|fail|not work|n't work|empty|false|malfunction"),
  "gas tank rusted": near("(fuel|gas) tank|filler neck|tank strap", "rust|corro|fell|rot", 40),
  "throttle body failed": near("throttle body|electronic throttle|throttle position|throttle control", BROKE),
  "catalytic converter failed": near("catalytic|\\bcat converter", BROKE + "|clog|overheat"),
  "exhaust fumes in the cabin": "carbon monoxide|exhaust (fumes?|smell|odor|gas(es)?)[^.]{0,40}(cabin|inside|interior|vehicle|car)",
  "motor mount broke": near("(motor|engine|transmission) mounts?", BROKE + "|collapse"),
  "car accelerated by itself": "(accelerat|surg|lurch|took off|revv)[^.]{0,35}(on its own|by itself|without|unintend|uncontroll|suddenly)|(sudden|unintended|uncontrolled|unexpected)(ly)? (acceler|surge)|surged forward",
  "gas pedal sticks": near("(gas|accelerator|throttle) pedal|accelerator", "stuck|stick|stiff|jam|trapped|floor", 30),
  "car won't start": "(won'?t|would ?n[o']?t|not|fails? to|failed to|refus\\w+ to|no) (re)?start(?!ed? (working|making))|no crank|does ?n[o']?t start",
  "battery drains": near("battery", "drain|dead|dies|died|discharg", 30),
  "alternator failed": near("alternator", BROKE + "|charging"),
  "ignition switch failed": near("ignition (switch|cylinder|lock)|key", "stuck|stick|fail|fell out|not turn|n't turn|remov(?!e and)|shut off|defect", 25),
  "wiring harness failed": near("wiring|harness|wires", "melt|burn|short|corro|chew|fray|defect|fail|expos", 30),
  "car caught fire": "caught (on )?fire|on fire|burst into flames|in flames|engulfed|(engine|vehicle|car|truck) fire|flames|fire (started|broke out|department)|catch(es|ing)? (on )?fire",
  "transmission failed": near("transmission|trans\\b|cvt|gearbox|torque converter", "fail|broke|replac|rebuil|gone|went out|defect|seized|bad\\b|quit|stopp"),
  "transmission shudders": near("transmission|trans\\b|cvt|shift(s|ing)?|gears?\\b|torque converter", "shudder|jerk|slip|hesitat|hard|harsh|lurch|bang|clunk|shak|judder|delay", 35),
  "transmission leaks": near("transmission (fluid|cooler|line)|transmission", "leak", 25),
  "gear shifter failed": near("shifter|shift (cable|lever|linkage|knob|bushing)|gear selector", BROKE + "|detach|disconnect|stuck|stick"),
  "rolls away in park": "roll(ed|s|ing)? ?(away|back|down|forward)|(in|into|to) park[^.]{0,50}(roll|move|won'?t|not)|(shift|put)[^.]{0,20}to park[^.]{0,20}(message|display|warning)",
  "clutch failed": near("clutch", BROKE + "|slip|pedal|stuck|burn"),
  "driveshaft broke": near("drive ?shaft|drive shaft|axle shaft|half ?shaft|cv (joint|axle|shaft)|u-?joint", BROKE + "|fell"),
  "rear differential failed": near("differential|rear end\\b(?! collision)", "noise|whin|leak|fail|lock|seiz|replace|grind", 25),
  "transfer case failed": near("transfer (case|unit)|\\bptu\\b|four wheel drive|4wd|4x4|\\bawd\\b", BROKE + "|leak|noise|overheat"),
  "brakes failed": "brakes? (completely |just |suddenly |system |pedal )?(fail|went out|quit|gave out|stopped working|did ?n[o']?t work|not work|do(es)? not work)|no brak|(loss|lost|lose|losing)( of| all| my)* brak|brake failure|(pedal|brakes?)[^.]{0,30}(to the floor|floor ?board)|un(able|successful)[^.]{0,12} stop|would ?n[o']?t stop",
  "brakes hesitate on bumps": near("brak(e|es|ing)", "bump|pothole|slip(s|ped|ping)?\\b|hesitat|momentar|release|let go|delay|lag", 35),
  "ABS failed": near("\\babs\\b|anti-? ?lock|antilock", BROKE + "|light|came on|warning|activat|engag|kick|module|pump"),
  "brake booster failed": near("brake booster|booster (pump|assembly)|power brake|vacuum pump|brake actuator|brake assist|accumulator|master cylinder", BROKE + "|leak"),
  "brake lines rusted": near("brake (lines?|pipes?)", "rust|corro|rot|burst|leak|broke|rupture|blew"),
  "brakes wear out early": near("rotors?|brake pads?|calipers?|brakes", "warp|worn|wore|wear|premature|seiz|stuck|rust|grind|pulsat", 30),
  "parking brake failed": near("parking brake|emergency brake|hand ?brake|e-?brake", BROKE + "|stuck|not hold|n't hold|engag"),
  "brakes slam on by themselves": "(automatic|emergency|collision|phantom|forward|pre-?collision)[^.]{0,25}brak[^.]{0,60}(no (reason|vehicle|car|obstacle|obstruct)|false|nothing|itself|its own|unexpected|suddenly|without|random|activat)|phantom brak|brak(es|ed|ing)[^.]{0,40}(by itself|on its own|for no reason)|slam(s|med)? on (the |its )?brakes? (by|on its|for no)",
  "driver assist sensors fail": near("blind ?spot|lane (assist|keep|departure)|collision (warning|avoid|mitigat|prevention)|adaptive cruise|cruise control|radar|driver assist|eyesight", DEAD + "|false|unavailable|disabled|turn(s|ed)? off", 40),
  "power steering failed": "(power|electric)( assist(ed)?)? ?-?steering|steering (assist|wheel|became|went|got|lock|became|seized|is|was|gets|will)?[^.]{0,30}(stiff|heavy|hard|stuck|sticks?\\b|sticky|sticking|lock|seiz|difficult|notch|fail|lost|assist|frozen|freez)|(lost|loss of|no|lose|losing)( all| my| the)* (power )?steering|(hard|difficult|unable) to (steer|turn the)",
  "steering pulls to one side": "steering[^.]{0,40}(loose|play|wander|drift|pulls|clunk|vibrat|shak)|(pulls?|drifts?|pulling|wanders?) to the (left|right|side)",
  "steering gear failed": near("rack( and pinion)?|steering (gear|box|column|shaft|coupl\\w*)", BROKE + "|leak|noise|clunk|rust"),
  "front end shakes violently": "death wobble|(violent|uncontroll|severe|extreme)\\w* (shak|vibrat|wobbl|shimm)|shak(e|es|ing|en)[^.]{0,15}(violent|uncontroll|severe)",
  "ball joint failed": near("ball ?joints?", BROKE),
  "tie rod broke": near("tie ?rods?", BROKE),
  "control arm broke": near("control arms?|trailing arms?|lateral (link|arm)|toe link|suspension arm", BROKE + "|rust|corro|bush"),
  "coil spring broke": near("(coil|leaf|suspension|rear|front) springs?", BROKE + "|rust|punctur"),
  "shocks failed": near("struts?|shocks?\\b(?! (me|when))|air suspension|air ?bag suspension|air springs?", BROKE + "|blown|sag|collaps", 35),
  "wheel bearing failed": near("wheel (bearing|hub)s?|hub (bearing|assembly)|bearings?", BROKE + "|noise|hum|grind", 30),
  "wheel cracked": near("\\brims?\\b|alloy|aluminum wheel|wheels?", "crack|bent|broke in", 25),
  "lug nuts failed": near("lug ?nuts?|wheel studs?|\\bwheel", "swell|swoll|shear|sheer|fell off|came off|come off|broke off|loose", 25),
  "tires fail early": near("tires?|tyres?", "blow ?out|blew|tread|separat|bulge|sidewall|premature|burst|worn", 30),
  "frame rusted": near("sub-?frame|frame|cross-? ?member|undercarriage|chassis|underbody|cradle", "rust|corro|rot(t|s|\\b)|perforat|crack|broke|snapped", 40),
  "body rusts": near("rocker panel|fender|wheel well|body|hood|quarter panel|tailgate|roof|floor ?(board|pan)?|door", "rust|corro", 25),
  "paint peels": near("paint|clear ?coat", "peel|bubbl|flak|chip|fad|fall|delaminat", 25),
  "airbag light stays on": near("air ?bags?|\\bsrs\\b|clock ?spring|occupant|restraint|passenger seat sensor", "light|illuminat|warning|lamp|indicator|sensor|clock ?spring|turns? off|off\\b", 35),
  "airbags did not deploy": "(air ?bags?|srs)[^.]{0,60}(did ?n[o']?t|not|never|fail(ed|ure)? to|none|no)[^.]{0,15}(deploy|go off|inflat|open)|no air ?bags?[^.]{0,20}deploy|non-?deploy",
  "airbag deployed on its own": near("air ?bags?|head ?rest|headrest", "(deployed|went off|exploded|popped)[^.]{0,30}(without|no reason|for no|while (driving|parked)|on its own|by itself|sudden)|by itself|on its own", 40),
  "seat belt failed": near("seat ?-?belts?|buckle|pretensioner|retractor", BROKE + "|unlatch|unbuckle|lock|not latch|n't latch|stuck|jam|fray|retract"),
  "seat came loose": near("(driver'?s?|front|passenger|rear|back)? ?seats?\\b(?! ?-?belt)", "loose|rock(s|ing)|broke|collapse|recline|moves|slid|track|frame", 20),
  "headlights too dim": near("head ?-?(lights?|lamps?)|low beams?|beams?", "dim|poor|weak|inadequate|insufficient|barely|n't see|not see|cannot see|visib|too (low|dark)|oxidiz|cloud|fog(ged|gy)|haz(e|y)", 45),
  "headlights went out": near("head ?-?(lights?|lamps?)|low beams?|high beams?|hid\\b|xenon|ballast", DEAD + "|burn(s|t|ed|ing)? ?out|turn(s|ed)? off|only one|replace|melt"),
  "tail lights failed": near("tail ?-?(lights?|lamps?)|brake ?(lights?|lamps?)(?! (came|come|on|is on|illum))|turn signals?|blinkers?|running lights?|\\bdrl", DEAD + "|water|condens|moist|burn|melt|fast"),
  "dashboard gauges go dark": near("instrument (panel|cluster|display)|gauge cluster|\\bcluster\\b|speedometer|combination meter|gauges|dash(board)? (lights?|display|panel)|odometer|dash(board)?", "fail|quit|stopped working|went (out|black|blank|dark|dead)|go(es|ing)? (out|black|blank|dark|dead)|blank|black(ed)? ?(out|en)?|dark|not work|n't work|inop|flicker|erratic|inaccurate|intermittent|disappear|no longer|dead", 40),
  "dashboard cracked": near("dash ?board|dash\\b", "crack|split", 30),
  "dashboard melts": near("dash ?board|dash\\b", "melt|sticky|glare|reflect|shiny", 30),
  "touchscreen failed": near("touch ?-?screen|infotainment|head unit|radio|display screen|center screen|screen|navigation|carplay|sync|uconnect|mylink", DEAD + "|reboot|restart|own|ghost|delaminat|spider|crack|unrespons"),
  "backup camera failed": near("(back-? ?up|rear ?-?view|reverse|rear|surround|360|parking) ?-?(view )?(camera|cam)s?\\b|camera", DEAD + "|blur|fuzzy|distort|intermitt|no image|replace|disappear"),
  "warning lights all come on": "(multiple|all( of)?( the| my)?|several|many|every|numerous)( \\w+){0,2} (warning|dash(board)?|indicator)s? (lights?|messages?|lamps?)|christmas tree|lit up like",
  "door locks failed": near("door locks?|key ?-?fobs?|locks?\\b|door latch|latch", DEAD + "|not (lock|unlock|latch|close|open)|n't (lock|unlock|latch|close|open)|open(s|ed)? (while|on its)|ajar|broke|replace", 35),
  "sliding door failed": near("sliding doors?", "stuck|open|close|fail|not|n't|broke|latch|jam|malfunction"),
  "door opens while driving": "door[^.]{0,30}(flew|fly|swung|swing|popped|opened)[^.]{0,20}(open|while)|door ajar",
  "hood flew open": near("hood", "flew|fly|open(s|ed)?|came up|unlatch|latch", 35),
  "tailgate failed": near("trunk|lift ?-?gate|tail ?-?gate|hatch", "flew|fly|open(s|ed)? (while|on its|by it)|unlatch|not (latch|close|stay|open)|n't (latch|close|stay|open)|fell|falls|struts?|slam|latch", 35),
  "windshield cracks": near("wind ?-?(shield|screen)", "crack|chip|shatter|broke|spontaneous", 35),
  "sunroof shattered": near("sun ?-?roof|moon ?-?roof|glass roof|panoramic", "shatter|explod|burst|broke|exploss?ion|crack", 40),
  "sunroof leaks": near("sun ?-?roof|moon ?-?roof|panoramic", "leak|water|drain", 35),
  "window glass broke": near("(rear|back|side|door|driver'?s?|passenger) ?(side )?(window|glass)|window", "shatter|explod|burst|fell|off (the )?track|regulator|stuck|not (go|roll|work)|n't (go|roll|work)", 30),
  "water leaks inside": "water[^.]{0,40}(inside|interior|floor|cabin|carpet|trunk|leak(s|ed|ing)? (in|into))|(floor|carpet|interior)[^.]{0,20}(soaked|wet)|mold",
  "wipers failed": near("wipers?", BROKE + "|on (its|their) own|themselves"),
  "heater failed": near("defrost\\w*|heater( core)?|blower( motor)?|\\bheat\\b", BROKE + "|leak|cold|fog"),
  "air conditioner failed": near("air ?-?condition\\w*|\\ba/?c\\b|condenser|evaporator|compressor", BROKE + "|leak|warm|hot", 35),
  "hybrid battery failed": near("(hybrid|high[ -]voltage|hv|traction|ev|drive|main) (battery|system)|inverter|check hybrid", BROKE + "|fail|message|warning|dead|degrad|recall"),
  "car won't charge": "(will ?n[o']?t|wo ?n'?t|not|stop(s|ped)?|unable to|fail(s|ed)? to) (accept |take |hold )?(a )?charg(e|ing)|iccu|charging (port|control|system)[^.]{0,30}(fail|fault|malfunction|melt)",
  "start-stop failed": near("(auto|idle)[ -]?(start|stop)(/| and |-| )?(start|stop)?|start[ /-]stop|idle stop", "fail|not (re)?start|n't (re)?start|stall|hesitat|delay|malfunction|dangerous|battery"),
  "trailer brakes fail": near("trailer brak\\w*|trailer|brake controller|tow(ing)? (package|mode|hook|hitch)", "fail|disconnect|not work|n't work|fault|message|broke|error", 35),
};

const TEST = Object.entries(FAULTS).map(([name, p]) => ({ name, re: new RegExp(p, "i"), usual: (base as Record<string, number>)[name] ?? 0.01 }));
const read = (body: string) => body.replace(/\s+/g, " ").slice(0, 4000);

/** How many of these complaints use words for each fault. Rough on purpose: a "maybe", never shown as a count. */
export const tally = (bodies: string[]) => { const texts = bodies.map(read); return TEST.map((t) => ({ ...t, n: texts.filter((x) => t.re.test(x)).length })); };

/**
 * The faults this car is reported for most. Ordering by plain count would give every car "airbag light", so a fault scores by
 * how many owners raise it and by how much more often than owners of all cars do. One owner is not a pattern.
 */
export function reportedMost(bodies: string[], most: number): string[] {
  const score = (t: { n: number; usual: number }) => t.n * Math.log1p(t.n / bodies.length / t.usual);
  return tally(bodies).filter((t) => t.n >= 2 && t.n / bodies.length > t.usual).sort((a, b) => score(b) - score(a)).slice(0, most).map((t) => t.name);
}
export const saysIt = (name: string, body: string) => TEST.find((t) => t.name === name)!.re.test(read(body));
