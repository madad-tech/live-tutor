"""The air around a flying bee, really computed: the 2D Navier-Stokes equations in JAX (pip install "jax[cpu]"), for a slice through the air
beside her body, two thirds of the way out along the wing. The wing's section goes back and forth and turns over at each end, as a hovering
insect's does. -> out/air.js: the lines of smoke, a few hundred motes, and the spin of the air, for every picture of the scene.
Units: 1 = one bee unit (lib/bee.js), time = one wing beat. Real bees beat ~230 times a second; the film shows 1.5."""
import base64, io, json, os, sys, time
import jax, jax.numpy as jnp, numpy as np
D = os.path.dirname(os.path.abspath(__file__)); PX = 117.0          # picture pixels for one unit
W, H = 1920 / PX, 1080 / PX; LX, LY = W * 1.25, H * 1.25; NX, NY = 720, 405; dx = LX / NX   # the box is larger than the picture
OX, OY = LX * .10, LY * .10                                          # the picture's corner in the box
HUB = (OX + 1210 / PX, OY + 292 / PX)                               # middle of the stroke, y down
A, C, TILT, U0, RE = 1.42, 1.25, .22, 2.3, 420                      # half stroke, chord, tilt of the stroke, flight speed, Reynolds number
VMAX = 2 * np.pi * A; NU = VMAX * C / RE; FPB = 20; BEATS = float(sys.argv[1]) if len(sys.argv) > 1 else 16.5; SUB = 130; DT = 1 / FPB / SUB
x = (jnp.arange(NX) + .5) * dx; y = (jnp.arange(NY) + .5) * (LY / NY); X, Y = jnp.meshgrid(x, y)
kx = 2 * jnp.pi * jnp.fft.rfftfreq(NX, dx); ky = 2 * jnp.pi * jnp.fft.fftfreq(NY, LY / NY); KX, KY = jnp.meshgrid(kx, ky); K2 = KX**2 + KY**2; IK2 = jnp.where(K2 == 0, 0, 1 / jnp.where(K2 == 0, 1, K2))
KEEP = (jnp.abs(KX) < kx.max() * 2 / 3) & (jnp.abs(KY) < jnp.abs(ky).max() * 2 / 3); VISC = jnp.exp(-NU * K2 * DT); F, I = jnp.fft.rfft2, lambda a: jnp.fft.irfft2(a, s=(NY, NX))
edge = jnp.minimum(jnp.minimum(X, LX - X), jnp.minimum(Y, LY - Y)); CALM = 6 * jnp.clip(1 - edge / (LX * .07), 0, 1) ** 2  # the borders bring the air back to rest
def wing(t):
    go = jnp.clip(t / .25, 0, 1); go = go * go * (3 - 2 * go); p = 2 * jnp.pi * t
    s = -A * jnp.cos(p); al = jnp.pi / 2 + .80 * jnp.sin(p + .25)    # along the stroke; angle of the chord with it
    return HUB[0] + s * jnp.cos(TILT), HUB[1] + s * jnp.sin(TILT), al + TILT, go
def push(t):
    cx, cy, a, go = wing(t); vx, vy, va = [ (p - q) / 2e-3 for p, q in zip(wing(t + 1e-3)[:3], wing(t - 1e-3)[:3])]
    rx, ry = X - cx, Y - cy; u = rx * jnp.cos(a) + ry * jnp.sin(a); v = -rx * jnp.sin(a) + ry * jnp.cos(a)
    d = jnp.sqrt((u / (C / 2)) ** 2 + (v / .075) ** 2); chi = jax.nn.sigmoid((1 - d) * 5) * go
    return chi, vx - va * ry, vy + va * rx
def step(c, _):
    uh, vh, nu0, nv0, t = c; w = I(1j * KX * vh - 1j * KY * uh); u, v = I(uh), I(vh); nu, nv = F(v * w) * KEEP, F(-u * w) * KEEP
    uh = (uh + DT * (1.5 * nu - .5 * nu0)) * VISC; vh = (vh + DT * (1.5 * nv - .5 * nv0)) * VISC
    u, v = I(uh), I(vh); chi, wx, wy = push(t + DT); b = chi * .5; du, dv = b * (wx - u) / (1 + b), b * (wy - v) / (1 + b); u, v = u + du, v + dv; on = -jnp.stack([du.sum(), dv.sum()]) * dx * (LY / NY) / DT  # what the wing gives the air, the air gives back: the force on her
    q = CALM * DT; u = (u - q * U0) / (1 + q); v = v / (1 + q)
    uh, vh = F(u), F(v); dv = (KX * uh + KY * vh) * IK2; uh, vh = uh - KX * dv, vh - KY * dv
    return (uh, vh, nu, nv, t + DT), on
@jax.jit
def frame(c): c, on = jax.lax.scan(step, c, None, length=SUB // 2); return c, on.mean(0), (I(c[0]), I(c[1]), I(1j * KX * c[1] - 1j * KY * c[0]))
n = int(BEATS * FPB); z = F(jnp.zeros((NY, NX))); c = (F(jnp.full((NY, NX), -U0)), z, z, z, 0.0); us, vs, ws, force = [], [], [], []; t0 = time.time()
for i in range(2 * n):
    c, on, (u, v, w) = frame(c); force.append(np.asarray(on)); us.append(np.asarray(u, np.float32)); vs.append(np.asarray(v, np.float32)); ws.append(np.asarray(w, np.float32)) if i % 2 else None
    if i % 40 == 0: print(i, round(time.time() - t0), "s  speed", round(float(np.abs(us[-1]).max()), 1), "spin", round(float(np.abs(w).max()), 1), flush=True)
np.savez(D + "/out/air.npz", u=np.array(us, np.float16), v=np.array(vs, np.float16), w=np.array(ws, np.float16), meta=[OX, OY, dx, LY / NY, U0, FPB, PX], wing=[[float(q) for q in wing(i / FPB)] for i in range(n + 1)], force=np.array(force))
print("done", n, "pictures", round(time.time() - t0), "s")
