import { ExtrudeGeometry, Shape } from 'three'

/** A unit-width card. Pass [printedFace, paperEdge] as the mesh materials. */
export function createCardGeometry() {
  const shape = new Shape()
  const r = 0.055
  const x = 0.5 - r
  const y = 0.7 - r
  const halfPi = Math.PI / 2
  shape.absarc(x, y, r, 0, halfPi, false)
  shape.absarc(-x, y, r, halfPi, 2 * halfPi, false)
  shape.absarc(-x, -y, r, 2 * halfPi, 3 * halfPi, false)
  shape.absarc(x, -y, r, 3 * halfPi, 4 * halfPi, false)
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.014,
    curveSegments: 6,
    bevelEnabled: false,
  })
  const { position, uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, position.getX(i) + 0.5, position.getY(i) / 1.4 + 0.5)
  }
  return geometry
}
