type Sprite = readonly string[];
type Layer = readonly [sprite: Sprite, x: number, y: number];

const PALETTE: Record<string, string> = {
  B: "#3dc5a1",
  H: "#72e8c7",
  D: "#258a6f",
  S: "#e9b44d",
  E: "#111111",
  A: "#b8ff6a",
};

const BODY: Sprite = [
  "........SS",
  "......SBHHBB",
  "......BBBBEBB",
  ".....SBBBBBBBB",
  ".....BBBBBBBBB",
  "....SBBBBBBDD",
  "....BBBBBBB",
  "...SBBBBBBBB",
  "...BBBBBBBD",
  ".S.BBBBBBBB",
  ".BBBBBBBBBD",
];
const TAIL_TIP: Sprite = ["B"];
const HIPS: Sprite = [".BBBBDBBDB"];
const BELLY: Sprite = [".BBBBBBBBBB"];

const LEGS_STANDING: Sprite = [".....BB.BB", ".....BB.BB"];
const LEGS_STRIDE_A: Sprite = ["....BB..BB", ".........BB"];
const LEGS_STRIDE_B: Sprite = [".....BB.BB", "....BB"];
const LEGS_TUCKED: Sprite = ["....BB..BB"];

const EYE_BLINK: Sprite = ["D"];
const EYE_SHUT: Sprite = ["EE"];
const SNORE: Sprite = ["AAA", ".A.", "AAA"];
const EXCLAMATION: Sprite = ["A", "A", ".", "A"];
const HEART: Sprite = [".A.A.", "AAAAA", ".AAA.", "..A.."];

const EYE_COLUMN = 10;
const EYE_ROW = 2;

function standing(top: number, legs: Sprite, tailRaised = false): Layer[] {
  return [
    [BODY, 0, top],
    [TAIL_TIP, 0, top + (tailRaised ? 9 : 10)],
    [HIPS, 0, top + 11],
    [legs, 0, top + 12],
  ];
}

const LYING_TOP = 3;
const LYING: Layer[] = [
  [BODY, 0, LYING_TOP],
  [TAIL_TIP, 0, LYING_TOP + 10],
  [BELLY, 0, LYING_TOP + 11],
];
const SHUT_EYES: Layer = [EYE_SHUT, EYE_COLUMN, LYING_TOP + EYE_ROW];

function drawLayers(...layers: Layer[]): string {
  return layers
    .flatMap(([sprite, left, top]) =>
      sprite.flatMap((row, dy) =>
        [...row.matchAll(/([^.])\1*/g)].map(
          (run) =>
            `<rect x="${left + run.index}" y="${top + dy}" width="${run[0].length}" height="1" fill="${PALETTE[run[1]]}"/>`,
        ),
      ),
    )
    .join("");
}

const FRAMES = {
  idle: drawLayers(...standing(1, LEGS_STANDING)),
  blink: drawLayers(...standing(1, LEGS_STANDING, true), [EYE_BLINK, EYE_COLUMN, 1 + EYE_ROW]),
  walkA: drawLayers(...standing(0, LEGS_STRIDE_A)),
  walkB: drawLayers(...standing(1, LEGS_STRIDE_B)),
  alert: drawLayers(...standing(1, LEGS_STANDING), [EXCLAMATION, 14, 0]),
  hop: drawLayers(...standing(0, LEGS_TUCKED), [HEART, 0, 1]),
  peek: drawLayers(...LYING),
  sleepA: drawLayers(...LYING, SHUT_EYES, [SNORE, 12, 1]),
  sleepB: drawLayers(...LYING, SHUT_EYES, [SNORE, 13, 0]),
};
type FrameName = keyof typeof FRAMES;

const SPRITE_SIZE = 32;
const EDGE_MARGIN = SPRITE_SIZE / 2 + 6;
const STOP_DISTANCE = 44;
const WAKE_DISTANCE = 68;
const DOCK_DISTANCE = 6;
const WALK_SPEED = 135;
const RETURN_SPEED = 210;
const IDLE_TO_SLEEP_MS = 4200;
const ALERT_DURATION_MS = 240;
const HOP_DURATION_MS = 380;
const SLEEP_FRAME_MS = 720;
const WALK_FRAME_MS = 145;
const BLINK_INTERVAL_MS = 3200;
const BLINK_DURATION_MS = 190;

type DinoState = "perched" | "alert" | "walk" | "idle" | "sleep" | "hop" | "returning";

function alternate(elapsed: number, frameMs: number, a: FrameName, b: FrameName): FrameName {
  return Math.floor(elapsed / frameMs) % 2 === 0 ? a : b;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function createSpriteSvg(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("dino-svg");
  return svg;
}

function showFrame(svg: SVGSVGElement, frame: FrameName): void {
  if (svg.dataset.frame !== frame) {
    svg.dataset.frame = frame;
    svg.innerHTML = FRAMES[frame];
  }
}

function initDino(): void {
  const homeElement = document.getElementById("dino-home");
  if (!(homeElement instanceof HTMLButtonElement)) {
    return;
  }
  const home = homeElement;

  const roamer = document.createElement("button");
  roamer.type = "button";
  roamer.className = "dino-roamer";
  roamer.setAttribute("aria-label", "Pet the dinosaur");
  roamer.title = "Pet the dino (Esc to send it home)";

  const homeSprite = createSpriteSvg();
  const roamerSprite = createSpriteSvg();
  home.append(homeSprite);
  roamer.append(roamerSprite);

  let state: DinoState = "perched";
  let stateEnteredAt = 0;
  let lastTickAt = 0;
  let animationFrameId = 0;
  let x = 0;
  let y = 0;
  let pointerX = 0;
  let pointerY = 0;
  let hasPointer = false;
  let facingRight = true;
  let homeHovered = false;

  function showHomeFrame(): void {
    const frame = homeHovered
      ? "peek"
      : alternate(performance.now(), SLEEP_FRAME_MS, "sleepA", "sleepB");
    showFrame(homeSprite, frame);
  }

  function roamerFrame(now: number): FrameName {
    const elapsed = now - stateEnteredAt;
    switch (state) {
      case "alert":
      case "hop":
        return state;
      case "walk":
      case "returning":
        return alternate(elapsed, WALK_FRAME_MS, "walkA", "walkB");
      case "sleep":
      case "perched":
        return alternate(elapsed, SLEEP_FRAME_MS, "sleepA", "sleepB");
      case "idle":
        return elapsed % BLINK_INTERVAL_MS >= BLINK_INTERVAL_MS - BLINK_DURATION_MS
          ? "blink"
          : "idle";
    }
  }

  function enterState(next: DinoState, now: number): void {
    state = next;
    stateEnteredAt = now;
  }

  function renderRoamer(now: number): void {
    x = clamp(x, EDGE_MARGIN, window.innerWidth - EDGE_MARGIN);
    y = clamp(y, EDGE_MARGIN, window.innerHeight - EDGE_MARGIN);
    const half = SPRITE_SIZE / 2;
    roamer.style.transform = `translate3d(${Math.round(x - half)}px, ${Math.round(y - half)}px, 0)`;
    roamer.classList.toggle("is-facing-left", !facingRight);
    showFrame(roamerSprite, roamerFrame(now));
  }

  function homeCenter(): { x: number; y: number } {
    const rect = home.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function faceToward(targetX: number, deadzone: number): void {
    if (Math.abs(targetX - x) > deadzone) {
      facingRight = targetX > x;
    }
  }

  function stepToward(
    targetX: number,
    targetY: number,
    speed: number,
    stopDistance: number,
    dt: number,
  ): number {
    const dx = targetX - x;
    const dy = targetY - y;
    const distance = Math.hypot(dx, dy);
    if (distance <= stopDistance) {
      return distance;
    }
    const step = Math.min(distance - stopDistance, speed * dt);
    x += (dx / distance) * step;
    y += (dy / distance) * step;
    faceToward(targetX, 2);
    return distance - step;
  }

  function dock(): void {
    window.cancelAnimationFrame(animationFrameId);
    animationFrameId = 0;
    roamer.remove();
    state = "perched";
    home.classList.remove("is-away");
    home.setAttribute("aria-label", "Wake up the dinosaur");
    home.title = "Wake up the dino";
    showHomeFrame();
  }

  function wake(now: number): void {
    const start = homeCenter();
    x = start.x;
    y = start.y;
    if (!hasPointer) {
      pointerX = Math.min(window.innerWidth - 48, start.x + 120);
      pointerY = Math.min(window.innerHeight - 48, start.y + 40);
    }
    facingRight = pointerX >= x;

    home.classList.add("is-away");
    home.setAttribute("aria-label", "Call the dinosaur back");
    home.title = "Call the dino back";
    document.body.append(roamer);

    enterState("alert", now);
    renderRoamer(now);
    lastTickAt = now;
    animationFrameId = window.requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    const dt = Math.min((now - lastTickAt) / 1000, 0.05);
    lastTickAt = now;
    const elapsed = now - stateEnteredAt;
    const distanceToPointer = Math.hypot(pointerX - x, pointerY - y);

    switch (state) {
      case "returning": {
        const target = homeCenter();
        if (stepToward(target.x, target.y, RETURN_SPEED, 0, dt) <= DOCK_DISTANCE) {
          dock();
          return;
        }
        break;
      }
      case "alert":
        faceToward(pointerX, 4);
        if (elapsed >= ALERT_DURATION_MS) {
          enterState(distanceToPointer > STOP_DISTANCE ? "walk" : "idle", now);
        }
        break;
      case "hop":
        if (elapsed >= HOP_DURATION_MS) {
          enterState("idle", now);
        }
        break;
      case "walk":
        if (stepToward(pointerX, pointerY, WALK_SPEED, STOP_DISTANCE, dt) <= STOP_DISTANCE) {
          enterState("idle", now);
        }
        break;
      case "idle":
        faceToward(pointerX, 12);
        if (distanceToPointer > WAKE_DISTANCE) {
          enterState("walk", now);
        } else if (elapsed >= IDLE_TO_SLEEP_MS) {
          enterState("sleep", now);
        }
        break;
      case "sleep":
        if (distanceToPointer > WAKE_DISTANCE) {
          enterState("alert", now);
        }
        break;
      case "perched":
        return;
    }

    renderRoamer(now);
    animationFrameId = window.requestAnimationFrame(tick);
  }

  function callHome(now: number): void {
    if (state !== "perched" && state !== "returning") {
      enterState("returning", now);
    }
  }

  home.addEventListener("pointerenter", () => {
    homeHovered = true;
    showHomeFrame();
  });

  home.addEventListener("pointerleave", () => {
    homeHovered = false;
    showHomeFrame();
  });

  home.addEventListener("click", () => {
    const now = performance.now();
    if (state === "perched") {
      wake(now);
    } else {
      callHome(now);
    }
  });

  roamer.addEventListener("click", () => {
    if (state !== "returning") {
      enterState("hop", performance.now());
    }
  });

  window.addEventListener(
    "pointermove",
    (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      hasPointer = true;
    },
    { passive: true },
  );

  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "touch") {
        pointerX = event.clientX;
        pointerY = event.clientY;
        hasPointer = true;
      }
    },
    { passive: true },
  );

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      callHome(performance.now());
    }
  });

  window.addEventListener(
    "resize",
    () => {
      if (state !== "perched") {
        renderRoamer(performance.now());
      }
    },
    { passive: true },
  );

  window.setInterval(() => {
    if (state === "perched" && !document.hidden) {
      showHomeFrame();
    }
  }, SLEEP_FRAME_MS / 2);

  showHomeFrame();
}

initDino();
