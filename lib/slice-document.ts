import { type Document, Logger } from "@gltf-transform/core"
import { cloneDocument, prune } from "@gltf-transform/functions"
import { buildCapPrimitive } from "./build-cap-primitive"
import { CapMaterialProvider } from "./cap-material-provider"
import { clipPrimitive } from "./clip-primitive"
import { resolveHatchTextureOptions } from "./create-hatch-texture"
import { resolveSlicePlane } from "./resolve-slice-plane"
import type {
  SliceDocumentResult,
  SliceOptions,
  SliceSpec,
  SliceStats,
} from "./types"

/**
 * Slices every static mesh instance in a glTF Transform Document. By default the
 * source document is cloned, leaving caller-owned data unchanged.
 */
export async function sliceDocument(
  source: Document,
  spec: SliceSpec,
  options: SliceOptions = {},
): Promise<SliceDocumentResult> {
  const plane = resolveSlicePlane(spec)
  const epsilon = options.epsilon ?? 1e-6
  if (!Number.isFinite(epsilon) || epsilon <= 0) {
    throw new TypeError("epsilon must be a finite positive number")
  }
  const hatch = resolveHatchTextureOptions(options.hatch)
  const document = options.inPlace ? source : cloneDocument(source)
  const root = document.getRoot()
  const buffer = root.listBuffers()[0] ?? document.createBuffer("buffer")
  const stats: SliceStats = {
    nodesVisited: 0,
    nodesSliced: 0,
    meshesCreated: 0,
    sourceTriangles: 0,
    surfaceTriangles: 0,
    capTriangles: 0,
    outputTriangles: 0,
    capLoops: 0,
    openChains: 0,
    removedTriangles: 0,
  }
  const capMaterialProvider = new CapMaterialProvider({
    document,
    hatch,
    plane,
    capMaterialName: options.capMaterialName,
  })
  const getCapMaterial = capMaterialProvider.get.bind(capMaterialProvider)

  const nodes = [...root.listNodes()]
  for (const node of nodes) {
    stats.nodesVisited += 1
    const sourceMesh = node.getMesh()
    if (!sourceMesh) continue
    if (node.getSkin()) {
      throw new Error(
        `node ${JSON.stringify(node.getName() || "(unnamed)")} uses a skin; bake the deformation before slicing`,
      )
    }

    const worldMatrix = node.getWorldMatrix()
    const outputMesh = sourceMesh.clone()
    for (const primitive of outputMesh.listPrimitives()) {
      outputMesh.removePrimitive(primitive)
    }
    outputMesh.setName(
      `${sourceMesh.getName() || node.getName() || "mesh"} [slice ${plane.plane} ${plane.offset} ${plane.side}]`,
    )

    const segments = []
    for (const primitive of sourceMesh.listPrimitives()) {
      const clipped = clipPrimitive({
        document,
        primitive,
        buffer,
        worldMatrix,
        plane,
        epsilon,
      })
      stats.sourceTriangles += clipped.sourceTriangles
      stats.surfaceTriangles += clipped.surfaceTriangles
      stats.removedTriangles += clipped.removedTriangles
      segments.push(...clipped.segments)
      if (clipped.primitive) outputMesh.addPrimitive(clipped.primitive)
    }

    if (options.cap !== false) {
      const cap = buildCapPrimitive({
        document,
        buffer,
        segments,
        worldMatrix,
        plane,
        epsilon,
        getMaterial: getCapMaterial,
      })
      stats.capTriangles += cap.triangles
      stats.capLoops += cap.loops
      stats.openChains += cap.openChains
      if (cap.primitive) outputMesh.addPrimitive(cap.primitive)
    }

    if (outputMesh.listPrimitives().length === 0) {
      node.setMesh(null)
      outputMesh.dispose()
    } else {
      node.setMesh(outputMesh)
      stats.meshesCreated += 1
    }
    stats.nodesSliced += 1
  }

  stats.outputTriangles = stats.surfaceTriangles + stats.capTriangles
  const asset = root.getAsset()
  asset.generator = asset.generator
    ? `${asset.generator}; gltf-slice`
    : "gltf-slice"

  const logger = document.getLogger()
  document.setLogger(new Logger(Logger.Verbosity.SILENT))
  try {
    await document.transform(
      prune({
        keepAttributes: true,
        keepExtras: false,
        keepLeaves: true,
        keepSolidTextures: true,
      }),
    )
  } finally {
    document.setLogger(logger)
  }

  return { document, stats }
}
