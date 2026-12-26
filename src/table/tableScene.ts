import {
  CanvasTexture, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace,
  WebGLRenderer,
} from 'three'
import { createCardGeometry } from './cardGeometry'
import { HEIGHT, WIDTH, type Layout, type Position, type Tile } from './layout'
import { tileFace } from './tile'

// Pre-bake a soft paper silhouette to avoid allocating a realtime shadow map.
function contactShadow() {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH + 60
  canvas.height = HEIGHT + 60
  const ctx = canvas.getContext('2d')!
  ctx.shadowColor = 'black'
  ctx.shadowBlur = 11
  ctx.shadowOffsetX = 320
  if (ctx.roundRect) ctx.roundRect(30 - 320, 30, WIDTH, HEIGHT, 13)
  else ctx.rect(30 - 320, 30, WIDTH, HEIGHT)
  ctx.fill()
  return new CanvasTexture(canvas)
}

export function createTable(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  const scene = new Scene()
  const distance = 5400
  const camera = new PerspectiveCamera(16, 1, 100, distance + 200)
  camera.position.z = distance
  const ambient = new HemisphereLight(0xffffff, 0xffefd4, 2.2)
  ambient.position.set(0, 0, 1)
  const sun = new DirectionalLight(0xfffdfa, 1.1)
  sun.position.set(-0.36, 0.45, 1)
  scene.add(ambient, sun)

  const geometry = createCardGeometry()
  const edge = new MeshBasicMaterial({ color: 0xcfb889 })
  const shadowGeometry = new PlaneGeometry(WIDTH + 60, 1)
  const shadowMap = contactShadow()

  function createModel(tile: Tile) {
    const map = new CanvasTexture(tileFace(tile))
    map.colorSpace = SRGBColorSpace
    const face = new MeshStandardMaterial({ map, roughness: 0.85 })
    const card = new Mesh(geometry, [face, edge])
    card.scale.set(WIDTH, tile.height / 1.4, 110)
    const shade = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: 0.41 })
    const shadow = new Mesh(shadowGeometry, shade)
    shadow.scale.y = tile.height + 60
    scene.add(card, shadow)
    return {
      place({ x, y, z, angle }: Position) {
        card.position.set(x, y, z)
        card.rotation.z = angle
        shadow.position.set(x + 2, y - 4, z - 0.3)
        shadow.rotation.z = angle
      },
      dispose() {
        scene.remove(card, shadow)
        map.dispose()
        face.dispose()
        shade.dispose()
      },
    }
  }

  const models = new Map<string, ReturnType<typeof createModel>>()
  let lastSize = ''
  function prepare(tiles: Tile[], layout: Layout) {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    camera.fov = 360 / Math.PI * Math.atan(layout.height / (2 * distance))
    camera.aspect = layout.width / layout.height
    camera.updateProjectionMatrix()
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const size = [w, h, ratio].join(':')
    if (size !== lastSize) {
      renderer.setDrawingBufferSize(w, h, ratio)
      lastSize = size
    }
    const keys = tiles.map(t => t.slot + ':' + t.card + ':' + t.height)
    for (const [key, model] of models) {
      if (!keys.includes(key)) {
        model.dispose()
        models.delete(key)
      }
    }
    const views = tiles.map((tile, i) => {
      const key = keys[i]
      const model = models.get(key) ?? createModel(tile)
      models.set(key, model)
      return model
    })
    return (poses: Position[]) => {
      views.forEach((model, i) => model.place(poses[i]))
      renderer.render(scene, camera)
    }
  }

  return {
    prepare,
    dispose() {
      for (const model of models.values()) model.dispose()
      geometry.dispose()
      edge.dispose()
      shadowGeometry.dispose()
      shadowMap.dispose()
      renderer.dispose()
      if (!context.isContextLost()) context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false)
    },
  }
}
