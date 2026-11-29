import { WebIO } from "@gltf-transform/core"
import { describe, expect, test } from "bun:test"
import { validateBytes } from "gltf-validator"
import { sliceDocument } from "lib/slice-document"
import { createBoxDocument } from "tests/fixtures/create-fixture-document"

describe("sliceDocument pruning of replaced resources with extras", () => {
  test("prunes replaced source meshes with extras while preserving surviving extras", async () => {
    const source = createBoxDocument()
    const node = source.getRoot().listNodes()[0]!
    const mesh = source.getRoot().listMeshes()[0]!
    node.setExtras({ componentId: "U1" })
    mesh.setExtras({ cadFeatureId: "shell-body" })

    const { document } = await sliceDocument(source, {
      plane: "xy",
      zOffset: 0,
      side: "z+",
    })

    const meshes = document.getRoot().listMeshes()
    expect(meshes).toHaveLength(1)
    expect(meshes[0]!.getExtras()).toEqual({ cadFeatureId: "shell-body" })
    expect(document.getRoot().listNodes()[0]!.getExtras()).toEqual({
      componentId: "U1",
    })

    const glb = await new WebIO().writeBinary(document)
    const report = await validateBytes(glb)
    expect(report.issues.numErrors).toBe(0)
    expect(report.issues.numWarnings).toBe(0)
  })

  test("prunes superseded cap materials and textures across sequential slices", async () => {
    const firstSlice = await sliceDocument(createBoxDocument(), {
      plane: "yz",
      xOffset: 0,
      side: "x+",
    })
    const secondSlice = await sliceDocument(firstSlice.document, {
      plane: "yz",
      xOffset: 0.5,
      side: "x+",
    })

    const capMaterials = secondSlice.document
      .getRoot()
      .listMaterials()
      .filter((material) => material.getName() === "gltf-slice interior")
    expect(capMaterials).toHaveLength(1)
    expect(secondSlice.document.getRoot().listTextures()).toHaveLength(1)

    const glb = await new WebIO().writeBinary(secondSlice.document)
    const report = await validateBytes(glb)
    expect(report.issues.numErrors).toBe(0)
    expect(report.issues.numWarnings).toBe(0)
  })
})
