/**
 * three.js in Jest (ADR-0012, parity Q4): everything real except the
 * WebGL renderer, since Jest has no WebGL. The scene, the cameras, the
 * raycaster and the board's own logic run as on a phone; only the draw does
 * nothing.
 */
const actual = jest.requireActual<typeof import('three')>('three');

class FakeRenderer {
  shadowMap = { enabled: false, type: 0 };
  toneMapping = 0;
  toneMappingExposure = 1;
  outputColorSpace = '';
  info = { render: { calls: 0, triangles: 0 }, programs: [] as unknown[] };
  setPixelRatio() {}
  setSize() {}
  setClearColor() {}
  compile() {}
  render() {}
  dispose() {}
}

module.exports = { ...actual, WebGLRenderer: FakeRenderer };
