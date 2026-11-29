import type { Document, Material } from "@gltf-transform/core"
import {
  createHatchTexture,
  type resolveHatchTextureOptions,
} from "./create-hatch-texture"
import type { ResolvedSlicePlane } from "./resolve-slice-plane"

export class CapMaterialProvider {
  private material: Material | null = null

  constructor(
    private readonly params: {
      document: Document
      hatch: ReturnType<typeof resolveHatchTextureOptions>
      plane: ResolvedSlicePlane
      capMaterialName?: string
    },
  ) {}

  get(): Material {
    if (this.material) return this.material
    const { document, hatch, plane, capMaterialName } = this.params
    const texture = document
      .createTexture("gltf-slice-diagonal-hatch")
      .setImage(createHatchTexture(hatch))
      .setMimeType("image/png")
    this.material = document
      .createMaterial(capMaterialName ?? "gltf-slice interior")
      .setBaseColorFactor([1, 1, 1, 1])
      .setBaseColorTexture(texture)
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
      .setDoubleSided(true)
      .setExtras({
        gltfSlice: {
          texture: "diagonal-hatch",
          plane: plane.plane,
          side: plane.side,
          offset: plane.offset,
        },
      })
    if (hatch.background[3] < 255 || hatch.lineColor[3] < 255) {
      this.material.setAlphaMode("BLEND")
    }
    return this.material
  }
}
