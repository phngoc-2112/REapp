"""GLSL fragment programs run on a local off-screen context. No external shader input."""

from functools import lru_cache
from pathlib import Path

import moderngl
import numpy as np

IDS = {"fisheye": 1, "lens": 2, "distortion": 3, "kaleidoscope": 4, "zoomBlur": 5, "chromatic": 6}
enabled = True
failed = False
VERTEX = """#version 330
out vec2 uv;
void main(){
 vec2 p=vec2((gl_VertexID << 1) & 2,gl_VertexID & 2);
 uv=p;
 gl_Position=vec4(p*2.0-1.0,0.0,1.0);
}"""


@lru_cache(maxsize=1)
def context():
    gl = moderngl.create_standalone_context(require=330)
    program = gl.program(
        vertex_shader=VERTEX, fragment_shader=Path(__file__).with_name("effects.frag").read_text("utf8")
    )
    vao = gl.vertex_array(program, [])
    return gl, program, vao


class Surface:
    def __init__(self, size):
        gl, _, _ = context()
        self.source = gl.texture(size, 3)
        self.dest = gl.texture(size, 3)
        self.fb = gl.framebuffer(color_attachments=[self.dest])

    def __del__(self):
        for name in ("fb", "dest", "source"):
            if hasattr(self, name):
                getattr(self, name).release()


@lru_cache(maxsize=2)
def allocate(size):
    return Surface(size)


def run(a, k, s, t, d):
    global failed
    if failed or not enabled or k not in IDS:
        return None
    try:
        gl, program, vao = context()
        h, w = a.shape[:2]
        surface = allocate((w, h))
        surface.source.write(np.ascontiguousarray(a).tobytes(), alignment=1)
        surface.source.use(0)
        surface.fb.use()
        gl.viewport = (0, 0, w, h)
        for key, value in [("mode", IDS[k]), ("strength", s), ("clockTime", t), ("direction", d)]:
            program[key].value = value
        vao.render(moderngl.TRIANGLES, vertices=3)
        return np.frombuffer(surface.fb.read(components=3, alignment=1), np.uint8).reshape(h, w, 3)
    except Exception:
        failed = True
        allocate.cache_clear()
        return None
